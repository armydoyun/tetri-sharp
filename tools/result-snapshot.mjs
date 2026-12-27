// 결과 화면 특성 기록: 빌드한 앱을 모드별로 결과 화면까지 몰고 가 결과 패널 DOM·포커스·화면 읽기 문구·저장소를 JSON으로 남긴다.
// 결과 쪽 코드를 옮길 때 전후가 같은지 비교한다(난수·시계·프레임을 고정해 몇 번을 돌려도 같은 파일이 나온다).
//
//   node tools/result-snapshot.mjs --out=before.json          빌드해서 모든 경우를 기록
//   node tools/result-snapshot.mjs --only=sprint --out=a.json  이름에 sprint가 든 경우만
//
// 대부분은 "이어서 하기"용 입력 기록(run:suspended)을 여기서(Node) 만들어 저장해 두고, 마지막 한 걸음만 화면에서 누른다.
/* global document, window, localStorage, sessionStorage, Storage, KeyboardEvent -- page.evaluate·addInitScript 안은 브라우저에서 실행된다 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { clickHome, openHomeTab } from "../tests/helpers/ui-scenarios.mjs";
import { keysFor, solvePuzzle } from "../tests/helpers/puzzle-solve.mjs";
import { timeShiftInputs, timeShiftSolutions } from "../tests/helpers/time-shift-solutions.mjs";
import { BTN, createGame } from "../js/core/engine.js";
import { createBot } from "../js/ai/bot.js";
import { createRecorder, createPlayer } from "../js/replay/replay.js";
import { encodeReplayCode } from "../js/replay/share.js";
import { ROTATIONS } from "../js/rules/rotation/index.js";
import { MODERN } from "../js/rules/presets.js";
import { makeCustomRules } from "../js/rules/sanitize.js";
import { createRunJournal, runFingerprint } from "../js/storage/suspended-run.js";
import { sanitizeSettings, toEngineHandling } from "../js/storage/settings.js";
import { findMode as findBaseMode } from "../js/modes/index.js";
import { dailyMode, findDaily } from "../js/modes/daily.js";
import { PUZZLES, puzzleMode } from "../js/modes/puzzles.js";
import { encodePuzzle, PUZZLE_CELLS, decodePuzzle, searchOptions } from "../js/modes/custom-puzzle.js";
import { customPuzzleMode } from "../js/modes/custom-puzzle-mode.js";
import { encodePack, packStageMode } from "../js/modes/puzzle-pack.js";
import { findFirstMove } from "../js/modes/puzzle-solver.js";
import { generateDay } from "../js/modes/daily-puzzle-generation.js";
import { dailyPuzzleMode } from "../js/modes/daily-puzzle.js";
import { FINESSE_LESSONS } from "../js/modes/finesse-lessons.js";
import { BATTLE_LESSONS } from "../js/modes/battle-lessons.js";
import { BUILD_LESSONS } from "../js/modes/build-lessons.js";
import { DOWNSTACK_LESSONS } from "../js/modes/downstack.js";
import { INTRO_LESSONS } from "../js/modes/intro-lessons.js";
import { GESTURE_LESSONS } from "../js/modes/gesture-lessons.js";
import { EXPEDITION_STAGES } from "../js/modes/expedition.js";
import { TIME_SHIFT_STAGES } from "../js/modes/time-shift.js";
import { encodeTimeShiftChallenge } from "../js/modes/time-shift-share.js";
import { LEVELS, settleBattleFrame, versusMode } from "../js/modes/versus.js";
import { advanceSplits } from "../js/modes/splits.js";
import { ACHIEVEMENTS } from "../js/storage/achievements.js";

const ORIGIN = "http://tetri.test/";
const NOW = Date.UTC(2026, 11, 25, 3, 0, 0);
const TODAY = "2026-12-25";
const HANDLING = sanitizeSettings({}).handling;
const SETTINGS = { access: { countdown: "off", announce: "on" } };
const PREFIX = "tetrisharp:";

const findMode = id => findDaily(id) ?? PUZZLES.map(puzzleMode).find(m => m.id === id) ?? findBaseMode(id);
const lessons = [
  ...INTRO_LESSONS,
  ...GESTURE_LESSONS,
  ...BATTLE_LESSONS,
  ...BUILD_LESSONS,
  ...DOWNSTACK_LESSONS,
  ...FINESSE_LESSONS,
  ...EXPEDITION_STAGES,
];
const modeById = id => lessons.find(m => m.id === id) ?? findMode(id);

// ---- Node에서 판을 진행해 입력 기록 만들기 ----

const idle = { held: 0, pressed: 0 };
const press = bit => ({ held: 0, pressed: bit });

/** 봇이 두는 입력. cut 프레임부터는 hard 드롭만(끝내기) */
const botPlayer = ({ pps = 3, dropAfter = Infinity, idleAfter = Infinity, hold = true } = {}) => {
  let bot = null;
  return (game, step, seed, rules) => {
    bot ??= createBot({ game, rotation: ROTATIONS[rules.rotation], level: { pps, mistake: 0, hold }, seed });
    if (step >= idleAfter) return idle;
    if (step >= dropAfter) return step % 2 ? idle : press(BTN.HARD);
    return bot.input();
  };
};
/** 처음부터 곧장 내려놓기만 */
const spam = () => (_game, step) => (step % 2 ? idle : press(BTN.HARD));
/** 정해 둔 입력(버튼 비트 목록, 사이마다 빈 걸음) */
const script = bits => (_game, step) => (step % 2 ? idle : bits[step / 2] ? press(bits[step / 2]) : idle);

