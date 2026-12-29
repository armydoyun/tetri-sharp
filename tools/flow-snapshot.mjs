// 판 흐름 특성 기록: 빌드한 앱을 시작·일시정지·다시 시작·나가기·저장·이어서 하기·입력 방식별로 몰고 가며
// 단계마다 화면(body·DOM·보드 그림·포커스·알림·정보 칸)과 효과음·진동·localStorage를 JSON으로 남긴다.
// 판 흐름 코드를 옮길 때 전후가 같은지 비교한다(난수·시계·프레임을 고정해 몇 번을 돌려도 같은 파일이 나온다).
//
//   node tools/flow-snapshot.mjs --out=before.json              빌드해서 모든 흐름을 기록
//   node tools/flow-snapshot.mjs --only=touch --out=a.json       이름에 touch가 든 흐름만
//   node tools/flow-snapshot.mjs --diff=before.json,after.json   처음 다른 곳만 보인다
//
// 판 만들기·환경 고정은 tools/result-snapshot.mjs의 도우미를 다시 쓴다.
/* global document, window, localStorage, history, PointerEvent -- page.evaluate·addInitScript 안은 브라우저에서 실행된다 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { clickHome, openHomeTab } from "../tests/helpers/ui-scenarios.mjs";
import {
  ORIGIN,
  NOW,
  PREFIX,
  TODAY,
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
  raceTarget,
  withSplitsBest,
  playShift,
  waitVerdict,
} from "./result-snapshot.mjs";
import { BTN } from "../js/core/engine.js";
import { INTRO_LESSONS } from "../js/modes/intro-lessons.js";
import { DOWNSTACK_LESSONS } from "../js/modes/downstack.js";
import { EXPEDITION_STAGES } from "../js/modes/expedition.js";
import { TIME_SHIFT_STAGES } from "../js/modes/time-shift.js";
import { packStageMode } from "../js/modes/puzzle-pack.js";
import { encodeTimeShiftChallenge } from "../js/modes/time-shift-share.js";
import { encodeReplayCode } from "../js/replay/share.js";
import { dailyMode } from "../js/modes/daily.js";
import { timeShiftSolutions } from "../tests/helpers/time-shift-solutions.mjs";

// ---- 브라우저 쪽 ----

/** 진동·효과음(가짜 AudioContext)·게임패드·문서 숨김을 기록하거나 흉내 낸다 */
const extraStubs = () => {
  window.__log = [];
  Object.defineProperty(navigator, "vibrate", {
    value: pattern => {
      window.__log.push(`vibrate ${JSON.stringify(pattern)}`);
      return true;
    },
  });
  const param = log => ({
    value: 0,
    setValueAtTime(v) {
      log?.(v);
    },
    setValueCurveAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
    setTargetAtTime() {},
  });
  const node = extra => ({ connect() {}, disconnect() {}, ...extra });
  window.AudioContext = class {
    state = "running";
    sampleRate = 8000;
    destination = node();
    get currentTime() {
      return performance.now() / 1000;
    }
    resume() {
      return Promise.resolve();
    }
    createBuffer(_channels, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createWaveShaper() {
      return node({ curve: null });
    }
    createGain() {
      return node({ gain: param() });
    }
    createBiquadFilter() {
      return node({ frequency: param(), Q: param() });
    }
    createOscillator() {
      const osc = node({ type: "sine", start() {}, stop() {} });
      osc.frequency = param(v => window.__log.push(`osc ${osc.type} ${Math.round(v * 100) / 100}`));
      return osc;
    }
    createBufferSource() {
      return node({ buffer: null, start: () => window.__log.push("noise"), stop() {} });
    }
  };
  window.__pad = null;
  Object.defineProperty(navigator, "getGamepads", { value: () => (window.__pad ? [window.__pad] : []) });
  window.__hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hidden });
};

const capture = async (page, label) => {
  await advance(page, 3);
  await page.waitForTimeout(60);
  return page.evaluate(label => {
    const hash = text => {
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      return (h >>> 0).toString(16);
    };
    const describe = el =>
      !el || el === document.body
        ? null
        : `${el.tagName.toLowerCase()}${[...el.attributes]
            .filter(a => a.name === "id" || a.name.startsWith("data-"))
            .map(a => `[${a.name}=${a.value}]`)
            .join("")}`;
    const walk = (el, depth, out) => {
      const tag = el.tagName.toLowerCase();
      if (tag === "svg" || tag === "script" || tag === "style") return;
      let line = " ".repeat(depth) + tag;
      for (const a of el.attributes) line += ` ${a.name}=${JSON.stringify(a.value)}`;
      const own = [...el.childNodes]
        .filter(n => n.nodeType === 3)
        .map(n => n.textContent.trim())
        .filter(Boolean)
        .join(" ");
      if (own) line += ` "${own}"`;
      if (el.disabled) line += " :disabled";
      if (tag === "input" || tag === "textarea" || tag === "progress") line += ` :value=${el.value}`;
      if (el.checked) line += " :checked";
      if (tag === "canvas" && el.getClientRects().length && el.width) line += ` :px=${hash(el.toDataURL())}`;
      out.push(line);
      const inner = [];
      for (const child of el.children) walk(child, depth + 1, inner);
      // 감춘 곳(hidden·닫힌 대화상자)은 줄 수와 해시만 남긴다
      if (el.hidden || (tag === "dialog" && !el.open)) {
        if (inner.length) out.push(`${" ".repeat(depth + 1)}… ${inner.length} ${hash(inner.join("\n"))}`);
      } else out.push(...inner);
    };
    const text = id => document.getElementById(id)?.textContent ?? "";
    const attrs = el => [...el.attributes].map(a => `${a.name}=${a.value}`).join(" ");
    const dom = [];
    walk(document.body, 0, dom);
    const log = window.__log.splice(0);
    return {
      label,
      screen: document.body.dataset.screen,
      root: attrs(document.documentElement),
      body: attrs(document.body),
      panels: ["menu", "pause", "confirm", "results", "scene-result", "countdown", "replay-bar"].filter(
        id => !document.getElementById(id).hidden
      ),
      dialogs: [...document.querySelectorAll("dialog[open]")].map(d => d.id),
      title: text("session-title"),
      objective: text("mode-objective-text"),
      focus: describe(document.activeElement),
      notices: Object.fromEntries(
        [
          "sr-status",
          "menu-notice",
          "action",
          "countdown-label",
          "resume-save-status",
          "downstack-status",
          "race-result",
          "results-split-note",
          "sprint-guide",
          "time-shift-preview-status",
          "replay-status",
          "replay-note",
          "confirm-title",
        ].map(id => [id, text(id)])
      ),
      hud: [...document.querySelectorAll(".hud [data-hud]")].map(c => c.textContent.replace(/\s+/g, " ").trim()),
      scroll: window.scrollY,
      history: `${history.length} ${JSON.stringify(history.state)}`,
      log,
      storage: Object.fromEntries(
        Object.keys(localStorage)
          .sort()
          .map(k => [k, localStorage.getItem(k)])
      ),
      dom,
    };
  }, label);
};

