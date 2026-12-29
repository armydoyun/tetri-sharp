// 몰아 지우기: 게이지를 채워 발동 → 줄이 모였다가 한꺼번에 지워지는지, 발동 중 이어서 하기와 다시 보기가 같은 판인지,
// 터치 버튼·두 손가락 제스처로 발동되는지(다른 모드의 버튼 배치는 그대로), 네 화면 크기에서 넘치지 않는지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, clickHome, openPage, rects, runKeys, startMode, text } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { BTN } from "../../js/core/engine.js";
import { BURST } from "../../js/modes/index.js";
import { BURST_FRAMES } from "../../js/modes/burst.js";
import { planBurst } from "../helpers/burst-play.mjs";
import { play } from "../helpers/challenge-play.mjs";

/** Math.random을 고정하면 앱이 고르는 시드가 helpers의 SEED가 된다 */
const setup = touchMode => {
  Math.random = () => 0.5;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem(
    "tetrisharp:settings",
    JSON.stringify({ access: { countdown: "off" }, ...(touchMode && { touchMode }) })
  );
};

const CODES = {
  [BTN.LEFT]: "ArrowLeft",
  [BTN.RIGHT]: "ArrowRight",
  [BTN.HARD]: "Space",
  [BTN.CW]: "ArrowUp",
  [BTN.CCW]: "KeyZ",
  [BTN.R180]: "KeyA",
  [BTN.BURST]: "KeyV",
};
const keys = moves => moves.map(([button, frames]) => [CODES[button], frames]);

const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);
const screen = page => page.evaluate(() => document.body.dataset.screen);
const meter = page =>
  page.evaluate(() => ({
    state: document.getElementById("burst-meter").dataset.state,
    label: document.getElementById("burst-label").textContent,
    value: document.getElementById("burst-value").textContent,
    shown: getComputedStyle(document.getElementById("burst-meter")).display !== "none",
  }));

const open = async (controls, options) => {
  const opened = await openPage(setup, controls, { frameClock: true, ...options });
  await opened.page.click("#more-modes-toggle");
  await startMode(opened.page, "burst");
  await frames(opened.page, 1);
  return opened;
};

const resume = async page => {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await page.click("#continue-run");
  await page.waitForFunction(() => document.body.dataset.screen !== "menu" && !document.hidden);
  await frames(page, 2);
  if ((await screen(page)) === "paused") await page.keyboard.press("Escape");
};

const { game, charge, stack } = planBurst();

