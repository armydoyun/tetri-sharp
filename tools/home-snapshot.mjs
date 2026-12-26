// 홈·정보 칸 특성 기록: 빌드한 앱의 첫 화면과 게임 중 정보 칸을 여러 상태로 몰고 가 문서 DOM·포커스·저장소를 JSON으로 남긴다.
// 그리기 코드를 옮길 때 전후가 같은지 비교한다(난수·시계·프레임을 고정해 몇 번을 돌려도 같은 파일이 나온다).
//
//   node tools/home-snapshot.mjs --out=before.json           빌드해서 모든 경우를 기록
//   node tools/home-snapshot.mjs --only=hud --out=a.json     이름에 hud가 든 경우만
/* global window, document -- page.evaluate 안은 브라우저에서 실행된다 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { createGame } from "../js/core/engine.js";
import { createBot } from "../js/ai/bot.js";
import { createRecorder } from "../js/replay/replay.js";
import { encodeReplayCode, replayLink } from "../js/replay/share.js";
import { ROTATIONS } from "../js/rules/rotation/index.js";
import { MODERN } from "../js/rules/presets.js";
import { rulesLink } from "../js/rules/share.js";
import { findMode } from "../js/modes/index.js";
import { dailyMode } from "../js/modes/daily.js";
import { TIME_SHIFT_STAGES } from "../js/modes/time-shift.js";
import { sanitizeSettings, toEngineHandling } from "../js/storage/settings.js";
import { advance, click, openMore, playHud, press, runCase, tap } from "./home-snapshot-page.mjs";

/** 봇이 끝까지 둔 판의 리플레이(기록·마지막 판·달리기 상대) */
const botReplay = mode => {
  const handling = toEngineHandling(sanitizeSettings({}).handling);
  const game = createGame({ rules: MODERN, handling, seed: 7, mode });
  const bot = createBot({ game, rotation: ROTATIONS.srs, level: { pps: 3, mistake: 0, hold: true }, seed: 7 });
  const rec = createRecorder({ seed: 7, mode, rules: MODERN, handling: game.handling });
  while (!game.state.over) {
    const input = bot.input();
    rec.input(input.held, input.pressed);
    game.step(input);
  }
  return { ...JSON.parse(JSON.stringify(rec.finish(game.state))), date: "2026-12-01T00:00:00.000Z" };
};

const sprint = findMode("sprint40");
const replay = botReplay(sprint);
const daily = dailyMode("2026-12-25");
const result = { frames: replay.result.frames, lines: 40, pieces: replay.result.pieces, score: replay.result.score };
const record = { ...result, level: 5, date: "2026-12-01T00:00:00.000Z" };
const filled = {
  records: {
    "sprint40|modern": [record],
    "endless|modern": [{ ...record, lines: 120, score: 90000 }],
    "ultra|modern": [{ ...record, score: 12000 }],
    [`${daily.id}|modern`]: [record],
  },
  "versus:stats": { normal: { win: 2, loss: 1 } },
  "puzzle:cleared": [1, 2, 3],
  "expedition:progress": { "expedition-1": "clear" },
  "time-shift:progress": [TIME_SHIFT_STAGES[0].id],
  achievements: { "first-game": "2026-12-01T00:00:00.000Z" },
  lastMode: "ultra",
};
const slots = {
  lastRules: "custom",
  customRuleSlots: {
    active: 0,
    slots: [
      { name: "하나", body: { ...MODERN, previewCount: 3, allow180: false, gravityMode: "fixed", gravity: 0.5 } },
      { name: "둘", body: MODERN },
    ],
  },
};