/** 첫 수 탐색을 이어 가며 퍼즐을 푸는 입력 */
const solverInputs = (mode, opts = {}) => {
  const queue = [];
  const BITS = { L: BTN.LEFT, R: BTN.RIGHT, CW: BTN.CW, CCW: BTN.CCW, 180: BTN.R180 };
  let plan = null;
  return game => {
    if (queue.length) return queue.shift();
    const s = game.state;
    if (!s.active) return idle;
    if (plan === s.stats.pieces) return idle;
    const move = findFirstMove(
      mode.puzzle,
      { board: s.board, active: s.active, combo: s.combo ?? -1, hold: s.hold, holdUsed: s.holdUsed },
      s.queue.slice(0, mode.puzzle.pieces.length - s.stats.pieces - 1),
      ROTATIONS[mode.rules?.rotation ?? "srs"],
      opts
    );
    if (!move || !("cells" in move)) throw new Error(`풀이를 못 찾음: ${mode.id}`);
    if (move.hold) queue.push(press(BTN.HOLD), idle);
    let end = move.steps.length;
    while (end > 0 && move.steps[end - 1] === "D") end--;
    for (const step of move.steps.slice(0, end)) {
      if (step === "D") queue.push(...Array(3).fill({ held: BTN.SOFT, pressed: 0 }), idle);
      else queue.push({ held: BITS[step], pressed: BITS[step] }, idle);
    }
    if (end < move.steps.length || !move.steps.length) queue.push({ held: BTN.HARD, pressed: BTN.HARD });
    else queue.push(...Array(60).fill(idle));
    plan = s.stats.pieces;
    return queue.shift() ?? idle;
  };
};

/**
 * 판을 끝까지(또는 maxSteps까지) 돌려 마지막 걸음 직전까지의 저장 항목을 만든다.
 * @returns {{ entry: any, last: { held: number, pressed: number }, run: any }}
 */
const journal = ({
  id,
  mode = modeById(id),
  rules = mode.rules ?? MODERN,
  seed = 7,
  player,
  extra = {},
  target,
  actions = [],
}) => {
  const actualSeed = target?.replay.seed ?? mode.fixedSeed ?? seed;
  const open = () => {
    const game = createGame({
      rules,
      handling: toEngineHandling(HANDLING),
      seed: actualSeed,
      mode,
      legacyArsSpin: true,
    });
    const versus = mode.versus
      ? (() => {
          const cpu = createGame({ rules, seed: actualSeed, mode, legacyArsSpin: true });
          return {
            cpu,
            bot: createBot({ game: cpu, rotation: ROTATIONS[rules.rotation], level: mode.versus, seed: actualSeed }),
          };
        })()
      : null;
    const race = target ? createPlayer(target.replay, findMode) : null;
    return { game, versus, race };
  };
  const advance = ({ game, versus, race }, input, splits) => {
    const events = game.step(input);
    if (versus) {
      versus.cpu.step(versus.bot.input());
      settleBattleFrame(game, versus.cpu, events);
    }
    if (race && !race.done) race.step();
    return mode.splits ? advanceSplits(mode.splits, splits, game.state.stats.lines, game.state.frame) : splits;
  };
  const inputs = [];
  const first = open();
  const input = player(first.game, 0, actualSeed, rules);
  inputs.push(input);
  let splits = advance(first, input, []);
  while (!first.game.state.over) {
    if (inputs.length > 40000) throw new Error(`끝나지 않음: ${mode.id}`);
    const next = player(first.game, inputs.length, actualSeed, rules);
    inputs.push(next);
    splits = advance(first, next, splits);
  }
  const state = first.game.state;
  const run = {
    over: state.over,
    frames: state.frame,
    lines: state.stats.lines,
    pieces: state.stats.pieces,
    score: state.score,
    level: state.level,
    splits,
  };
  // 마지막 걸음을 뺀 기록과 그때의 지문
  const again = open();
  const record = createRunJournal({
    id: "snapshot-run",
    mode: mode.id,
    seed: actualSeed,
    rules,
    handling: HANDLING,
    name: "",
    target,
    puzzle: mode.puzzleCode,
    dailyPuzzle: mode.dailyPuzzle,
    packStage: mode.packStage,
    trial: Boolean(mode.trialCode),
    scene: null,
    ...extra,
  });
  for (const kind of actions) record.action(kind);
  let marks = [];
  for (const step of inputs.slice(0, -1)) {
    record.input(step.held, step.pressed);
    marks = advance(again, step, marks);
  }
  return {
    entry: {
      ...record.entry,
      frame: again.game.state.frame,
      lines: again.game.state.stats.lines,
      fingerprint: runFingerprint(again.game, again.versus?.cpu ?? again.race?.game),
    },
    last: inputs.at(-1),
    run,
  };
};

/** 저장소에 넣을 리플레이(봇 판) */
const botReplay = (mode, { seed = 7, player = botPlayer(), name } = {}) => {
  const game = createGame({ rules: MODERN, handling: toEngineHandling(HANDLING), seed, mode });
  const rec = createRecorder({ seed, mode, rules: MODERN, handling: game.handling });
  let step = 0;
  let splits = [];
  while (!game.state.over && step < 40000) {
    const input = player(game, step++, seed, MODERN);
    rec.input(input.held, input.pressed);
    game.step(input);
    if (mode.splits) splits = advanceSplits(mode.splits, splits, game.state.stats.lines, game.state.frame);
  }
  const replay = JSON.parse(JSON.stringify(rec.finish(game.state)));
  if (name) replay.name = name;
  return { replay, splits };
};

const recordOf = (run, over = {}) => ({
  frames: run.frames,
  lines: run.lines,
  pieces: run.pieces,
  score: run.score,
  level: run.level,
  ...(run.splits?.length ? { splits: run.splits } : {}),
  date: "2026-12-01T00:00:00.000Z",
  ...over,
});

// ---- 브라우저 ----

