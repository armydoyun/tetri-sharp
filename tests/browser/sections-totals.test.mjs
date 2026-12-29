// Master 구간 시간과 누적 통계: 이어서 한 판, 그만둔 판, 리플레이 재생, 기록 화면, 지우기
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTime } from "../../js/modes/format.js";
import { openPage, clickHome, startMode, text, visible } from "../helpers/app-harness.mjs";
import { masterRun } from "../helpers/master-run.mjs";

const stored = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(`tetrisharp:${key}`)), key);
const advance = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);
/** 끝날 때까지 하드 드롭을 거듭한다 */
const dropUntilOver = page =>
  page.evaluate(() => {
    const key = type => window.dispatchEvent(new KeyboardEvent(type, { code: "Space", cancelable: true }));
    for (let i = 0; i < 3000 && document.body.dataset.screen !== "results"; i++) {
      key("keydown");
      window.advanceFrame();
      key("keyup");
      window.advanceFrame();
    }
  });

test("Master: 이어서 한 판의 구간 시간을 판 중·결과에서 보이고, 끝날 때 한 번만 센다", async () => {
  const { entry, reached } = masterRun(130);
  const first = reached[0];
  const best = first + 120;
  const { context, page, errors } = await openPage(
    ({ entry, best }) => {
      if (localStorage.getItem("seeded")) return;
      localStorage.setItem("seeded", "1");
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
      localStorage.setItem("tetrisharp:run:suspended", JSON.stringify(entry));
      localStorage.setItem("tetrisharp:section:best", JSON.stringify({ "master|modern": [best] }));
    },
    { entry, best },
    { frameClock: true }
  );
  try {
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await advance(page, 1);
    const shown = await text(page, "hud-section");
    assert.ok(
      [entry.frame - first, entry.frame - first + 1].map(formatTime).includes(shown),
      `지금 구간의 시간: ${shown}`
    );
    assert.equal(await stored(page, "play:totals"), null, "끝나기 전에는 세지 않는다");

    await dropUntilOver(page);
    const totals = await stored(page, "play:totals");
    assert.equal(totals.games, 1);
    assert.ok(totals.pieces > 100);
    await page.click("#results-more summary");
    assert.match(await page.locator("#results-more summary").textContent(), /새 구간 기록 1개/);
    assert.equal(await text(page, "results-split-compare"), "최고 구간 대비");
    assert.deepEqual(await page.locator("#results-split-rows tr td").allTextContents(), [
      "0–100",
      formatTime(first),
      "-2.00초",
    ]);
    assert.equal(await page.locator("#results-split-rows button").textContent(), "0–100");
    assert.equal(await page.locator("#results-race-best").isVisible(), false);
    assert.equal((await stored(page, "section:best"))["master|modern"][0], first);

    // 리플레이 재생은 세지 않는다
    await page.click("#results-watch");
    assert.equal(await page.locator("body").getAttribute("data-screen"), "replay");
    assert.equal(await page.locator('[data-hud="section"]').isVisible(), false);
    await advance(page, 120);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    assert.equal(await visible(page, "continue-run"), false);
    assert.deepEqual(await stored(page, "play:totals"), totals);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("누적 통계: 그만둔 판은 빠지고, 기록 화면에서 보며, 기록 지우기로 함께 지워진다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    localStorage.setItem(
      "tetrisharp:play:totals",
      JSON.stringify({ games: 1234, frames: 60 * 3725, pieces: 45678, lines: 18000, quads: 900, tspins: 12 })
    );
  });
  try {
    await startMode(page, "sprint40");
    await page.keyboard.press("Space");
    await page.keyboard.press("KeyR");
    await page.click('[data-confirm="ok"]');
    await page.click("#go-home");
    await page.click('[data-confirm="ok"]');
    assert.equal((await stored(page, "play:totals")).games, 1234, "그만둔 판은 세지 않는다");

    await clickHome(page, "#open-records");
    await page.click("#play-totals summary");
    assert.deepEqual(await page.locator("#play-totals dd").allTextContents(), [
      "1,234",
      "1시간 2분",
      "45,678",
      "18,000",
      "900",
      "12",
      "0",
    ]);
    await page.click("#records-close");

    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="data"]');
    await page.click("#clear-records");
    await page.click("#clear-records");
    assert.equal(await stored(page, "play:totals"), null);
    assert.equal(await stored(page, "section:best"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