// ---- 조작 ----

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const click = async (page, selector) => {
  await page.click(selector);
  await advance(page, 2);
  await wait(40);
};
const key = async (page, code, after = 1) => {
  await tapCode(page, code, after);
  await wait(20);
};
/** 대화상자의 Esc 닫기는 브라우저가 처리하므로 진짜 키 입력을 쓴다 */
const escape = async page => {
  await page.keyboard.press("Escape");
  await advance(page, 2);
  await wait(60);
};
const emit = (page, target, type) =>
  page.evaluate(
    ({ target, type }) =>
      (target === "window" ? window : document).dispatchEvent(new Event(type, { bubbles: target === "document" })),
    { target, type }
  );
const back = async page => {
  await page.evaluate(() => history.back());
  await wait(150);
  await advance(page, 2);
};
const startMode = async (page, id) => {
  await openHomeTab(page, `[data-mode="${id}"]`);
  if (await page.locator(`#more-modes:not([open]) [data-mode="${id}"]`).count()) await page.click("#more-modes-toggle");
  await click(page, `[data-mode="${id}"]`);
};
const playMode = async (page, id) => {
  await startMode(page, id);
  await screenIs(page, "play");
};
const openList = async (page, button) => {
  const dialog = button === "#open-practice" ? "#practice" : "#puzzles";
  if (await page.locator(`${dialog}[open]`).count()) await escape(page);
  await clickHome(page, button);
};
const drill = async (page, name) => {
  await openList(page, "#open-practice");
  await click(page, `[data-drill="${name}"]`);
};
const lessonStage = async (page, group, index = 0) => {
  await drill(page, group);
  await click(page, `[data-practice-stage] >> nth=${index}`);
};
const drop = async (page, n = 1) => {
  for (let i = 0; i < n; i++) await key(page, "Space", 3);
};
const touchTap = async (page, id) => {
  await page.evaluate(id => {
    const button = document.querySelector(`[data-touch="${id}"]`);
    const options = { pointerId: 7, button: 0, bubbles: true, cancelable: true, pointerType: "touch" };
    button.dispatchEvent(new PointerEvent("pointerdown", options));
    window.advanceFrame();
    button.dispatchEvent(new PointerEvent("pointerup", options));
  }, id);
  await advance(page, 2);
  await wait(40);
};
/** 보드 위 제스처: from → to(보드 상자 비율). 한 번에 보내 걸린 시간이 늘 0에 가깝다 */
const gesture = async (page, from, to = from) => {
  await page.evaluate(
    ({ from, to }) => {
      const wrap = document.querySelector(".board-wrap");
      const r = wrap.getBoundingClientRect();
      const at = ([x, y]) => ({ clientX: r.left + r.width * x, clientY: r.top + r.height * y });
      const fire = (type, point) =>
        wrap.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 9,
            button: 0,
            bubbles: true,
            cancelable: true,
            pointerType: "touch",
            ...at(point),
          })
        );
      fire("pointerdown", from);
      for (let i = 1; i <= 4; i++)
        fire("pointermove", [from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4]);
      window.advanceFrame();
      fire("pointerup", to);
    },
    { from, to }
  );
  await advance(page, 3);
  await wait(20);
};
const padSet = (page, pressed) =>
  page.evaluate(pressed => {
    window.__pad = {
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 })),
      axes: [0, 0],
    };
  }, pressed);
const padPress = async (page, button, frames = 2) => {
  await padSet(page, [button]);
  await advance(page, frames);
  await padSet(page, []);
  await advance(page, 2);
  await wait(60);
};
const resume = async (page, built) => {
  await click(page, "#continue-run");
  await screenIs(page, "play");
  if (built) {
    await lastStep(page, built.last);
    await screenIs(page, "results");
  }
};

/** 연습 옆의 다시 시작(좁은 화면이 아니면 없을 수 있다) */
const retryLesson = async page => {
  if (await page.locator("#downstack-retry").isVisible()) await click(page, "#downstack-retry");
};

/** Node에서 만든 리플레이의 날짜는 실제 시계를 따르므로 고정한다 */
const FIXED_DATE = "2026-12-01T00:00:00.000Z";
const replayOf = (...args) => {
  const made = botReplay(...args);
  made.replay.date = FIXED_DATE;
  return made;
};
const raceOf = (...args) => {
  const made = raceTarget(...args);
  made.replay.date = FIXED_DATE;
  return made;
};

// ---- 흐름 ----

const DEFAULTS = {
  settings: { access: { countdown: "normal", announce: "on", vibrate: "on" }, volume: 60 },
  storage: { welcomeSeen: true },
};
const NO_COUNTDOWN = { access: { countdown: "off", announce: "on", vibrate: "on" }, volume: 60 };
const TOUCH = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** @param {(page: any, snap: (label: string) => Promise<void>) => Promise<void>} run */
const flow = (run, options = {}) => ({ run, ...options });
/** 저장해 둔 판(journal)이 있는 상태에서 시작하는 흐름 */
const saved = (make, run, options = {}) => ({
  run,
  ...options,
  make: () => {
    const built = make();
    return {
      built,
      storage: { "run:suspended": built.entry, ...(options.storage ?? {}) },
    };
  },
});

const midSprint = () => journal({ id: "sprint40", player: botPlayer({ dropAfter: 1100 }) });

/** 결과 뒤 Esc: 돌아갈 목록이 setTimeout으로 열린다 */
const escList = make =>
  saved(
    make,
    async (page, snap, built) => {
      await resume(page, built);
      await snap("결과");
      await key(page, "Escape");
      await wait(100);
      await snap("Esc 뒤 목록");
      await escape(page);
      await snap("목록 닫음");
    },
    { settings: NO_COUNTDOWN }
  );