/** 메뉴에서 대화상자를 열고 닫아 돌아온 줄의 포커스를 본다 */
const dialogs = async (page, snap) => {
  for (const [name, open] of [
    ["오늘의 도전", () => openMore(page, "daily")],
    ["CPU 대전", () => click(page, '[data-mode="versus"]')],
    ["원정", () => openMore(page, "expedition")],
    ["연습", () => click(page, "#open-practice")],
    ["퍼즐", () => click(page, "#open-puzzles")],
    ["업적", () => click(page, "#open-achievements")],
    ["기록", () => click(page, "#open-records")],
    ["시간차", () => click(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`)],
  ]) {
    await open();
    await press(page, "Escape");
    await snap(`${name} 닫음`);
  }
};

const CASES = {
  "home-first": {},
  "home-filled": { storage: filled, run: dialogs },
  "home-continue": {
    run: async (page, snap) => {
      await click(page, '[data-mode="sprint40"]');
      await tap(page, "Space");
      await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await advance(page);
      await snap("이어서 하기");
    },
  },
  "home-custom-rules": {
    storage: { ...filled, ...slots },
    run: async (page, snap) => {
      await click(page, "#rule-slot");
      await press(page, "ArrowDown");
      await press(page, "Enter");
      await snap("다른 규칙 칸");
      for (const rules of ["retro", "arcade", "custom", "modern"]) {
        await click(page, `#rule-tabs [data-rules="${rules}"]`);
        await snap(rules);
      }
    },
  },
  "home-english": { storage: { ...filled, ...slots }, locale: "en-US", run: dialogs },
  "home-more-open": { storage: filled, run: async page => click(page, "#more-modes-toggle") },
  "home-link-error": {
    hash: "#puzzle=bad",
    run: async (page, snap) => {
      for (let i = 0; i < 7; i++) await click(page, "#go-home");
      await snap("다른 알림으로 바뀜");
    },
  },
  "home-link-rules": { hash: rulesLink({ ...MODERN, previewCount: 2 }, ""), run: page => click(page, "#ask-ok") },
  "home-phone": { storage: filled, viewport: { width: 390, height: 844 }, run: dialogs },
  "hud-sprint": { storage: filled, run: playHud(page => click(page, '[data-mode="sprint40"]')) },
  "hud-sprint-countdown": {
    storage: { settings: { access: { countdown: "short" } } },
    run: playHud(page => click(page, '[data-mode="sprint40"]')),
  },
  "hud-ultra": { run: playHud(page => openMore(page, "ultra")) },
  "hud-survival": { run: playHud(page => openMore(page, "survival")) },
  "hud-versus": {
    run: playHud(async page => {
      await click(page, '[data-mode="versus"]');
      await click(page, "[data-level] >> nth=0");
    }),
  },
  "hud-puzzle": {
    run: playHud(async page => {
      await click(page, "#open-puzzles");
      await click(page, '[data-puzzle="1"]');
    }),
  },
  "hud-time-shift": {
    viewport: { width: 390, height: 844 },
    run: playHud(async page => {
      await click(page, `[data-mode="${TIME_SHIFT_STAGES[0].id}"]`);
      await click(page, `[data-time-shift-stage="${TIME_SHIFT_STAGES[0].id}"]`);
    }),
  },
  "hud-lesson": {
    viewport: { width: 390, height: 844 },
    run: playHud(async page => {
      await click(page, "#open-practice");
      await click(page, '[data-drill="intro"]');
      await click(page, "[data-practice-stage] >> nth=0");
    }),
  },
  "hud-race": {
    hashFn: async () => replayLink(await encodeReplayCode(replay, "친구"), "", "replay"),
    run: playHud(async page => {
      await click(page, '[data-replay="race"]');
    }),
  },
};

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, "").split("=")));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tetrisharp-home-"));
const { outFile } = await build({ outFile: path.join(dir, "index.html") });
const html = fs.readFileSync(outFile, "utf8");
const browser = await chromium.launch(launchOptions(chromium));
const out = {};
let failed = 0;
try {
  for (const [name, c] of Object.entries(CASES)) {
    if (args.only && !name.includes(args.only)) continue;
    try {
      out[name] = await runCase(browser, html, c);
      console.log(`ok   ${name} (${out[name].snaps.length})${out[name].errors ? " 오류 있음" : ""}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${name}: ${String(e.message).split("\n")[0]}`);
    }
  }
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
if (args.out) fs.writeFileSync(args.out, `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length}개 기록, ${failed}개 실패`);
if (failed) process.exitCode = 1;
