// 콤보 레이스 · TSD 도전 · 퍼펙트 클리어 연속: "다른 모드"에서 시작 → 끝 → 결과 → 기록 → 리플레이, 이어서 하기·다시 시작, T-spin 없는 규칙.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, openPage, startMode, text } from "../helpers/app-harness.mjs";
import { BTN } from "../../js/core/engine.js";
import { COMBO, PC_STREAK, TSD } from "../../js/modes/index.js";
import { COMBO_MOVES, PC_MOVES, TSD_BREAK_MOVES, TSD_MOVES } from "../helpers/challenge-play.mjs";

const CODES = {
  [BTN.LEFT]: "ArrowLeft",
  [BTN.RIGHT]: "ArrowRight",
  [BTN.SOFT]: "ArrowDown",
  [BTN.HARD]: "Space",
  [BTN.CW]: "ArrowUp",
  [BTN.CCW]: "KeyZ",
  [BTN.R180]: "KeyA",
  [BTN.HOLD]: "KeyC",
};

/** Math.random을 고정하면 앱이 고르는 시드가 helpers의 SEED가 된다 */
const setup = rules => {
  Math.random = () => 0.5;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
  if (rules && !localStorage.getItem("tetrisharp:lastRules"))
    localStorage.setItem("tetrisharp:lastRules", JSON.stringify(rules));
};

const press = (page, moves) =>
  page.evaluate(
    moves => {
      const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
      for (const [code, frames] of moves) {
        key("keydown", code);
        for (let i = 0; i < frames; i++) window.advanceFrame();
        key("keyup", code);
        window.advanceFrame();
      }
    },
    moves.map(([button, frames]) => [CODES[button], frames])
  );

const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(`tetrisharp:${k}`)), key);
const screen = page => page.evaluate(() => document.body.dataset.screen);

/** 끝날 때까지 그대로 떨어뜨린다 */
const dropUntilOver = async page => {
  for (let i = 0; i < 40 && (await screen(page)) !== "results"; i++) await press(page, [[BTN.HARD, 1]]);
  await page.locator("#results").waitFor();
};

const open = async (mode, rules) => {
  const opened = await openPage(setup, rules, { frameClock: true });
  await opened.page.click("#more-modes-toggle");
  return opened;
};

for (const [mode, moves, record, other] of [
  [COMBO, COMBO_MOVES, "3콤보", "comboBreak"],
  [TSD, [...TSD_MOVES, ...TSD_BREAK_MOVES], "TSD 1번", "tsdBreak"],
  [PC_STREAK, PC_MOVES, "PC 1번", "pcBreak"],
]) {
  test(`${mode.name}: 시작 → 끝 → 기록 → 리플레이 → 기록 화면`, async () => {
    const { context, page, errors } = await open(mode);
    try {
      assert.equal(await page.locator(`#mode-list [data-mode="${mode.id}"]`).count(), 0, "기본 줄에는 없다");
      await startMode(page, mode.id);
      assert.equal(await text(page, "session-title"), mode.name);
      assert.equal(await text(page, "mode-objective-text"), mode.objective);
      await page.evaluate(() => window.advanceFrame());
      await press(page, moves);
      await dropUntilOver(page);
      assert.equal(await text(page, "results-mode"), `${mode.name} · 모던`);
      assert.equal(await text(page, "results-metric"), record);

      const records = await stored(page, "records");
      const key = `${mode.id}|modern`;
      assert.deepEqual(Object.keys(records), [key]);
      assert.equal(mode.formatRecord(records[key][0]), record);
      assert.equal((await stored(page, "replay:last")).result.over, other);
      assert.deepEqual(Object.keys(await stored(page, "replay:best")), [key]);
      assert.equal(await page.locator('#results [data-action="export"]').isDisabled(), false);

      await page.click("#results-watch");
      await page.waitForFunction(() => document.body.dataset.screen === "replay");
      await page.evaluate(frames => {
        for (let i = 0; i < frames; i++) window.advanceFrame();
      }, records[key][0].frames + 30);
      assert.equal(await text(page, "hud-pieces"), String(records[key][0].pieces), "리플레이가 끝까지 재현된다");
      assert.equal(await text(page, "hud-lines"), mode === COMBO ? "3" : "1");
      await page.click('[data-replay="exit"]');

      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      assert.match(await page.locator(`[data-mode="${mode.id}"] .mode-best`).textContent(), new RegExp(record));
      await page.click('#home-tabs [data-value="records"]');
      await page.click("#open-records");
      await choose(page, "records-mode", mode.id);
      assert.equal(await page.locator(".records-table tbody tr:not(.is-empty)").count(), 1);
      assert.equal(await page.locator("#records-watch").isDisabled(), false);
      assert.equal(await page.locator("#records-race").count(), 0);
      assert.equal(await page.locator("#records-rank").count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${mode.name}: 이어서 하기와 다시 시작`, async () => {
    const { context, page, errors } = await open(mode);
    try {
      await startMode(page, mode.id);
      await page.evaluate(() => window.advanceFrame());
      await press(page, mode === COMBO ? COMBO_MOVES : mode === TSD ? TSD_MOVES : PC_MOVES);
      const done = mode === COMBO ? "3" : "1";
      assert.equal(await text(page, "hud-lines"), done);
      const pieces = await text(page, "hud-pieces");
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await page.click("#continue-run");
      await page.waitForFunction(() => document.body.dataset.screen !== "menu" && !document.hidden);
      await page.evaluate(() => window.advanceFrame());
      assert.equal(await text(page, "session-title"), mode.name);
      assert.equal(await text(page, "hud-lines"), done);
      assert.equal(await text(page, "hud-pieces"), pieces);

      if ((await screen(page)) === "paused") await page.keyboard.press("Escape");
      await page.evaluate(() => window.advanceFrame());
      await page.keyboard.press("KeyR");
      await page.click('#confirm [data-confirm="ok"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      await page.evaluate(() => window.advanceFrame());
      assert.equal(await text(page, "session-title"), mode.name);
      assert.equal(await text(page, "hud-lines"), "0");
      assert.equal(await text(page, "hud-pieces"), "0");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("TSD 도전: T-spin이 없는 규칙을 골라 두면 모던으로 하고 줄에 그렇게 적는다", async () => {
  const { context, page, errors } = await open(TSD, "retro");
  try {
    const row = page.locator('[data-mode="tsd"] small');
    assert.equal(await row.textContent(), "T-spin이 없는 규칙이라 모던 규칙으로 해요");
    assert.equal(await page.locator('[data-mode="combo"] small').textContent(), COMBO.description);
    await startMode(page, "tsd");
    await page.evaluate(() => window.advanceFrame());
    await press(page, [...TSD_MOVES, ...TSD_BREAK_MOVES]);
    await dropUntilOver(page);
    assert.equal(await text(page, "results-mode"), "TSD 도전 · 모던");
    assert.deepEqual(Object.keys(await stored(page, "records")), ["tsd|modern"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
