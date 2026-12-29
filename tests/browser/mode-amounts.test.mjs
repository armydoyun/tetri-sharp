// 분량을 고르는 모드(스프린트 20·40·100줄, 파내기 5·10·18·100줄): 첫 화면의 선택, 시작 → 완료 → 기록 → 리플레이,
// 이어서 하기·다시 시작, 터치 화면의 선택.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browser, choose, openPage, startMode, text, url } from "../helpers/app-harness.mjs";
import { createGame } from "../../js/core/engine.js";
import { createBot } from "../../js/ai/bot.js";
import { MODERN } from "../../js/rules/presets.js";
import { ROTATIONS } from "../../js/rules/rotation/index.js";
import { AMOUNT_FAMILIES } from "../../js/modes/index.js";

/** Math.random을 고정하면 앱이 고르는 시드 */
const SEED = 2 ** 31;
const CODES = { 1: "ArrowLeft", 2: "ArrowRight", 8: "Space", 16: "ArrowUp", 32: "KeyZ", 128: "KeyC" };

const setup = () => {
  Math.random = () => 0.5;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
};

/** 같은 시드로 봇이 끝까지 누르는 키들(누른 순서만: 한 프레임에 하나씩 보낸다) */
const solution = mode => {
  const game = createGame({ rules: MODERN, seed: SEED, mode });
  const bot = createBot({
    game,
    rotation: ROTATIONS.srs,
    level: { pps: 60, mistake: 0, hold: true, lookahead: true },
  });
  const keys = [];
  while (!game.state.over && game.state.frame < 100000) {
    const input = bot.input();
    // 빈 프레임은 빼고 누른 것만 다시 돌린다: 중력 영향이 없는지 아래 검사(판이 clear로 끝남)가 확인한다
    if (input.pressed) keys.push(CODES[input.pressed]);
    game.step(input);
  }
  assert.equal(game.state.over, "clear", mode.id);
  return keys;
};

const press = (page, keys) =>
  page.evaluate(keys => {
    for (const code of keys) {
      window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
      window.advanceFrame();
    }
    window.advanceFrame();
  }, keys);

/** 첫 화면에서 분량을 고른다(파내기는 "다른 모드"를 펼쳐야 보인다) */
const pickAmount = async (page, mode) => {
  const id = `amount-${mode.family}`;
  if (await page.locator(`#more-modes:not([open]) #${id}`).count()) await page.click("#more-modes-toggle");
  await choose(page, id, mode.id);
};

const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(`tetrisharp:${k}`)), key);