/** 난수·시계·프레임을 고정하고 저장소를 채운다(처음 한 번). failKeys는 그 키의 저장을 실패시킨다. */
const prepare = ({ now, seed, storage, failKeys }) => {
  let a = seed;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = random;
  crypto.getRandomValues = array => {
    for (let i = 0; i < array.length; i++) array[i] = Math.floor(random() * 2 ** 32);
    return array;
  };
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  window.Date = /** @type {any} */ (FixedDate);
  let time = 0;
  let callbacks = [];
  Object.defineProperty(performance, "now", { value: () => time });
  window.requestAnimationFrame = fn => callbacks.push(fn);
  window.advanceFrame = () => {
    time += 1000 / 60 + 0.0001;
    const current = callbacks;
    callbacks = [];
    for (const callback of current) callback(time);
  };
  if (!sessionStorage.getItem("seeded")) {
    sessionStorage.setItem("seeded", "1");
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, JSON.stringify(value));
  }
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (this === localStorage && failKeys.includes(key)) throw new Error("quota");
    return set.call(this, key, value);
  };
};

const CODES = [
  [BTN.LEFT, "ArrowLeft"],
  [BTN.RIGHT, "ArrowRight"],
  [BTN.SOFT, "ArrowDown"],
  [BTN.HARD, "Space"],
  [BTN.CW, "ArrowUp"],
  [BTN.CCW, "KeyZ"],
  [BTN.R180, "KeyA"],
  [BTN.HOLD, "KeyC"],
];

const advance = (page, n = 1) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);

/** 누르고 한 프레임, 떼고 한 프레임 */
const tapCode = (page, code, after = 1) =>
  page.evaluate(
    ({ code, after }) => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
      window.advanceFrame();
      window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
      for (let i = 0; i < after; i++) window.advanceFrame();
    },
    { code, after }
  );

const lastStep = async (page, { held, pressed }) => {
  const codes = CODES.filter(([bit]) => (held | pressed) & bit).map(([, code]) => code);
  await page.evaluate(codes => {
    for (const code of codes) window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
    window.advanceFrame();
    for (const code of codes) window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
  }, codes);
};

const screenIs = async (page, name, frames = 400) => {
  for (let i = 0; i < frames; i++) {
    if ((await page.evaluate(() => document.body.dataset.screen)) === name) return;
    await advance(page);
    await page.waitForTimeout(5);
  }
  throw new Error(`${name} 화면에 닿지 못함: ${await page.evaluate(() => document.body.dataset.screen)}`);
};

const capture = async (page, label) => {
  await advance(page, 3);
  await page.waitForTimeout(40);
  return page.evaluate(label => {
    const describe = el =>
      !el || el === document.body
        ? null
        : `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.getAttribute("data-action") ? `[${el.getAttribute("data-action")}]` : ""}${el.getAttribute("data-replay") ? `[replay=${el.getAttribute("data-replay")}]` : ""}`;
    const walk = el => {
      if (el.tagName.toLowerCase() === "svg") return "svg";
      const node = { tag: el.tagName.toLowerCase() };
      if (el.id) node.id = el.id;
      if (el.getAttribute("class")) node.class = el.getAttribute("class");
      const own = [...el.childNodes]
        .filter(n => n.nodeType === 3)
        .map(n => n.textContent.trim())
        .filter(Boolean)
        .join(" ");
      if (own) node.text = own;
      if (el.hidden) node.hidden = true;
      if (el.disabled) node.disabled = true;
      if (el.open) node.open = true;
      for (const name of ["title", "aria-label", "data-action"])
        if (el.hasAttribute(name)) node[name] = el.getAttribute(name);
      if (el.onclick) node.onclick = true;
      const children = [...el.children].map(walk);
      if (children.length) node.children = children;
      return node;
    };
    const textOf = id => document.getElementById(id)?.textContent ?? "";
    const storage = Object.fromEntries(
      Object.keys(localStorage)
        .sort()
        .map(k => [k, localStorage.getItem(k)])
    );
    return {
      label,
      screen: document.body.dataset.screen,
      body: document.body.className,
      title: textOf("session-title"),
      objective: textOf("mode-objective-text"),
      focus: describe(document.activeElement),
      sr: textOf("sr-status"),
      notice: textOf("menu-notice"),
      openDialogs: [...document.querySelectorAll("dialog[open]")].map(
        d => `${d.id}: ${d.textContent.replace(/\s+/g, " ").trim().slice(0, 200)}`
      ),
      replay: document.getElementById("replay-bar").hidden
        ? null
        : ["replay-title", "replay-status", "replay-note", "replay-time"].map(textOf),
      hud: [...document.querySelectorAll(".hud [data-hud]")].map(c => c.textContent.replace(/\s+/g, " ").trim()),
      results: walk(document.getElementById("results")),
      storage,
    };
  }, label);
};

