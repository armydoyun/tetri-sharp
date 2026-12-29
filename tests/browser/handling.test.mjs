// 조작 안전 옵션(G14)의 설정·이어서 하기, 리플레이 느린 재생(G20)
import { test } from "node:test";
import assert from "node:assert/strict";
import { botReplay } from "../helpers/daily.mjs";
import { SPRINT_40 } from "../../js/modes/index.js";
import { dailySeed } from "../../js/modes/daily-calendar.js";
import { clickHome, openPage, startMode, text, visible } from "../helpers/app-harness.mjs";

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:settings")).handling);
const ready = page => page.waitForFunction(() => document.documentElement.dataset.ready === "1");

test("조작 안전 옵션: 처음 값은 지금 동작이고, 스위치로 바꾼 값이 남으며 프리셋·기본값 되돌리기를 따른다", async () => {
  const { context, page, errors } = await openPage();
  try {
    await page.click("#open-settings");
    const checked = () =>
      Promise.all(["safeLock", "dasCancel", "softFirst"].map(key => page.locator(`#set-${key}`).isChecked()));
    assert.deepEqual(await checked(), [false, true, false]);
    for (const key of ["safeLock", "dasCancel", "softFirst"]) await page.click(`#set-${key}`);
    await page.click('#set-handling-preset [data-value="fast"]');
    const { safeLock, dasCancel, softFirst } = await saved(page);
    assert.deepEqual([safeLock, dasCancel, softFirst], [true, false, true]);
    await page.reload();
    await ready(page);
    await page.click("#open-settings");
    assert.deepEqual(await checked(), [true, false, true]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("조작 안전 옵션을 켠 판은 설정을 바꾼 뒤에도 그 판의 값으로 이어서 한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      if (sessionStorage.getItem("set")) return;
      sessionStorage.setItem("set", "1");
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({
          access: { countdown: "off" },
          handling: { das: 0, arr: 0, sdf: 41, safeLock: true, dasCancel: false, softFirst: true },
        })
      );
    },
    undefined,
    { frameClock: true }
  );
  try {
    await startMode(page, "sprint40");
    // 좌우를 겹쳐 누르고 소프트 드롭과 함께 옮긴다
    await page.evaluate(() => {
      const key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
      const frames = n => {
        for (let i = 0; i < n; i++) window.advanceFrame();
      };
      for (let i = 0; i < 6; i++) {
        key("ArrowRight", "keydown");
        frames(3);
        key("ArrowDown", "keydown");
        key("ArrowLeft", "keydown");
        frames(3);
        key("ArrowLeft", "keyup");
        frames(40);
        key("ArrowRight", "keyup");
        key("ArrowDown", "keyup");
        key("Space", "keydown");
        frames(2);
        key("Space", "keyup");
        frames(2);
      }
    });
    const pieces = await text(page, "hud-pieces");
    await page.click("#pause-game");
    await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem("tetrisharp:settings"));
      settings.handling = { das: 133, arr: 10, sdf: 20 };
      localStorage.setItem("tetrisharp:settings", JSON.stringify(settings));
    });
    await page.reload();
    await ready(page);
    await page.click("#continue-run");
    // 되살린 판의 지문(보드·DAS·남은 충전)이 다르면 실패 알림이 뜨고 play로 가지 않는다
    await page.waitForFunction(() => document.body.dataset.screen === "play", null, { timeout: 5000, polling: 25 });
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-pieces"), pieces);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("리플레이 느린 재생: 0.25·0.5배는 4·2프레임에 한 프레임, 멈춤·탐색·표시는 그대로", async () => {
  const replay = botReplay(SPRINT_40, dailySeed("2026-11-20"), 39);
  assert.ok(replay.result.frames > 800, "측정이 끝에 닿지 않을 만큼 길다");
  const { context, page, errors } = await openPage(
    value => localStorage.setItem("tetrisharp:replay:last", JSON.stringify(value)),
    replay,
    { frameClock: true }
  );
  const position = () => page.locator("#replay-progress").evaluate(input => Number(input.value));
  const advance = n =>
    page.evaluate(count => {
      for (let i = 0; i < count; i++) window.advanceFrame();
    }, n);
  const speed = () => page.locator(".replay-speed").textContent();
  /** 화면 n틀 동안 나아간 리플레이 프레임 */
  const moved = async n => {
    const from = await position();
    await advance(n);
    return (await position()) - from;
  };
  try {
    await clickHome(page, "#watch-last");
    assert.equal(await visible(page, "replay-bar"), true);
    await advance(1);
    assert.equal(await speed(), "1x");
    assert.equal(await moved(60), 60);
    const button = page.locator('[data-replay="speed"]');
    const width = (await button.boundingBox()).width;
    for (const [label, frames] of [
      ["2x", 120],
      ["4x", 240],
      ["0.25x", 15],
      ["0.5x", 30],
    ]) {
      await button.click();
      assert.equal(await speed(), label);
      assert.equal((await button.boundingBox()).width, width, `${label}에서도 단추 폭은 같다`);
      assert.equal(await moved(60), frames, label);
    }

    // 멈춤
    await page.click('[data-replay="toggle"]');
    assert.equal(await moved(30), 0);
    // 한 프레임·탐색·장면 표시는 느린 배속에서도 같다
    let from = await position();
    await page.click('[data-replay="step"]');
    assert.equal(await position(), from + 1);
    await page.click('[data-replay="step-back"]');
    assert.equal(await position(), from);
    await page.locator("#replay-progress").fill("100");
    assert.equal(await position(), 100);
    await page.click('[data-replay="next-mark"]');
    from = await position();
    assert.equal(await moved(30), 0, "표시로 가면 멈춘다");
    await page.locator("#replay-progress").fill("0");
    await page.click('[data-replay="toggle"]');
    assert.equal(await moved(60), 30);
    assert.equal(await speed(), "0.5x");

    // 단축키: -·=로 한 단계씩, 양 끝에서 멈춘다
    await page.keyboard.press("Minus");
    await page.keyboard.press("Minus");
    assert.equal(await speed(), "0.25x");
    await page.keyboard.press("Equal");
    assert.equal(await speed(), "0.5x");
    await page.keyboard.press("Digit1");
    assert.equal(await speed(), "1x");
    assert.equal(await moved(10), 10);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