for (const mode of [...AMOUNT_FAMILIES.sprint, ...AMOUNT_FAMILIES.dig]) {
  test(`${mode.name}: 고르고 시작 → 완료 → 기록 → 리플레이`, async () => {
    const { context, page, errors } = await openPage(setup, undefined, { frameClock: true });
    try {
      await pickAmount(page, mode);
      const row = page.locator(`button[data-family="${mode.family}"]`);
      assert.equal(await row.getAttribute("data-mode"), mode.id);
      assert.equal(await row.locator("strong").textContent(), mode.name);
      assert.equal(await row.locator("small").textContent(), mode.description);

      await startMode(page, mode.id);
      assert.equal(await text(page, "session-title"), mode.name);
      await page.evaluate(() => window.advanceFrame());
      assert.equal(await text(page, "hud-lines"), String(mode.goal));
      await press(page, solution(mode));
      await page.locator("#results").waitFor();
      assert.equal(await text(page, "results-mode"), `${mode.name} · 모던`);

      const records = await stored(page, "records");
      assert.deepEqual(Object.keys(records), [`${mode.id}|modern`]);
      assert.ok(records[`${mode.id}|modern`][0].lines > 0);
      assert.deepEqual(Object.keys(await stored(page, "replay:best")), [`${mode.id}|modern`]);
      const history = await stored(page, "sprint:history");
      if (mode.family === "sprint") assert.deepEqual(Object.keys(history), [`${mode.id}|modern`]);
      else assert.equal(history, null);

      await page.click("#results-watch");
      await page.waitForFunction(() => document.body.dataset.screen === "replay");
      await page.evaluate(
        frames => {
          for (let i = 0; i < frames; i++) window.advanceFrame();
        },
        records[`${mode.id}|modern`][0].frames + 30
      );
      assert.equal(await text(page, "hud-lines"), "0", "리플레이가 끝까지 재현된다");
      await page.click('[data-replay="exit"]');

      // 첫 화면: 고른 분량이 남고 그 줄에 최고 기록이 보인다(새로 열어도)
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      assert.equal(await row.getAttribute("data-mode"), mode.id);
      assert.match(await row.locator(".mode-best").textContent(), /최고 기록/);
      assert.equal((await row.locator(".mode-best").textContent()).includes("랭크"), !/^dig\d/.test(mode.id));

      // 기록 화면의 모드 목록에서 이 분량의 표가 열린다
      await page.click('#home-tabs [data-value="records"]');
      await page.click("#open-records");
      await choose(page, "records-mode", mode.id);
      assert.equal(await page.locator(".records-table tbody tr:not(.is-empty)").count(), 1);
      assert.equal(await page.locator("#records-race").count(), 1, "최고 기록과 달리기");
      assert.equal(await page.locator("#sprint-history").count(), mode.family === "sprint" ? 1 : 0);
      await page.click("#records-race");
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      assert.equal(await text(page, "session-title"), mode.name);
      assert.equal(await page.locator("#race-panel").isVisible(), true);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("새 분량: 다시 시작과 이어서 하기가 같은 분량의 판을 잇는다", async () => {
  const { context, page, errors } = await openPage(setup, undefined, { frameClock: true });
  try {
    const mode = AMOUNT_FAMILIES.dig.at(-1);
    await pickAmount(page, mode);
    await startMode(page, mode.id);
    const keys = solution(mode);
    // 줄을 몇 개 파내 아래에서 새 줄이 올라온 뒤에 멈춘다
    await press(page, keys.slice(0, 120));
    const left = await text(page, "hud-lines");
    assert.ok(Number(left) < 100, `남은 쓰레기 ${left}`);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    assert.match(await text(page, "continue-run-info"), new RegExp(`^${mode.name} · `));
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen !== "menu" && !document.hidden);
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "session-title"), mode.name);
    assert.equal(await text(page, "hud-lines"), left);

    if ((await page.evaluate(() => document.body.dataset.screen)) === "paused") await page.keyboard.press("Escape");
    await page.evaluate(() => window.advanceFrame());
    await page.keyboard.press("KeyR");
    await page.click('#confirm [data-confirm="ok"]');
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "session-title"), mode.name);
    assert.equal(await text(page, "hud-lines"), "100");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("터치: 분량 선택은 밀면 스크롤만 되고, 두드려 고르면 시작하지 않고 자리·포커스가 그대로다", async () => {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const cdp = await context.newCDPSession(page);
    const state = () =>
      page.evaluate(() => ({
        screen: document.body.dataset.screen,
        lists: document.querySelectorAll(".select-list").length,
        sprint: document.querySelector('button[data-family="sprint"]').dataset.mode,
      }));

    const box = await page.locator("#amount-sprint").boundingBox();
    const x = box.x + box.width / 2;
    const y = Math.min(box.y + box.height / 2, 630);
    await page.evaluate(() => {
      const ended = () => (document.body.dataset.swipeEnded = "true");
      document.addEventListener("touchstart", () => document.addEventListener("scrollend", ended, { once: true }), {
        once: true,
      });
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 12 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(() => document.body.dataset.swipeEnded && window.scrollY > 0, null, { timeout: 3000 });
    assert.deepEqual(await state(), { screen: "menu", lists: 0, sprint: "sprint40" });

    await page.locator("#amount-sprint").scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => window.scrollY);
    const size = async () => {
      const b = await page.locator('[data-family="sprint"].mode-choice').boundingBox();
      return [b.width, b.height];
    };
    const before = await size();
    await page.tap("#amount-sprint");
    await page.tap('#amount-sprint-list [data-value="sprint100"]');
    assert.deepEqual(await state(), { screen: "menu", lists: 0, sprint: "sprint100" });
    assert.equal(await page.evaluate(() => window.scrollY), scroll, "스크롤 위치");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "amount-sprint", "포커스");
    assert.deepEqual(await size(), before, "줄 크기");

    // 줄을 두드리면 고른 분량으로 바로 시작한다
    await page.tap('[data-mode="sprint100"]');
    await page.waitForFunction(() => document.body.dataset.screen !== "menu");
    assert.equal(await page.locator("#session-title").textContent(), "100줄 스프린트");
  } finally {
    await context.close();
  }
});