const FLOWS = {
  // ---- 시작·일시정지·재개·첫 스프린트 안내 ----
  "start-pause-resume": flow(
    async (page, snap) => {
      await snap("첫 화면");
      await startMode(page, "sprint40");
      await snap("카운트다운");
      await advance(page, 20);
      await snap("카운트다운 중간");
      await advance(page, 25);
      await snap("GO");
      await advance(page, 25);
      await snap("플레이");
      for (const code of ["ArrowLeft", "ArrowUp", "Space", "KeyC", "ArrowRight", "KeyZ", "Space"])
        await key(page, code, 2);
      await snap("몇 수");
      await key(page, "Escape");
      await snap("Esc 일시정지");
      await advance(page, 30);
      await snap("일시정지 30프레임");
      await key(page, "Escape");
      await snap("Esc 재개");
      await key(page, "KeyP");
      await snap("P 일시정지");
      await click(page, '[data-action="resume"]');
      await snap("계속 버튼");
      await click(page, "#pause-game");
      await snap("머리글 일시정지");
      await click(page, '[data-action="resume"]');
      await click(page, "#open-help");
      await snap("도움말(판 중)");
      await escape(page);
      await snap("도움말 닫음");
      await click(page, '[data-action="resume"]');
      await click(page, "#open-settings");
      await snap("설정(판 중)");
      await click(page, '#settings .dialog-body button[aria-pressed="false"] >> nth=0');
      await snap("설정 바꿈");
      await escape(page);
      await snap("설정 닫음");
      await click(page, '[data-action="resume"]');
      await drop(page, 2);
      await snap("재개 뒤 두 수");
      await spamToEnd(page);
      await snap("첫 스프린트 결과");
      await key(page, "KeyR", 1);
      await snap("R로 다시: 두 번째 판(안내 없음)");
    },
    { storage: {} }
  ),
  "first-sprint-guide-clear": flow(
    async (page, snap) => {
      await startMode(page, "sprint40");
      await screenIs(page, "play");
      await snap("안내 플레이");
      await key(page, "ArrowLeft");
      await key(page, "ArrowUp");
      await key(page, "KeyC");
      await snap("조작 관찰 뒤");
      await drop(page);
      await snap("첫 착지 뒤");
      await click(page, "#go-home");
      await snap("나가기 확인");
      await click(page, '[data-confirm="ok"]');
      await snap("첫 화면");
    },
    { storage: {} }
  ),
  "countdown-pause": flow(async (page, snap) => {
    await startMode(page, "sprint40");
    await advance(page, 5);
    await key(page, "Escape");
    await snap("카운트다운 중 일시정지");
    await advance(page, 30);
    await snap("멈춰 있음");
    await key(page, "Escape");
    await snap("카운트다운 재개");
    await advance(page, 5);
    await emit(page, "window", "blur");
    await snap("카운트다운 중 blur");
    await click(page, '[data-action="resume"]');
    await screenIs(page, "play");
    await snap("플레이");
    await key(page, "KeyR");
    await snap("확인");
    await click(page, '[data-confirm="ok"]');
    await advance(page, 3);
    await key(page, "KeyR");
    await snap("카운트다운 중 R 확인");
    await key(page, "Escape");
    await snap("취소 뒤 카운트다운");
  }),
  "countdown-short": flow(
    async (page, snap) => {
      await startMode(page, "ultra");
      await snap("짧은 카운트다운");
      await advance(page, 20);
      await snap("시작");
    },
    { settings: { access: { countdown: "short" } } }
  ),

  // ---- 다시 시작 확인 ----
  "restart-confirm": flow(async (page, snap) => {
    await playMode(page, "sprint40");
    await drop(page, 3);
    await key(page, "KeyR");
    await snap("R 확인");
    await key(page, "KeyP");
    await snap("확인 중 P: 취소");
    await key(page, "KeyR");
    await key(page, "Escape");
    await snap("확인 중 Esc: 취소");
    await key(page, "KeyR");
    await key(page, "KeyR");
    await snap("R 두 번: 다시 시작");
    await screenIs(page, "play");
    await drop(page, 2);
    await key(page, "KeyP");
    await key(page, "KeyR");
    await snap("일시정지에서 R 확인");
    await click(page, '[data-confirm="cancel"]');
    await snap("취소: 일시정지");
    await click(page, '[data-action="retry"]');
    await snap("다시 시작 버튼 확인");
    await click(page, '[data-confirm="ok"]');
    await snap("확정");
  }),
  "restart-instant": saved(
    midSprint,
    async (page, snap) => {
      await resume(page);
      await snap("이어서 플레이");
      await key(page, "KeyR");
      await snap("묻지 않고 다시");
    },
    { settings: { ...NO_COUNTDOWN, access: { ...NO_COUNTDOWN.access, restart: "instant" } } }
  ),

  // ---- 나가기 ----
  "leave-logo": saved(midSprint, async (page, snap) => {
    await resume(page);
    await snap("이어서 플레이");
    await click(page, "#go-home");
    await snap("로고 확인");
    await key(page, "Escape");
    await snap("취소");
    await click(page, "#go-home");
    await click(page, '[data-confirm="ok"]');
    await snap("첫 화면(업적)");
    await playMode(page, "sprint40");
    await drop(page, 2);
    await key(page, "KeyP");
    await click(page, '#pause [data-action="menu"]');
    await snap("일시정지에서 첫 화면 확인");
    await click(page, '[data-confirm="cancel"]');
    await snap("취소: 일시정지");
    await click(page, '#pause [data-action="menu"]');
    await click(page, '[data-confirm="ok"]');
    await snap("첫 화면");
    await click(page, "#go-home");
    await snap("첫 화면에서 로고");
  }),
  "leave-lesson-list": flow(
    async (page, snap) => {
      await lessonStage(page, "intro");
      await screenIs(page, "play");
      await snap("입문 플레이");
      await click(page, "#go-home");
      await snap("연습 목록으로 확인");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("연습 목록");
      await escape(page);
      await snap("닫음");
      await clickHome(page, '[data-mode="expedition"]');
      await click(page, "[data-expedition-stage] >> nth=0");
      await screenIs(page, "play");
      await key(page, "KeyP");
      await click(page, '#pause [data-action="menu"]');
      await snap("원정 목록으로 확인");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("원정 목록");
      await escape(page);
      await openList(page, "#open-puzzles");
      await click(page, '[data-puzzle="1"]');
      await screenIs(page, "play");
      await click(page, "#go-home");
      await snap("퍼즐 목록으로 확인");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("퍼즐 목록");
    },
    { settings: NO_COUNTDOWN }
  ),

  // ---- 끝 → 결과 → 다시 ----
  "finish-retry": saved(
    () => sprintClear(),
    async (page, snap, built) => {
      await resume(page, built);
      await snap("결과");
      await key(page, "KeyN");
      await snap("결과에서 N(다음 없음)");
      await key(page, "KeyR");
      await snap("R 다시 하기");
      await screenIs(page, "play");
      await spamToEnd(page);
      await snap("두 번째 결과");
      await click(page, '#results [data-action="retry"]');
      await snap("버튼 다시 하기");
      await screenIs(page, "play");
      await spamToEnd(page);
      await key(page, "Escape");
      await snap("Esc 첫 화면");
    }
  ),
  "finish-retry-seed": saved(
    () => sprintClear(),
    async (page, snap, built) => {
      await resume(page, built);
      await click(page, "#results-more > summary");
      await click(page, '#results-splits [data-action="retry-seed"]');
      await snap("같은 순서로 다시");
      await screenIs(page, "play");
      await drop(page, 3);
      await snap("같은 순서 플레이");
    }
  ),
  "esc-list-puzzle": escList(() => journal({ mode: stage(1), player: solverInputs(stage(1)) })),
  "esc-list-expedition": escList(() => journal({ mode: EXPEDITION_STAGES[0], player: botPlayer() })),
  "esc-list-downstack": escList(() => journal({ mode: DOWNSTACK_LESSONS[0], player: script([BTN.HARD]) })),
  "esc-list-daily-puzzle": escList(() => journal({ mode: dailyPuzzle(), player: spam() })),
  "esc-list-received": escList(() => journal({ mode: custom(received), player: spam() })),
  "esc-list-trial": escList(() => journal({ mode: custom(received, true), player: spam() })),
  "esc-list-pack": {
    ...escList(() => journal({ mode: packStageMode(packCode, 0), player: spam() })),
    storage: { "puzzle:packs": [packCode] },
  },

  // ---- 저장 ----
  autosave: flow(async (page, snap) => {
    await playMode(page, "sprint40");
    await snap("시작 저장");
    await advance(page, 620);
    await snap("10초 저장");
    await advance(page, 300);
    await snap("저장 사이");
    await emit(page, "window", "blur");
    await snap("blur 일시정지·저장");
    await click(page, '[data-action="resume"]');
    await advance(page, 100);
    await page.evaluate(() => (window.__hidden = true));
    await emit(page, "document", "visibilitychange");
    await snap("숨김: 일시정지");
    await emit(page, "document", "visibilitychange");
    await snap("일시정지 중 숨김: 저장");
    await page.evaluate(() => (window.__hidden = false));
    await emit(page, "document", "visibilitychange");
    await snap("다시 보임");
    await click(page, '[data-action="resume"]');
    await advance(page, 100);
    await emit(page, "window", "pagehide");
    await snap("pagehide 저장");
    await key(page, "KeyP");
    await click(page, '#pause [data-action="menu"]');
    await click(page, '[data-confirm="ok"]');
    await emit(page, "window", "storage");
    await snap("첫 화면 storage");
  }),
  "reload-continue": flow(async (page, snap) => {
    await playMode(page, "sprint40");
    for (const code of ["ArrowLeft", "Space", "ArrowUp", "Space", "KeyC"]) await key(page, code, 3);
    await key(page, "KeyP");
    await snap("일시정지 저장");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await snap("새로고침 뒤 첫 화면");
    await page.click("#continue-run");
    await snap("이어서: 카운트다운");
    await screenIs(page, "play");
    await snap("이어서 플레이");
    await drop(page);
    await key(page, "KeyP");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await startMode(page, "ultra");
    await snap("저장된 판 버릴지 묻기");
    await escape(page);
    await snap("취소");
    await startMode(page, "ultra");
    await click(page, "#ask-ok");
    await snap("새 판");
  }),
  "continue-broken": saved(
    () => {
      const built = midSprint();
      return { ...built, entry: { ...built.entry, fingerprint: "broken" } };
    },
    async (page, snap) => {
      await page.click("#continue-run");
      await wait(200);
      await advance(page, 3);
      await snap("이어서 실패");
    }
  ),

  // ---- CPU 대전 ----
  versus: flow(async (page, snap) => {
    await clickHome(page, '[data-mode="versus"]');
    await snap("대전 고르기");
    await click(page, '#versus [data-level="easy"]');
    await snap("카운트다운");
    await screenIs(page, "play");
    for (const code of ["Space", "ArrowLeft", "Space", "ArrowRight", "Space"]) await key(page, code, 3);
    await advance(page, 300);
    await snap("플레이");
    await key(page, "KeyP");
    await snap("일시정지");
    await key(page, "KeyP");
    await spamToEnd(page);
    await snap("결과");
    await key(page, "KeyR");
    await snap("다시 대전");
    await screenIs(page, "play");
    await drop(page, 2);
    await click(page, "#go-home");
    await click(page, '[data-confirm="ok"]');
    await snap("첫 화면");
  }),

  // ---- 달리기 ----
  race: flow(
    async (page, snap) => {
      await openHomeTab(page, "#open-records");
      await click(page, "#open-records");
      await snap("기록");
      await click(page, "#records-race");
      await snap("기록과 달리기 카운트다운");
      await screenIs(page, "play");
      await drop(page, 3);
      await advance(page, 120);
      await snap("달리기 플레이");
      await key(page, "KeyP");
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await click(page, "#continue-run");
      await screenIs(page, "play");
      await snap("달리기 이어서");
      await spamToEnd(page);
      await snap("달리기 결과");
      await key(page, "KeyR");
      await snap("다시 달리기");
    },
    {
      storage: (() => {
        const target = raceOf(undefined, botPlayer({ pps: 2 }));
        const run = {
          ...target.best,
          level: 1,
          splits: target.splits,
        };
        return {
          welcomeSeen: true,
          lastMode: "sprint40",
          records: { "sprint40|modern": [recordOf(run)] },
          "replay:best": { "sprint40|modern": [target.replay] },
        };
      })(),
    }
  ),
  "race-friend": flow(
    async (page, snap) => {
      await clickHome(page, '[data-mode="daily"]');
      await page.fill("#daily-paste", await dailyCode());
      await click(page, "#daily-race");
      await screenIs(page, "play");
      await snap("친구 기록과 달리기");
      await drop(page, 3);
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await snap("첫 화면");
      await clickHome(page, '[data-mode="daily"]');
      await click(page, "#daily-start");
      await screenIs(page, "play");
      await snap("오늘의 도전");
    },
    { settings: NO_COUNTDOWN }
  ),
  "race-link-replay": flow(
    async (page, snap) => {
      await page.waitForFunction(() => document.body.dataset.screen === "replay");
      await snap("링크 리플레이");
      await click(page, '[data-replay="race"]');
      await snap("달리기");
      await screenIs(page, "play");
      await spamToEnd(page);
      await snap("결과");
    },
    {
      settings: NO_COUNTDOWN,
      hashFn: async () => `#replay=${await encodeReplayCode(replayOf(sprint, { name: "링크 친구" }).replay)}`,
    }
  ),

  // ---- 시간차 ----
  "time-shift": flow(
    async (page, snap) => {
      const { record, play } = timeShiftSolutions[0];
      await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
      await click(page, `[data-time-shift-stage="${TIME_SHIFT_STAGES[0].id}"]`);
      await screenIs(page, "play");
      await snap("첫 번째 플레이");
      await key(page, "KeyP");
      await snap("일시정지");
      await key(page, "KeyP");
      await playShift(page, record);
      await waitVerdict(page);
      await snap("되감기 전 결과");
      await click(page, '#results [data-action="next-puzzle"]');
      await screenIs(page, "play");
      await snap("두 번째 플레이");
      await key(page, "KeyP");
      await snap("두 번째 일시정지");
      await click(page, "#pause-time-shift-reset");
      await snap("처음부터 확인");
      await click(page, '[data-confirm="cancel"]');
      await snap("취소");
      await click(page, '#pause [data-action="retry"]');
      await snap("2차 재도전 확인");
      await click(page, '[data-confirm="ok"]');
      await snap("다시 두 번째");
      await screenIs(page, "play");
      await playShift(page, play);
      await snap("결과");
      await click(page, '#results [data-action="export"]');
      await snap("공유");
      await escape(page);
      await snap("공유 닫음");
      await key(page, "KeyN");
      await snap("다음 단계");
      await screenIs(page, "play");
      await key(page, "KeyP");
      await click(page, "#pause-game").catch(() => {});
      await click(page, '#pause [data-action="menu"]');
      await snap("단계 목록으로 확인");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("단계 목록");
      await escape(page);
      await snap("닫음");
    },
    { settings: NO_COUNTDOWN }
  ),
  "time-shift-fail-reset": flow(
    async (page, snap) => {
      await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
      await click(page, `[data-time-shift-stage="${TIME_SHIFT_STAGES[0].id}"]`);
      await screenIs(page, "play");
      await playShift(page, [[-4], [-4]]);
      await waitVerdict(page);
      await snap("풀 수 없는 기록");
      await key(page, "KeyR");
      await snap("다시 기록");
      await screenIs(page, "play");
      await playShift(page, timeShiftSolutions[0].record);
      await click(page, '#results [data-action="next-puzzle"]');
      await screenIs(page, "play");
      await playShift(page, [[-4], [4]]);
      await snap("실패");
      await click(page, "#time-shift-reset");
      await snap("처음부터");
    },
    { settings: NO_COUNTDOWN }
  ),
  "time-shift-demo-friend": flow(
    async (page, snap) => {
      await wait(100);
      await snap("친구 링크");
      await click(page, "dialog[open] button >> text=도전하기");
      await screenIs(page, "play");
      await snap("친구 도전");
      await playShift(page, timeShiftSolutions[0].play);
      await snap("결과");
      await key(page, "Escape");
      await wait(100);
      await snap("Esc 목록");
      await click(page, "text=한 수 체험");
      await screenIs(page, "play");
      await snap("체험");
      await key(page, "Space", 6);
      await screenIs(page, "results");
      await snap("체험 결과");
      await key(page, "KeyN");
      await snap("체험에서 N");
      await click(page, '#results [data-action="retry"]');
      await snap("체험 다시");
    },
    {
      settings: NO_COUNTDOWN,
      hashFn: async () => {
        const moves = [
          { type: "O", x: 3, rot: 0 },
          { type: "O", x: 5, rot: 0 },
        ];
        return `#time-shift=${encodeTimeShiftChallenge(TIME_SHIFT_STAGES[0], moves)}`;
      },
    }
  ),

  // ---- 퍼즐·되돌리기 ----
  "puzzle-hint-fail": flow(
    async (page, snap) => {
      await openList(page, "#open-puzzles");
      await click(page, '[data-puzzle="2"]');
      await screenIs(page, "play");
      await snap("퍼즐");
      await key(page, "KeyH");
      await waitHint(page);
      await snap("첫 수 보기");
      await key(page, "KeyH");
      await snap("힌트 숨기기");
      await click(page, "#downstack-hint");
      await waitHint(page);
      await key(page, "ArrowLeft");
      await key(page, "KeyU");
      await snap("퍼즐 되돌리기 없음");
      await click(page, "#downstack-retry");
      await snap("다시 시작");
      for (let i = 0; i < 4; i++) await key(page, "ArrowLeft", 2);
      await drop(page, 1);
      for (let i = 0; i < 40 && (await page.evaluate(() => document.body.dataset.screen)) === "play"; i++)
        await drop(page);
      await snap("실패 결과");
      await key(page, "KeyH");
      await click(page, "#results-watch");
      await snap("마지막 수 보기");
      await click(page, "#puzzle-review button >> text=이 수부터 연습");
      await wait(200);
      await snap("이 수부터 연습");
      await key(page, "KeyH");
      await waitHint(page);
      await snap("연습 힌트");
      await drop(page);
      await snap("연습 한 수 뒤");
      await key(page, "KeyP");
      await snap("결과에서 P: 목록");
    },
    { settings: NO_COUNTDOWN }
  ),
  "trial-undo": saved(
    () => journal({ mode: custom(received, true), player: spam() }),
    async (page, snap, built) => {
      await resume(page, built);
      await snap("시험 실패");
      await key(page, "KeyU");
      await snap("실패에서 되돌리기");
      await drop(page, 3);
      await snap("다시 실패");
      await click(page, "#undo-piece");
      await snap("버튼 되돌리기");
      await key(page, "KeyP");
      await key(page, "KeyU");
      await snap("일시정지에서 되돌리기");
    },
    { settings: NO_COUNTDOWN }
  ),
  "practice-undo": flow(
    async (page, snap) => {
      await drill(page, "free");
      await screenIs(page, "play");
      await key(page, "KeyU");
      await snap("되돌릴 것 없음");
      await drop(page, 3);
      await key(page, "KeyU");
      await snap("되돌리기");
      await click(page, "#undo-piece");
      await snap("버튼 되돌리기");
      await key(page, "KeyR");
      await snap("연습 확인");
      await key(page, "Escape");
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("연습 목록");
    },
    { settings: NO_COUNTDOWN }
  ),

  // ---- 레슨·다음 단계 ----
  "lesson-next": saved(
    () => journal({ mode: INTRO_LESSONS[0], player: script([BTN.LEFT]) }),
    async (page, snap, built) => {
      await resume(page, built);
      await snap("입문 결과");
      await key(page, "KeyN");
      await snap("다음 단계(키)");
      await screenIs(page, "play");
      await snap("2단계");
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await escape(page);
      await clickHome(page, '[data-mode="expedition"]');
      await snap("원정 목록");
    },
    { settings: NO_COUNTDOWN }
  ),
  "lesson-next-expedition": saved(
    () => journal({ mode: EXPEDITION_STAGES[0], player: botPlayer() }),
    async (page, snap, built) => {
      await resume(page, built);
      await click(page, '#results [data-action="next-puzzle"]');
      await snap("다음 단계(버튼)");
      await screenIs(page, "play");
      await snap("2단계");
    }
  ),
  "lesson-hints": flow(
    async (page, snap) => {
      await lessonStage(page, "downstack", 3);
      await screenIs(page, "play");
      await click(page, "#downstack-hint");
      await snap("힌트 1");
      await key(page, "KeyH");
      await snap("힌트 2");
      await key(page, "KeyH");
      await snap("힌트 숨기기");
      await key(page, "KeyH");
      await drop(page);
      await snap("착지하면 힌트 사라짐");
      await retryLesson(page);
      await snap("다시 시작");
      await key(page, "KeyP");
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await snap("첫 화면");
      await click(page, "#continue-run");
      await screenIs(page, "play");
      await snap("힌트 판 이어서");
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await escape(page);
      await lessonStage(page, "finesse-lesson");
      await screenIs(page, "play");
      await key(page, "ArrowRight");
      await key(page, "ArrowRight");
      await key(page, "ArrowRight");
      await drop(page);
      await snap("피네스");
    },
    { settings: NO_COUNTDOWN }
  ),
  "lesson-battle-build": flow(
    async (page, snap) => {
      await lessonStage(page, "battle-training");
      await screenIs(page, "play");
      await snap("전투 입문(카운트다운 없음)");
      await key(page, "ArrowLeft", 3);
      await snap("전투 조작");
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await escape(page);
      await lessonStage(page, "build-training");
      await screenIs(page, "play");
      await click(page, "#downstack-hint");
      await snap("빌드 힌트");
    },
    { settings: { access: { countdown: "normal", announce: "on" } } }
  ),

  // ---- 터치 ----
  "touch-buttons": flow(
    async (page, snap) => {
      await startMode(page, "sprint40");
      await snap("터치 카운트다운");
      await screenIs(page, "play");
      await touchTap(page, "LEFT");
      await touchTap(page, "CW");
      await touchTap(page, "HARD");
      await touchTap(page, "HOLD");
      await snap("터치 조작");
      await touchTap(page, "PAUSE");
      await snap("터치 일시정지");
      await click(page, "#pause-help");
      await snap("카드 도움말");
      await escape(page);
      await snap("도움말 닫음");
      await click(page, "#pause-settings");
      await snap("카드 설정");
      await escape(page);
      await snap("설정 닫음");
      await click(page, '[data-action="resume"]');
      await touchTap(page, "RESTART");
      await snap("터치 다시 시작 확인");
      await click(page, '[data-confirm="cancel"]');
      await touchTap(page, "RESTART");
      await click(page, '[data-confirm="ok"]');
      await snap("확정");
    },
    { ...TOUCH }
  ),
  "touch-restart-instant": flow(
    async (page, snap) => {
      await playMode(page, "sprint40");
      await touchTap(page, "HARD");
      await touchTap(page, "RESTART");
      await snap("터치는 늘 묻는다");
    },
    { ...TOUCH, settings: { access: { countdown: "off", restart: "instant" } } }
  ),
  gestures: flow(
    async (page, snap) => {
      await playMode(page, "sprint40");
      await snap("제스처 판");
      await gesture(page, [0.8, 0.5]);
      await snap("오른쪽 두드리기");
      await gesture(page, [0.2, 0.5]);
      await gesture(page, [0.5, 0.5], [0.8, 0.5]);
      await snap("가로 밀기");
      await gesture(page, [0.5, 0.7], [0.5, 0.3]);
      await snap("위로 밀기(홀드)");
      await gesture(page, [0.5, 0.3], [0.5, 0.8]);
      await snap("아래로 튕기기");
      await click(page, "#pause-game");
      await snap("일시정지");
      await click(page, '[data-action="resume"]');
      await click(page, "#open-help");
      await snap("도움말");
    },
    { ...TOUCH, settings: { access: { countdown: "off" }, touchMode: "gestures" } }
  ),
  "gesture-lesson": flow(
    async (page, snap) => {
      await lessonStage(page, "gesture-training");
      await screenIs(page, "play");
      await snap("제스처 연습");
      await gesture(page, [0.8, 0.5]);
      await snap("두드리기");
      await touchTap(page, "PAUSE");
      await snap("터치 일시정지");
      await click(page, '#pause [data-action="menu"]');
      await click(page, '[data-confirm="ok"]');
      await wait(100);
      await snap("연습 목록");
    },
    { ...TOUCH, settings: { access: { countdown: "off" } } }
  ),

  // ---- 게임패드 ----
  gamepad: flow(async (page, snap) => {
    await padSet(page, []);
    await advance(page, 3);
    await snap("패드 연결");
    for (const n of [13, 13, 12]) await padPress(page, n);
    await snap("십자 이동");
    await page.focus('[data-mode="sprint40"]');
    await padSet(page, [0]);
    await advance(page, 2);
    await snap("A로 시작(버튼 누른 채)");
    await advance(page, 45);
    await snap("누른 채 플레이(무시)");
    await padSet(page, []);
    await advance(page, 2);
    await padPress(page, 12);
    await padPress(page, 1);
    await padPress(page, 4);
    await snap("패드 조작");
    await padPress(page, 9);
    await snap("Start 일시정지");
    await padPress(page, 13);
    await padPress(page, 13);
    await snap("카드 이동");
    await padPress(page, 9);
    await snap("Start 재개");
    await padPress(page, 8);
    await snap("Back 다시 시작 확인");
    await padPress(page, 13);
    await padPress(page, 0);
    await snap("카드에서 선택");
    await padPress(page, 9);
    await padPress(page, 8);
    await padPress(page, 8);
    await snap("Back 두 번");
    await screenIs(page, "play");
    for (let i = 0; i < 60 && (await page.evaluate(() => document.body.dataset.screen)) === "play"; i++)
      await padPress(page, 12);
    await snap("결과");
    for (const n of [0, 13, 13]) await padPress(page, n);
    await snap("결과 이동");
    await padPress(page, 9);
    await wait(100);
    await snap("Start: 첫 화면");
    await clickHome(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
    await padPress(page, 13);
    await padPress(page, 13);
    await snap("시간차 목록 이동");
    await page.focus(`[data-time-shift-stage="${TIME_SHIFT_STAGES[0].id}"]`);
    await padPress(page, 0);
    await snap("시간차 선택");
  }),

  // ---- 리플레이·장면 연습 ----
  "replay-scene": flow(
    async (page, snap) => {
      await openHomeTab(page, "#watch-last");
      await click(page, "#watch-last");
      await snap("리플레이");
      await advance(page, 60);
      await snap("1초");
      await key(page, "Space");
      await snap("Space 일시정지");
      await click(page, '[data-replay="ahead"]');
      await click(page, '[data-replay="step"]');
      await snap("앞으로");
      await key(page, "KeyR");
      await snap("R 처음부터");
      await click(page, '[data-replay="ahead"]');
      await click(page, '[data-replay="toggle"]').catch(() => {});
      await snap("멈춤");
      await click(page, '[data-replay="practice"]');
      await snap("장면 연습");
      await screenIs(page, "play");
      await drop(page, 3);
      await snap("연습 수");
      await key(page, "KeyP");
      await snap("연습 일시정지");
      await key(page, "KeyP");
      await key(page, "KeyR");
      await snap("R: 장면 재시도");
      await click(page, '[data-action="scene-retry"]');
      await snap("버튼 재시도");
      await key(page, "Escape");
      await snap("Esc: 리플레이로");
      await click(page, '[data-replay="practice"]');
      await screenIs(page, "play");
      for (let i = 0; i < 60 && (await page.evaluate(() => document.body.dataset.screen)) === "play"; i++)
        await drop(page);
      await snap("장면 끝");
      await click(page, '[data-action="scene-exit"] >> visible=true');
      await snap("리플레이로");
      await click(page, '[data-replay="practice"]');
      await screenIs(page, "play");
      await drop(page);
      await emit(page, "window", "blur");
      await snap("장면 blur");
      await click(page, '#pause [data-action="retry"]');
      await snap("카드 재시도");
      await drop(page);
      await click(page, "#go-home");
      await snap("로고: 장면 나가기");
      await click(page, '[data-replay="exit"]').catch(() => {});
      await snap("첫 화면");
    },
    { storage: { welcomeSeen: true, "replay:last": replayOf(sprint).replay }, settings: NO_COUNTDOWN }
  ),
  "scene-continue": flow(
    async (page, snap) => {
      await openHomeTab(page, "#watch-last");
      await click(page, "#watch-last");
      await click(page, '[data-replay="ahead"]');
      await click(page, '[data-replay="ahead"]');
      await click(page, '[data-replay="toggle"]');
      await click(page, '[data-replay="practice"]');
      await screenIs(page, "play");
      await drop(page, 2);
      await emit(page, "window", "pagehide");
      await snap("장면 저장");
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await snap("첫 화면");
      await click(page, "#continue-run");
      await snap("이어서");
      await screenIs(page, "play");
      await snap("장면 이어서 플레이");
      await drop(page);
      await click(page, "#pause-game");
      await click(page, '#pause [data-action="menu"]');
      await snap("리플레이로");
      await click(page, '[data-replay="exit"]');
      await snap("첫 화면");
    },
    { storage: { welcomeSeen: true, "replay:last": replayOf(sprint).replay }, settings: NO_COUNTDOWN }
  ),
  "results-replay": saved(
    () => sprintClear(),
    async (page, snap, built) => {
      await resume(page, built);
      await click(page, "#results-watch");
      await snap("다시 보기");
      await click(page, '[data-replay="exit"]');
      await snap("결과로");
      await click(page, "#results-more > summary");
      await click(page, "#results-split-rows button >> nth=-1");
      await snap("구간 다시 보기");
      await click(page, '[data-replay="exit"]');
      await click(page, "#results-practice-scene");
      await snap("추천 연습");
      await screenIs(page, "play");
      await drop(page, 2);
      await snap("추천 연습 수");
      await key(page, "Escape");
      await snap("리플레이로");
      await click(page, '[data-replay="exit"]');
      await snap("결과로");
      await click(page, '#results [data-action="stats"]');
      await snap("통계");
      await escape(page);
      await snap("통계 닫음");
    },
    {
      storage: withSplitsBest([20, 40, 60, 90])({
        frames: 3000,
        lines: 40,
        pieces: 100,
        splits: [700, 1400, 2100, 3000],
      }),
    }
  ),

  // ---- 브라우저 뒤로가기 ----
  "back-guard": flow(async (page, snap) => {
    await playMode(page, "sprint40");
    await drop(page);
    await back(page);
    await snap("뒤로: 일시정지");
    await back(page);
    await snap("뒤로: 확인");
    await back(page);
    await snap("뒤로: 취소");
    await back(page);
    await click(page, '[data-confirm="ok"]');
    await snap("첫 화면");
    await playMode(page, "sprint40");
    await spamToEnd(page);
    await back(page);
    await snap("결과에서 뒤로");
  }),

  // ---- 규칙 시험·링크·불러오기 ----
  "rules-trial": flow(
    async (page, snap) => {
      await openHomeTab(page, "#edit-rules");
      await click(page, '#rule-tabs [data-rules="custom"]');
      await click(page, "#edit-rules");
      await click(page, "#rule-trial");
      await snap("시험 플레이");
      await screenIs(page, "play");
      await drop(page, 3);
      await key(page, "KeyP");
      await snap("일시정지");
      await click(page, '#pause [data-action="menu"]');
      await wait(100);
      await snap("규칙 편집으로");
      await click(page, "#rule-trial");
      await screenIs(page, "play");
      await spamToEnd(page).catch(() => {});
      await snap("끝");
      await wait(100);
      await escape(page);
      await snap("닫음");
    },
    { settings: NO_COUNTDOWN }
  ),
  "file-import": flow(
    async (page, snap) => {
      const replay = replayOf(sprint, { name: "파일 친구" }).replay;
      await click(page, "#open-settings");
      await click(page, '#settings .dialog-tabs [data-value="data"]');
      const download = page.waitForEvent("download");
      await click(page, "#export-backup");
      const backup = fs.readFileSync(await (await download).path(), "utf8");
      await page.setInputFiles("#replay-file", {
        name: "r.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(replay)),
      });
      await wait(200);
      await snap("리플레이 파일");
      await click(page, '[data-replay="exit"]');
      await playMode(page, "ultra");
      await drop(page, 2);
      await click(page, "#go-home");
      await click(page, '[data-confirm="ok"]');
      await click(page, "#open-settings");
      await click(page, '#settings .dialog-tabs [data-value="data"]');
      await page.setInputFiles("#backup-file", {
        name: "b.json",
        mimeType: "application/json",
        buffer: Buffer.from(backup),
      });
      await wait(200);
      await snap("백업 확인");
      await click(page, "#ask-ok");
      await wait(200);
      await snap("불러온 뒤");
    },
    { settings: NO_COUNTDOWN }
  ),
  "logo-secret": flow(async (page, snap) => {
    for (let i = 0; i < 7; i++) await page.click("#go-home");
    await advance(page, 3);
    await snap("숨은 테마");
  }),
};

/** 오늘의 도전 코드(친구 기록과 달리기) */
const dailyCode = async () => {
  const mode = dailyMode(TODAY);
  return encodeReplayCode(replayOf(mode, { name: "코드 친구" }).replay);
};

/** 첫 수 탐색이 끝날 때까지 */
const waitHint = async page => {
  await page.waitForFunction(() => !document.getElementById("downstack-status").textContent.includes("찾는 중"), null, {
    polling: 50,
    timeout: 30000,
  });
};

// ---- 실행 ----

const runFlow = async (browser, html, spec) => {
  const { run, settings = DEFAULTS.settings, hashFn, make, viewport, hasTouch = false, isMobile = false } = spec;
  const built = make?.();
  const storage = { ...(spec.storage ?? DEFAULTS.storage), ...(built?.storage ?? {}) };
  const context = await browser.newContext({
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: viewport ?? { width: 1280, height: 900 },
    hasTouch,
    isMobile,
    acceptDownloads: true,
  });
  const seeded = { [`${PREFIX}settings`]: settings };
  for (const [k, value] of Object.entries(storage)) seeded[`${PREFIX}${k}`] = value;
  await context.addInitScript(prepare, { now: NOW, seed: 12345, storage: seeded, failKeys: [] });
  await context.addInitScript(extraStubs);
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
    await page.goto(ORIGIN + (hashFn ? await hashFn() : ""));
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await run(page, snap, built?.built);
    return { snaps, ...(errors.length ? { errors } : {}) };
  } catch (e) {
    e.message = `${e.message.split("\n").slice(0, 8).join(" / ")} (마지막 기록: ${snaps.at(-1)?.label ?? "없음"})`;
    throw e;
  } finally {
    await context.close();
  }
};

