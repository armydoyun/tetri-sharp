// 시작 레벨(마라톤·무한): 첫 화면에서 고르기 → 시작 → 결과 → 다시 하기·다시 보기·기록, 이어서 하기.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, openPage, startMode, text } from "../helpers/app-harness.mjs";

const setup = () => {
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
};

const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(`tetrisharp:${k}`)), key);
const ready = page => page.waitForFunction(() => document.documentElement.dataset.ready === "1");
const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);

/** 마라톤은 "다른 모드"를 펼쳐야 보인다 */
const pickLevel = async (page, family, id) => {
  const amount = `amount-${family}`;
  if (await page.locator(`#more-modes:not([open]) #${amount}`).count()) await page.click("#more-modes-toggle");
  await choose(page, amount, id);
};

test("시작 레벨: 고르고 시작 → 결과 → 다시 하기·다시 보기·기록이 같은 레벨이다", async () => {
  const { context, page, errors } = await openPage(setup, undefined, { frameClock: true });
  try {
    assert.equal(await page.locator('button[data-family="endless"]').getAttribute("data-mode"), "endless");
    await pickLevel(page, "marathon", "marathon5");
    await page.reload();
    await ready(page);
    const row = page.locator('button[data-family="marathon"]');
    assert.equal(await row.getAttribute("data-mode"), "marathon5", "고른 값이 저장된다");
    assert.equal(await row.locator("strong").textContent(), "마라톤 · 레벨 5");

    await startMode(page, "marathon5");
    await frames(page, 1);
    assert.equal(await text(page, "hud-level"), "5");
    // 너무 짧은 판은 기록에 남지 않으므로 잠깐 둔 뒤 쌓아 올려 끝낸다
    await frames(page, 1300);
    for (let i = 0; i < 60 && !(await page.locator("#results").isVisible()); i++) {
      await page.keyboard.press("Space");
      await frames(page, 2);
    }
    await page.locator("#results").waitFor();
    assert.equal(await text(page, "results-mode"), "마라톤 · 레벨 5 · 모던");
    assert.deepEqual(Object.keys(await stored(page, "records")), ["marathon5|modern"]);
    assert.deepEqual(Object.keys(await stored(page, "records:trend")), ["marathon5|modern"]);

    await page.click("#results-watch");
    await page.waitForFunction(() => document.body.dataset.screen === "replay");
    assert.equal(await text(page, "replay-title"), "마라톤 · 레벨 5 · 모던");
    await frames(page, 1);
    assert.equal(await text(page, "hud-level"), "5");
    await page.click('[data-replay="exit"]');
    await page.locator("#results").waitFor();
    await page.click('#results [data-action="retry"]');
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await frames(page, 1);
    assert.equal(await text(page, "session-title"), "마라톤 · 레벨 5");
    assert.equal(await text(page, "hud-level"), "5");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("시작 레벨: 이어서 하기가 같은 레벨의 판을 잇는다", async () => {
  const { context, page, errors } = await openPage(setup, undefined, { frameClock: true });
  try {
    await pickLevel(page, "endless", "endless15");
    await startMode(page, "endless15");
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Space");
      await frames(page, 2);
    }
    await page.reload();
    await ready(page);
    assert.match(await text(page, "continue-run-info"), /^무한 · 레벨 15 · /);
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen !== "menu");
    await frames(page, 1);
    assert.equal(await text(page, "session-title"), "무한 · 레벨 15");
    assert.equal(await text(page, "hud-level"), "15");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