test("게이지를 채워 발동하면 줄이 모였다가 한꺼번에 지워진다 · 발동 중 이어서 하기 · 다시 보기", async () => {
  const { context, page, errors } = await open();
  try {
    assert.equal(await text(page, "session-title"), BURST.name);
    assert.equal(await text(page, "mode-objective-text"), BURST.objective);
    assert.deepEqual(await meter(page), { state: "charging", label: "게이지", value: "0/8", shown: true });
    const before = await rects(page, ["#board", "#burst-meter"]);

    // 덜 찼을 때는 발동 키가 아무것도 하지 않는다
    await runKeys(page, keys([[BTN.BURST, 1]]));
    assert.equal((await meter(page)).state, "charging");
    await runKeys(page, keys(charge));
    assert.deepEqual(await meter(page), { state: "ready", label: "게이지", value: "발동 가능", shown: true });
    assert.deepEqual(await rects(page, ["#board", "#burst-meter"]), before, "가득 차도 배치 그대로");

    await runKeys(page, keys([[BTN.BURST, 1]]));
    assert.equal((await meter(page)).state, "active");
    assert.equal((await meter(page)).value, "10.0초 남음");
    await runKeys(page, keys(stack));

    const expected = play(planBurst().game, [[BTN.BURST, 1], ...stack]);
    const { rows, left } = expected.state.burst;
    assert.ok(rows >= 2 && left > 0, `${rows}줄, ${left}틱`);
    const active = await meter(page);
    assert.equal(active.label, `모은 줄 ${rows}`);
    assert.deepEqual(await rects(page, ["#board", "#burst-meter"]), before, "발동 중에도 배치 그대로");
    const lines = await text(page, "hud-lines");
    assert.equal(lines, `${expected.state.stats.lines}/150`, "모은 줄은 아직 세지 않는다");

    await resume(page);
    await frames(page, 1);
    const resumed = await meter(page);
    assert.equal(resumed.state, "active");
    assert.equal(resumed.label, `모은 줄 ${rows}`);
    assert.equal(await text(page, "hud-lines"), lines);

    await frames(page, BURST_FRAMES);
    assert.deepEqual(await meter(page), { state: "charging", label: "게이지", value: "0/8", shown: true });
    assert.equal(await text(page, "hud-lines"), `${expected.state.stats.lines + rows}/150`);
    assert.equal(game.state.burst.gauge, 8);

    // 끝까지 두고 다시 보기: 같은 줄·점수
    for (let i = 0; i < 80 && (await screen(page)) !== "results"; i++) await runKeys(page, [["Space", 1]]);
    await page.locator("#results").waitFor();
    const hud = () =>
      page.evaluate(() => ["hud-lines", "hud-score", "hud-pieces"].map(id => document.getElementById(id).textContent));
    const final = await hud();
    await frames(page, 120);
    await page.click("#results-watch");
    await page.waitForFunction(() => document.body.dataset.screen === "replay");
    for (let i = 0; i < 100 && JSON.stringify(await hud()) !== JSON.stringify(final); i++) await frames(page, 100);
    assert.deepEqual(await hud(), final, "다시 보기도 같은 결과");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const TOUCH = ["LEFT", "RIGHT", "SOFT", "HARD", "CW", "CCW", "R180", "HOLD", "PAUSE", "RESTART"].map(
  action => `.touchpad [data-touch="${action}"]`
);

/** 터치로 게이지를 채우는 대신 키로 채운다(버튼 배치와 발동만 본다) */
for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`터치 버튼 ${viewport.width}×${viewport.height}: 이 모드에서만 보이고, 가득 차면 눌러 발동한다`, async () => {
    const { context, page, errors } = await open("buttons", { ...PHONE, viewport });
    const button = page.locator('.touchpad [data-touch="BURST"]');
    try {
      assert.ok(await button.isVisible());
      assert.ok(await button.isDisabled(), "덜 차면 누를 수 없다");
      const box = await button.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
      assert.deepEqual(await page.evaluate(auditInPage), []);
      await runKeys(page, keys(charge));
      assert.ok(await button.isEnabled());
      assert.deepEqual(await button.boundingBox(), box, "자리 그대로");
      await button.tap();
      await frames(page, 2);
      assert.equal((await meter(page)).state, "active");
      assert.ok(await button.isDisabled());
      assert.deepEqual(await button.boundingBox(), box);
      assert.deepEqual(await page.evaluate(auditInPage), []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`터치 버튼 ${viewport.width}×${viewport.height}: 다른 모드의 배치는 몰아 지우기를 거친 뒤에도 같다`, async () => {
    const { context, page, errors } = await openPage(setup, "buttons", { frameClock: true, ...PHONE, viewport });
    const leave = async () => {
      await page.tap('.touchpad [data-touch="PAUSE"]');
      await frames(page, 2);
      await page.tap('#pause [data-action="menu"]');
      // 진행 중인 판이면 한 번 묻는다
      const ok = page.locator('[data-confirm="ok"]');
      if (await ok.isVisible()) await ok.tap();
      await page.waitForFunction(() => document.body.dataset.screen === "menu");
    };
    try {
      await startMode(page, "marathon");
      await frames(page, 1);
      const marathon = await rects(page, TOUCH);
      assert.ok(await page.locator('.touchpad [data-touch="BURST"]').isHidden());
      assert.equal((await meter(page)).shown, false);
      await leave();
      await page.click("#more-modes-toggle");
      await startMode(page, "burst");
      await frames(page, 1);
      await leave();
      await startMode(page, "marathon");
      await frames(page, 1);
      assert.deepEqual(await rects(page, TOUCH), marathon);
      assert.ok(await page.locator('.touchpad [data-touch="BURST"]').isHidden());
      assert.equal((await meter(page)).shown, false);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("제스처 조작: 두 손가락을 위로 쓸면 발동한다", async () => {
  const { context, page, errors } = await open("gestures", PHONE);
  try {
    await runKeys(page, keys(charge));
    assert.equal((await meter(page)).state, "ready");
    const box = await page.locator("#board").boundingBox();
    const cdp = await context.newCDPSession(page);
    const fingers = dy =>
      [0.3, 0.7].map((at, id) => ({ id, x: box.x + box.width * at, y: box.y + box.height * 0.7 - dy }));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(0) });
    for (const dy of [40, 80, 120])
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(dy) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await frames(page, 2);
    assert.equal((await meter(page)).state, "active");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("네 화면 크기 · 한국어와 영어 · 두 글꼴: 목록·플레이(대기·발동 가능·발동 중)·결과·기록·도움말·키 설정이 넘치지 않는다", async () => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ])
    for (const locale of ["ko-KR", "en-US"])
      for (const font of [null, "DejaVu Sans"]) {
        const touch = width < 1000;
        const { context, page, errors } = await openPage(setup, undefined, {
          frameClock: true,
          locale,
          viewport: { width, height },
          hasTouch: touch,
          isMobile: touch,
        });
        try {
          if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
          const check = async place =>
            assert.deepEqual(await page.evaluate(auditInPage), [], `${width}×${height} ${locale} ${font} ${place}`);
          await page.click("#more-modes-toggle");
          await page.locator('[data-mode="burst"]').scrollIntoViewIfNeeded();
          await check("다른 모드");
          await startMode(page, "burst");
          await frames(page, 1);
          await check("플레이");
          await runKeys(page, keys(charge));
          await check("발동 가능");
          await runKeys(page, keys([[BTN.BURST, 1], ...stack]));
          await check("발동 중");
          await frames(page, BURST_FRAMES);
          await check("몰아 지운 뒤");
          for (let i = 0; i < 80 && (await screen(page)) !== "results"; i++) await runKeys(page, [["Space", 1]]);
          await page.locator("#results").waitFor();
          await check("결과");
          await page.click('#results [data-action="menu"]');
          await clickHome(page, "#open-records");
          await choose(page, "records-mode", "burst");
          await check("기록");
          await page.keyboard.press("Escape");
          await clickHome(page, "#open-help");
          await check("도움말");
          await page.keyboard.press("Escape");
          await clickHome(page, "#open-settings");
          await page.click('.dialog-tabs [data-value="keys"]');
          await check("키 설정");
          await page.click('.dialog-tabs [data-value="pad"]');
          await check("게임패드 설정");
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      }
});