const withPage = async (browser, html, { storage = {}, failKeys = [], hash = "", locale = "ko-KR" }, run) => {
  const context = await browser.newContext({
    locale,
    timezoneId: "Asia/Seoul",
    viewport: { width: 1280, height: 900 },
  });
  const seeded = { [`${PREFIX}settings`]: SETTINGS };
  for (const [key, value] of Object.entries(storage)) seeded[`${PREFIX}${key}`] = value;
  await context.addInitScript(prepare, {
    now: NOW,
    seed: 12345,
    storage: seeded,
    failKeys: failKeys.map(k => PREFIX + k),
  });
  await context.route("**/*", route =>
    route.request().url().split("#")[0] === ORIGIN
      ? route.fulfill({ contentType: "text/html; charset=utf-8", body: html })
      : route.abort()
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  page.setDefaultTimeout(5000);
  const snaps = [];
  const snap = async label => snaps.push(await capture(page, label));
  try {
    await page.goto(ORIGIN + hash);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await run(page, snap);
    return { snaps, ...(errors.length ? { errors } : {}) };
  } finally {
    await context.close();
  }
};

// ---- 결과 화면에서 눌러 보기 ----

const click = async (page, selector) => {
  await page.click(selector);
  await advance(page, 2);
  await page.waitForTimeout(30);
};

/** 구간 기록이 든 접힌 곳의 요약. 앞은 지금, 뒤는 결과 카드 개편(U1) 전 코드: 같은 도구를 전후에 쓴다 */
const SPLITS_SUMMARY = "#results-more > summary, #results-splits > summary";

const enabled = (page, selector) =>
  page.evaluate(sel => {
    const el = /** @type {any} */ (document.querySelector(sel));
    return Boolean(el && !el.hidden && !el.disabled && el.getClientRects().length);
  }, selector);

/** 다시 보기·구간·추천 연습·공유처럼 결과 화면에 그대로 돌아오는 것들 */
const probe = async (page, snap) => {
  if (await enabled(page, "#results-watch")) {
    await click(page, "#results-watch");
    await snap("다시 보기");
    if (await enabled(page, '[data-replay="exit"]')) await click(page, '[data-replay="exit"]');
    else await page.keyboard.press("Escape");
    await advance(page, 2);
    await snap("다시 보기 닫음");
  }
  if (await enabled(page, '#results [data-action="export"]')) {
    await click(page, '#results [data-action="export"]');
    await snap("공유");
    await page.keyboard.press("Escape");
    await advance(page, 2);
  }
  if (await enabled(page, SPLITS_SUMMARY)) {
    await click(page, SPLITS_SUMMARY);
    if (await enabled(page, "#results-split-rows button")) {
      await click(page, "#results-split-rows button >> nth=-1");
      await snap("구간 다시 보기");
      await click(page, '[data-replay="exit"]');
    }
  }
  if (await enabled(page, "#results-practice-scene")) {
    await click(page, "#results-practice-scene");
    await snap("추천 연습");
    await page.keyboard.press("Escape");
    await advance(page, 2);
    if (await enabled(page, '[data-replay="exit"]')) await click(page, '[data-replay="exit"]');
    await snap("추천 연습 닫음");
  }
};

/** 저장해 둔 판을 이어서 마지막 걸음을 누른다 */
const finishRun = async (page, last) => {
  await page.click("#continue-run");
  await screenIs(page, "play");
  await lastStep(page, last);
  await screenIs(page, "results");
};

/** journal()의 결과로 경우 하나를 만든다. after: 결과를 기록한 뒤 더 할 일 */
const fromRun = (make, { storage = {}, failKeys, probes = false, after, locale } = {}) => ({
  setup: () => {
    const built = make();
    const seeded = typeof storage === "function" ? storage(built.run) : storage;
    // 앱은 판을 시작할 때 고른 최고 구간을 저장한 판에서 되읽는다
    const best = built.entry.mode === "sprint40" ? seeded.records?.["sprint40|modern"]?.[0]?.splits : undefined;
    return {
      storage: {
        ...seeded,
        "run:suspended": best ? { ...built.entry, resultPbSplits: best, pbSplits: best } : built.entry,
      },
      failKeys,
      locale,
      async run(page, snap) {
        await finishRun(page, built.last);
        await snap("결과");
        if (probes) await probe(page, snap);
        if (after) await after(page, snap, built);
      },
    };
  },
});

/** 메뉴에서 곧장 시작해 화면에서 직접 끝까지 */
const flow = (run, options = {}) => ({ setup: () => ({ ...options, run }) });

const spamToEnd = async (page, max = 200) => {
  for (let i = 0; i < max; i++) {
    if ((await page.evaluate(() => document.body.dataset.screen)) === "results") return;
    await tapCode(page, "Space");
  }
  await screenIs(page, "results");
};

const startFromMenu = async (page, id) => {
  await openHomeTab(page, `[data-mode="${id}"]`);
  if (await page.locator(`#more-modes:not([open]) [data-mode="${id}"]`).count()) await page.click("#more-modes-toggle");
  await page.click(`[data-mode="${id}"]`);
  await screenIs(page, "play");
};

// ---- 경우 ----

const sprint = findMode("sprint40");
const sprintClear = (options = {}) => journal({ id: "sprint40", player: botPlayer(), ...options });

/** 이번 판보다 일부 구간이 빠르고 일부가 느린 최고 기록 */
const withSplitsBest =
  (offsets, extra = {}) =>
  run => {
    const splits = run.splits.map((f, i) => f + offsets[i]);
    return {
      records: {
        "sprint40|modern": [recordOf(run, { frames: splits.at(-1), splits, playerName: "이전", ...extra })],
      },
    };
  };

const fasterList = run => ({
  records: {
    "sprint40|modern": Array.from({ length: 10 }, (_, i) =>
      recordOf(run, { frames: run.frames - 100 + i, splits: run.splits.map(f => f - 100 + i) })
    ),
  },
});

const puzzleCells = rows => {
  const cells = new Uint8Array(PUZZLE_CELLS);
  rows.forEach((row, i) =>
    [...row].forEach((c, x) => {
      if (c === "#") cells[PUZZLE_CELLS - (rows.length - i) * 10 + x] = 1;
    })
  );
  return cells;
};
const received = encodePuzzle({
  cells: puzzleCells(["#########."]),
  pieces: "I",
  goal: { kind: "lines", lines: 1 },
  title: "받은 퍼즐 예",
});
const packCode = encodePack({
  title: "팩 예",
  author: "만든 이",
  puzzles: [received, encodePuzzle({ cells: puzzleCells(["#########.", "#########."]), pieces: "I" })],
});
const custom = (code, trial = false) => ({
  ...customPuzzleMode(decodePuzzle(code)),
  puzzleCode: code,
  trialCode: trial ? code : null,
});
const customClear = (mode, code) => solverInputs(mode, searchOptions(decodePuzzle(code)));

const day = () => generateDay(TODAY);
const dailyPuzzle = () => {
  const d = day();
  return dailyPuzzleMode(d.code, { key: d.key, family: d.family });
};

const stage = n => puzzleMode(PUZZLES[n - 1]);

const customBody = { ...MODERN, id: "custom", name: "Custom", previewCount: 3 };

const versusId = (level = LEVELS[0], style = "balanced") => versusMode(level, style);

const raceTarget = (name, player) => {
  const { replay, splits } = botReplay(sprint, { player, name });
  const r = replay.result;
  return {
    replay,
    best: { frames: r.frames, lines: r.lines, pieces: r.pieces, score: r.score },
    splits,
    ...(name ? { friend: name } : {}),
  };
};

const ultraTarget = idleAfter => {
  const { replay, splits } = botReplay(findMode("ultra"), { player: botPlayer({ idleAfter }) });
  return { replay, best: { frames: replay.result.frames, score: replay.result.score }, splits };
};

/** 4줄 우물 만들기 1단계의 풀이(tests/browser/practice.test.mjs와 같은 순서) */
const buildSolution = [
  ...[4, 2, 4, 2].flatMap(n => [...Array(n).fill(BTN.LEFT), BTN.HARD]),
  ...Array.from({ length: 4 }, () => [BTN.RIGHT, BTN.HARD]).flat(),
  ...[3, 4].flatMap(n => [BTN.CW, ...Array(n).fill(BTN.RIGHT), BTN.HARD]),
];

const timeShiftKeys = {
  cw: "ArrowUp",
  ccw: "KeyZ",
  rotate: "KeyA",
  left: "ArrowLeft",
  right: "ArrowRight",
  drop: "Space",
};
const playShift = async (page, moves) => {
  for (const move of moves) {
    for (const action of timeShiftInputs(move)) await tapCode(page, timeShiftKeys[action]);
    await advance(page, 4);
  }
  await screenIs(page, "results");
};
const waitVerdict = async page => {
  await page.waitForFunction(() => !document.getElementById("race-result").textContent.includes("확인하는 중"), null, {
    polling: 50,
    timeout: 30000,
  });
};

const solveShift = (index, { failKeys, cleared, rewindOnly = false, reset = false, locale } = {}) =>
  flow(
    async (page, snap) => {
      const { record, play } = timeShiftSolutions[index];
      const id = TIME_SHIFT_STAGES[index].id;
      await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
      await page.click(`[data-time-shift-stage="${id}"]`);
      await screenIs(page, "play");
      await playShift(page, record);
      await waitVerdict(page);
      await snap("첫 번째 플레이");
      if (rewindOnly) {
        await click(page, '#results [data-action="export"]');
        await snap("도전 공유");
        return;
      }
      await click(page, '#results [data-action="next-puzzle"]');
      await screenIs(page, "play");
      await playShift(page, play);
      await snap("두 번째 플레이");
      if (reset) {
        await click(page, "#time-shift-reset");
        await snap("처음부터");
      }
    },
    {
      failKeys,
      locale,
      storage: cleared ? { "time-shift:progress": cleared.map(i => TIME_SHIFT_STAGES[i].id) } : {},
    }
  );

/** 연습 코스: 마지막 걸음 직전까지 저장해 두고 이어서 */
const lesson = (mode, player, options) => fromRun(() => journal({ mode, player }), options);

const finesseInputs = mode => {
  const BITS = { LEFT: BTN.LEFT, RIGHT: BTN.RIGHT, CW: BTN.CW, CCW: BTN.CCW, R180: BTN.R180 };
  const bits = [];
  return (game, step) => {
    if (!bits.length && step === 0)
      for (const { action, hold } of mode.lesson.path)
        bits.push(...(hold ? Array(20).fill({ held: BITS[action], pressed: 0 }) : [press(BITS[action])]), idle);
    if (step === 0) bits.push(press(BTN.HARD));
    return bits[step] ?? idle;
  };
};

const CASES = {
  // ---- Sprint 40 ----
  "sprint40-clear-first": fromRun(() => sprintClear(), { probes: true }),
  "sprint40-clear-behind-some-splits": fromRun(() => sprintClear(), {
    storage: withSplitsBest([30, -60, -90, -40]),
    probes: true,
  }),
  "sprint40-clear-new-best": fromRun(() => sprintClear(), { storage: withSplitsBest([20, 40, 60, 90]), probes: true }),
  "sprint40-clear-all-ahead": fromRun(() => sprintClear(), { storage: withSplitsBest([120, 240, 360, 480]) }),
  "sprint40-clear-best-without-splits": fromRun(() => sprintClear(), {
    storage: run => ({
      records: { "sprint40|modern": [recordOf(run, { frames: run.frames + 50, splits: undefined })] },
    }),
  }),
  "sprint40-clear-outside-top10": fromRun(() => sprintClear(), { storage: fasterList }),
  "sprint40-clear-race-buttons": fromRun(() => sprintClear(), {
    after: async (page, snap) => {
      await click(page, SPLITS_SUMMARY);
      await click(page, "#results-race-best");
      await screenIs(page, "play");
      await spamToEnd(page);
      await snap("최고 기록과 달리기 결과");
    },
  }),
  "sprint40-clear-retry-seed": fromRun(() => sprintClear(), {
    after: async (page, snap) => {
      await click(page, SPLITS_SUMMARY);
      await click(page, '#results-splits [data-action="retry-seed"]');
      await screenIs(page, "play");
      await spamToEnd(page);
      await snap("같은 순서 결과");
    },
  }),
  "sprint40-first-over-short": fromRun(() => journal({ id: "sprint40", player: spam() }), {
    probes: true,
    after: async (page, snap) => {
      await click(page, "#results-free-practice");
      await screenIs(page, "play");
      await snap("자유 연습");
    },
  }),
  "sprint40-over-short-menu": flow(async (page, snap) => {
    await startFromMenu(page, "sprint40");
    await spamToEnd(page);
    await snap("결과");
    await click(page, '#results [data-action="retry"]');
    await screenIs(page, "play");
    await spamToEnd(page);
    await snap("두 번째 결과");
  }),
  "sprint40-over-midway": fromRun(() => journal({ id: "sprint40", player: botPlayer({ dropAfter: 1100 }) }), {
    storage: { "sprint:history": { modern: { plays: 1 } } },
    probes: true,
  }),
  "sprint40-over-before-split": fromRun(() => journal({ id: "sprint40", player: botPlayer({ dropAfter: 300 }) }), {
    probes: true,
  }),

  // ---- 다른 기본 모드 ----
  "dig-clear": fromRun(() => journal({ id: "dig", player: botPlayer() }), { probes: true }),
  "dig-over": fromRun(() => journal({ id: "dig", player: spam() })),
  "ultra-time": fromRun(() => journal({ id: "ultra", player: botPlayer({ idleAfter: 900 }) }), { probes: true }),
  "ultra-over": fromRun(() => journal({ id: "ultra", player: spam() })),
  "ultra-time-behind-best": fromRun(() => journal({ id: "ultra", player: botPlayer({ idleAfter: 900 }) }), {
    storage: run => ({ records: { "ultra|modern": [recordOf(run, { score: run.score + 500 })] } }),
  }),
  "marathon-clear": fromRun(() => journal({ id: "marathon", player: botPlayer({ pps: 6 }) }), { probes: true }),
  "marathon-over-menu": flow(async (page, snap) => {
    await startFromMenu(page, "marathon");
    await spamToEnd(page);
    await snap("결과");
  }),
  "endless-over": fromRun(() => journal({ id: "endless", player: botPlayer({ dropAfter: 900 }) }), { probes: true }),
  "zen-over": fromRun(() => journal({ id: "zen", player: botPlayer({ dropAfter: 900 }) })),
  "master-over": fromRun(() => journal({ id: "master", player: botPlayer({ dropAfter: 900 }) })),
  "survival-over-short": fromRun(() => journal({ id: "survival", player: spam() }), { probes: true }),
  "survival-over-long": fromRun(() => journal({ id: "survival", player: botPlayer({ dropAfter: 2400 }) }), {
    storage: {
      records: { "survival|modern": [{ frames: 1200, lines: 5, pieces: 30, date: "2026-12-01T00:00:00.000Z" }] },
    },
    probes: true,
  }),
  "survival-over-worse": fromRun(() => journal({ id: "survival", player: botPlayer({ dropAfter: 1900 }) }), {
    storage: {
      records: { "survival|modern": [{ frames: 90000, lines: 90, pieces: 300, date: "2026-12-01T00:00:00.000Z" }] },
    },
    after: async (page, snap) => {
      await click(page, "#survival-retry-seed");
      await screenIs(page, "play");
      await snap("같은 조건 재도전");
    },
  }),
  "daily-challenge-over": fromRun(() => journal({ mode: dailyMode(TODAY), player: botPlayer({ dropAfter: 600 }) }), {
    probes: true,
  }),
  "daily-challenge-clear": fromRun(() => journal({ mode: dailyMode(TODAY), player: botPlayer() }), { probes: true }),
  "custom-rules-endless": fromRun(
    () => journal({ id: "endless", rules: makeCustomRules(customBody), player: botPlayer({ dropAfter: 900 }) }),
    { probes: true }
  ),
  "achievements-already-done": fromRun(() => sprintClear(), {
    storage: {
      achievements: {
        "first-line": "2026-12-01T00:00:00.000Z",
        "first-tetris": "2026-12-01T00:00:00.000Z",
      },
    },
  }),

  "achievements-all-done": fromRun(() => sprintClear(), {
    storage: { achievements: Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, "2026-12-01T00:00:00.000Z"])) },
  }),
  "sprint40-clear-player-name": fromRun(() => sprintClear({ extra: { name: "테스터" } })),
  "survival-rescue": fromRun(() => journal({ id: "survival", player: botPlayer({ dropAfter: 900 }) }), {
    after: async (page, snap) => {
      await click(page, "#survival-rescue");
      await snap("막히기 전 다시");
    },
  }),

  // ---- 영어 화면 ----
  "en-sprint40-behind": fromRun(() => sprintClear(), {
    storage: withSplitsBest([30, -60, -90, -40]),
    locale: "en-US",
    probes: true,
  }),
  "en-versus-lose": fromRun(() => journal({ mode: versusId(), player: spam() }), { locale: "en-US" }),
  "en-survival-over-long": fromRun(() => journal({ id: "survival", player: botPlayer({ dropAfter: 2400 }) }), {
    storage: {
      records: { "survival|modern": [{ frames: 1200, lines: 5, pieces: 30, date: "2026-12-01T00:00:00.000Z" }] },
    },
    locale: "en-US",
  }),
  "en-puzzle-fail": fromRun(() => journal({ mode: stage(1), player: script([BTN.LEFT, BTN.LEFT, BTN.HARD]) }), {
    locale: "en-US",
  }),
  "en-time-shift-1": solveShift(0, { reset: true, locale: "en-US" }),

  // ---- CPU 대전 ----
  "versus-lose": fromRun(() => journal({ mode: versusId(), player: spam() }), { probes: true }),
  "versus-win": fromRun(() => journal({ mode: versusId(), player: botPlayer({ pps: 4 }) }), {
    storage: { "versus:stats": { easy: { win: 2, loss: 1 } } },
    probes: true,
  }),
  "versus-styled-lose": fromRun(() => journal({ mode: versusId(LEVELS[2], "quad"), player: spam() })),

  // ---- 달리기 ----
  "race-sprint-faster": fromRun(() => sprintClear({ target: raceTarget(undefined, botPlayer({ pps: 2 })) }), {
    probes: true,
  }),
  "race-sprint-slower": fromRun(() => sprintClear({ target: raceTarget(undefined, botPlayer({ pps: 4 })) })),
  "race-sprint-same": fromRun(() => sprintClear({ target: raceTarget(undefined, botPlayer()) })),
  "race-friend-faster": fromRun(() => sprintClear({ target: raceTarget("친구", botPlayer({ pps: 2 })) })),
  "race-friend-same": fromRun(() => sprintClear({ target: raceTarget("친구", botPlayer()) })),
  "race-friend-over": fromRun(() =>
    journal({ id: "sprint40", player: spam(), target: raceTarget("친구", botPlayer()) })
  ),
  "race-ultra-higher": fromRun(() =>
    journal({ id: "ultra", player: botPlayer({ idleAfter: 1500 }), target: ultraTarget(600) })
  ),
  "race-ultra-lower": fromRun(() =>
    journal({ id: "ultra", player: botPlayer({ idleAfter: 900 }), target: ultraTarget(1500) })
  ),
  "race-ultra-same": fromRun(() =>
    journal({ id: "ultra", player: botPlayer({ idleAfter: 900 }), target: ultraTarget(900) })
  ),
  "race-friend-link": flow(
    async (page, snap) => {
      await page.waitForFunction(() => document.body.dataset.screen === "replay");
      await click(page, '[data-replay="race"]');
      await screenIs(page, "play");
      await spamToEnd(page);
      await snap("결과");
    },
    { hashFn: async () => `#replay=${await encodeReplayCode(botReplay(sprint, { name: "링크 친구" }).replay)}` }
  ),

  // ---- 퍼즐 ----
  "puzzle-stage1-clear": fromRun(() => journal({ mode: stage(1), player: solverInputs(stage(1)) }), {
    probes: true,
    after: async (page, snap) => {
      await click(page, '#results [data-action="next-puzzle"]');
      await screenIs(page, "play");
      await snap("다음 단계");
    },
  }),
  "puzzle-stage1-clear-again": fromRun(() => journal({ mode: stage(1), player: solverInputs(stage(1)) }), {
    storage: { "puzzle:cleared": [1, 2] },
  }),
  "puzzle-last-clear": fromRun(() => journal({ mode: stage(70), player: solverInputs(stage(70)) }), {
    storage: { "puzzle:cleared": [1, 2, 3] },
  }),
  "puzzle-fail-review": fromRun(() => journal({ mode: stage(1), player: script([BTN.LEFT, BTN.LEFT, BTN.HARD]) }), {
    probes: true,
    after: async (page, snap) => {
      await click(page, "#results-watch");
      await snap("복기");
      await page.click("#puzzle-review >> text=이 수부터 연습");
      await screenIs(page, "play");
      await snap("마지막 수 연습");
      await spamToEnd(page);
      await snap("연습 결과");
    },
  }),
  "puzzle-review-practice-clear": fromRun(() => journal({ mode: stage(1), player: script([BTN.LEFT, BTN.HARD]) }), {
    after: async (page, snap) => {
      await click(page, "#results-watch");
      await page.click("#puzzle-review >> text=이 수부터 연습");
      await screenIs(page, "play");
      await advance(page, 4);
      for (const code of keysFor(solvePuzzle(PUZZLES[0]))) await tapCode(page, code);
      await screenIs(page, "results");
      await snap("연습 결과");
    },
  }),
  "daily-puzzle-fail": fromRun(() => journal({ mode: dailyPuzzle(), player: spam() }), { probes: true }),
  "daily-puzzle-clear": fromRun(
    () =>
      journal({ mode: dailyPuzzle(), player: solverInputs(dailyPuzzle(), searchOptions(decodePuzzle(day().code))) }),
    { probes: true }
  ),
  "received-clear": fromRun(
    () => journal({ mode: custom(received), player: customClear(custom(received), received) }),
    {
      storage: { customPuzzles: { mine: [], received: [{ code: received }] } },
      probes: true,
    }
  ),
  "received-fail": fromRun(() => journal({ mode: custom(received), player: spam() }), { probes: true }),
  "trial-clear": fromRun(
    () => journal({ mode: custom(received, true), player: customClear(custom(received), received) }),
    { probes: true }
  ),
  "trial-fail": fromRun(() => journal({ mode: custom(received, true), player: spam() }), { probes: true }),
  "pack-stage1-clear": fromRun(
    () => journal({ mode: packStageMode(packCode, 0), player: customClear(packStageMode(packCode, 0), received) }),
    { storage: { "puzzle:packs": [{ code: packCode, cleared: [] }] }, probes: true }
  ),
  "pack-stage1-save-fail": fromRun(
    () => journal({ mode: packStageMode(packCode, 0), player: customClear(packStageMode(packCode, 0), received) }),
    { storage: { "puzzle:packs": [{ code: packCode, cleared: [] }] }, failKeys: ["puzzle:packs"] }
  ),
  "pack-stage1-fail": fromRun(() => journal({ mode: packStageMode(packCode, 0), player: spam() }), {
    storage: { "puzzle:packs": [{ code: packCode, cleared: [] }] },
  }),

  // ---- 시간차 ----
  "time-shift-1": solveShift(0, { reset: true }),
  "time-shift-1-challenge-share": solveShift(0, { rewindOnly: true }),
  "time-shift-2": solveShift(1, { cleared: [0] }),
  "time-shift-3": solveShift(2, { cleared: [0, 1] }),
  "time-shift-8-complete": solveShift(7, { cleared: [0, 1, 2, 3, 4, 5, 6] }),
  "time-shift-2-save-fail": solveShift(1, { cleared: [0], failKeys: ["time-shift:progress"] }),
  "time-shift-fail": flow(async (page, snap) => {
    await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
    await page.click(`[data-time-shift-stage="${TIME_SHIFT_STAGES[0].id}"]`);
    await screenIs(page, "play");
    await playShift(page, [[-4], [-4]]);
    await waitVerdict(page);
    await snap("첫 번째 플레이");
    await click(page, '#results [data-action="next-puzzle"]');
    await screenIs(page, "play");
    await playShift(page, [[-4], [4]]);
    await snap("두 번째 플레이");
  }),
  "time-shift-demo": flow(async (page, snap) => {
    await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
    await page.click("text=한 수 체험");
    await screenIs(page, "play");
    await tapCode(page, "Space");
    await advance(page, 6);
    await screenIs(page, "results");
    await snap("결과");
  }),
  "time-shift-friend": flow(
    async (page, snap) => {
      await page.waitForTimeout(100);
      await page.click("dialog[open] button >> text=도전하기");
      await screenIs(page, "play");
      await playShift(page, timeShiftSolutions[0].play);
      await snap("결과");
    },
    {
      hashFn: async () => {
        const moves = [
          { type: "O", x: 3, rot: 0 },
          { type: "O", x: 5, rot: 0 },
        ];
        return `#time-shift=${encodeTimeShiftChallenge(TIME_SHIFT_STAGES[0], moves)}`;
      },
    }
  ),

  // ---- 연습 코스·원정 ----
  "lesson-intro-1-clear": lesson(INTRO_LESSONS[0], script([BTN.LEFT]), { probes: true }),
  "lesson-intro-4-clear": lesson(INTRO_LESSONS[3], spam()),
  "lesson-intro-4-fail": lesson(INTRO_LESSONS[3], script([BTN.LEFT, BTN.HARD])),
  "lesson-gesture-1-fail": lesson(GESTURE_LESSONS[0], spam()),
  "lesson-finesse-1-clear": lesson(FINESSE_LESSONS[0], finesseInputs(FINESSE_LESSONS[0])),
  "lesson-finesse-1-fail": lesson(FINESSE_LESSONS[0], script([BTN.RIGHT, BTN.RIGHT, BTN.HARD]), { probes: true }),
  "lesson-finesse-2-clear": lesson(FINESSE_LESSONS[1], finesseInputs(FINESSE_LESSONS[1])),
  "lesson-finesse-10-fail": lesson(FINESSE_LESSONS[9], spam()),
  "lesson-downstack-1-clear": lesson(DOWNSTACK_LESSONS[0], script([BTN.HARD]), { probes: true }),
  "lesson-downstack-1-fail": lesson(DOWNSTACK_LESSONS[0], script([BTN.LEFT, BTN.HARD])),
  "lesson-downstack-1-hinted-clear": fromRun(() =>
    journal({ mode: DOWNSTACK_LESSONS[0], player: script([BTN.HARD]), actions: ["hint"] })
  ),
  "lesson-build-1-clear": lesson(BUILD_LESSONS[0], script(buildSolution), { probes: true }),
  "lesson-build-1-fail": lesson(BUILD_LESSONS[0], spam()),
  "lesson-battle-1-fail": lesson(BATTLE_LESSONS[0], spam(), { probes: true }),
  "lesson-battle-2-fail": lesson(BATTLE_LESSONS[1], script([BTN.CW, BTN.HARD])),
  "lesson-battle-1-try": lesson(BATTLE_LESSONS[0], script([BTN.CW, BTN.LEFT, BTN.HARD])),
  "expedition-1-clear": fromRun(() => journal({ mode: EXPEDITION_STAGES[0], player: botPlayer() }), { probes: true }),
  "expedition-1-bonus": fromRun(() => journal({ mode: EXPEDITION_STAGES[0], player: botPlayer({ hold: false }) })),
  "expedition-5-fail": fromRun(() => journal({ mode: EXPEDITION_STAGES[4], player: spam() })),
};