/** 처음 다른 곳만 보인다 */
const diff = (a, b) => {
  const left = JSON.parse(fs.readFileSync(a, "utf8"));
  const right = JSON.parse(fs.readFileSync(b, "utf8"));
  const find = (x, y, where) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return null;
    if (x && y && typeof x === "object" && typeof y === "object") {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
        const found = find(x[k], y[k], `${where}.${x[k]?.label ? `${k}(${x[k].label})` : k}`);
        if (found) return found;
      }
    }
    return `${where}\n  전: ${JSON.stringify(x)?.slice(0, 400)}\n  후: ${JSON.stringify(y)?.slice(0, 400)}`;
  };
  const found = find(left, right, "flows");
  console.log(found ?? "같다");
  if (found) process.exitCode = 1;
};

const main = async () => {
  const args = Object.fromEntries(
    process.argv.slice(2).map(a => {
      const [k, ...v] = a.replace(/^--/, "").split("=");
      return [k, v.length ? v.join("=") : true];
    })
  );
  if (args.diff) return diff(...String(args.diff).split(","));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tetrisharp-flow-"));
  const { outFile } = await build({ outFile: path.join(dir, "index.html") });
  const html = fs.readFileSync(outFile, "utf8");
  const browser = await chromium.launch(launchOptions(chromium));
  const out = {};
  const failed = [];
  try {
    for (const [name, spec] of Object.entries(FLOWS)) {
      if (
        args.only &&
        !String(args.only)
          .split(",")
          .some(part => name.includes(part))
      )
        continue;
      try {
        out[name] = await runFlow(browser, html, spec);
        console.log(
          `ok   ${name} (${out[name].snaps.length})${out[name].errors ? ` 오류 ${out[name].errors[0]}` : ""}`
        );
      } catch (e) {
        failed.push(name);
        console.log(`FAIL ${name}: ${e.message}`);
      }
    }
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (args.out) fs.writeFileSync(String(args.out), `${JSON.stringify(out, null, 1)}\n`);
  const count = Object.values(out).reduce((n, f) => n + f.snaps.length, 0);
  console.log(`${Object.keys(out).length}개 흐름 ${count}개 기록, ${failed.length}개 실패`);
  if (failed.length) process.exitCode = 1;
};

await main();