const main = async () => {
  const args = Object.fromEntries(
    process.argv.slice(2).map(a => {
      const [k, v] = a.replace(/^--/, "").split("=");
      return [k, v ?? true];
    })
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tetrisharp-snapshot-"));
  const { outFile } = await build({ outFile: path.join(dir, "index.html") });
  const html = fs.readFileSync(outFile, "utf8");
  const browser = await chromium.launch(launchOptions(chromium));
  const out = {};
  const failed = [];
  try {
    for (const [name, c] of Object.entries(CASES)) {
      if (args.only && !name.includes(String(args.only))) continue;
      try {
        const { hashFn, run, ...options } = c.setup();
        const hash = hashFn ? await hashFn() : "";
        out[name] = await withPage(browser, html, { ...options, hash }, run);
        console.log(`ok   ${name} (${out[name].snaps.length})`);
      } catch (e) {
        failed.push(name);
        console.log(`FAIL ${name}: ${String(e.message).split("\n")[0]}`);
      }
    }
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (args.out) fs.writeFileSync(String(args.out), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${Object.keys(out).length}개 기록, ${failed.length}개 실패`);
  if (failed.length) process.exitCode = 1;
};

// tools/flow-snapshot.mjs가 판 만들기·화면 조작 도우미를 다시 쓴다(직접 실행할 때만 기록한다)
export {
  ORIGIN,
  NOW,
  PREFIX,
  journal,
  botPlayer,
  botReplay,
  spam,
  script,
  solverInputs,
  recordOf,
  prepare,
  advance,
  tapCode,
  lastStep,
  screenIs,
  spamToEnd,
  sprint,
  sprintClear,
  stage,
  custom,
  received,
  packCode,
  dailyPuzzle,
  versusId,
  raceTarget,
  withSplitsBest,
  playShift,
  waitVerdict,
  findMode,
  TODAY,
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
