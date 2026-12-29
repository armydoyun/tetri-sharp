// 사라지는 블록: 실제 캔버스에서 고정한 블록이 시간이 지나면 안 그려지는지, 고스트가 없는지,
// 이어서 하기 뒤에도 안 보이고 결과·리플레이에서는 모두 보이는지, 네 화면 크기에서 넘치지 않는지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, clickHome, openPage, startMode, text } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { BTN } from "../../js/core/engine.js";
import { VANISH } from "../../js/modes/index.js";
import { SEED, startGame } from "../helpers/challenge-play.mjs";

/** Math.random을 고정하면 앱이 고르는 시드가 helpers의 SEED가 된다 */
const setup = effects => {
  Math.random = () => 0.5;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem(
    "tetrisharp:settings",
    JSON.stringify({ access: { countdown: "off" }, visual: { effects: effects ?? "full" } })
  );
};

/** 첫 피스를 하드 드롭했을 때 놓이는 칸과, 그다음 피스의 고스트가 있었을 칸 */
const expected = () => {
  const game = startGame(VANISH, SEED);
  game.step();
  const events = game.step({ held: BTN.HARD, pressed: BTN.HARD });
  const cells = events.find(e => e.type === "lock").cells;
  for (let i = 0; i < 30 && !game.state.active; i++) game.step();
  const dy = game.ghostY() - game.state.active.y;
  return { cells, ghost: game.activeCells().map(([x, y]) => [x, y + dy]) };
};

/** 칸마다 가운데 색이 빈칸과 얼마나 다른지(0 = 안 그려짐) */
const painted = (page, cells) =>
  page.evaluate(cells => {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("board"));
    const ctx = canvas.getContext("2d");
    const cell = canvas.height / 22;
    const side = (canvas.width / cell - 10) / 2;
    // 보드 좌표 y 20이 보이는 맨 윗줄, 캔버스에는 그 위에 여유 2줄이 있다
    const pixel = (x, y) =>
      ctx.getImageData(Math.floor((side + x + 0.5) * cell), Math.floor((y - 18 + 0.5) * cell), 1, 1).data;
    const empty = pixel(0, 24);
    return cells.map(([x, y]) => pixel(x, y).reduce((sum, v, i) => sum + Math.abs(v - empty[i]), 0));
  }, cells);

const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);

const hardDrop = async page => {
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", cancelable: true }));
    window.advanceFrame();
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", cancelable: true }));
  });
};

const open = async (effects, options) => {
  const opened = await openPage(setup, effects, { frameClock: true, ...options });
  await opened.page.click("#more-modes-toggle");
  await startMode(opened.page, "vanish");
  await frames(opened.page, 1);
  return opened;
};

const screen = page => page.evaluate(() => document.body.dataset.screen);
const all = (values, check, message) => assert.ok(values.every(check), `${message}: ${values}`);

test("고정한 블록은 0.5초 보이고 흐려져 1.5초 뒤 안 그려진다 · 고스트 없음 · 이어서 하기 · 결과와 리플레이", async () => {
  const { context, page, errors } = await open();
  const { cells, ghost } = expected();
  try {
    assert.equal(await text(page, "session-title"), VANISH.name);
    assert.equal(await text(page, "mode-objective-text"), VANISH.objective);
    await hardDrop(page);
    await frames(page, 29);
    const solid = await painted(page, cells);
    all(solid, v => v > 40, "0.5초까지는 또렷하다");
    all(await painted(page, ghost), v => v === 0, "고스트는 그리지 않는다");
    await frames(page, 31);
    const faded = await painted(page, cells);
    assert.ok(
      faded.every((v, i) => v > 0 && v < solid[i]),
      `1초에는 흐리다: ${solid} → ${faded}`
    );
    await frames(page, 31);
    all(await painted(page, cells), v => v === 0, "1.5초 뒤에는 안 그려진다");
    assert.equal(await text(page, "hud-pieces"), "1");

    // 끝나기 전 시간을 넉넉히 둔다(리플레이에서 이 구간을 본다)
    await frames(page, 200);

    // 이어서 하기: 되살린 판에서도 안 보인다
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen !== "menu" && !document.hidden);
    await frames(page, 2);
    if ((await screen(page)) === "paused") await page.keyboard.press("Escape");
    await frames(page, 2);
    assert.equal(await text(page, "hud-pieces"), "1");
    all(await painted(page, cells), v => v === 0, "이어서 한 판");

    // 게임 오버: 판이 모두 보인다
    for (let i = 0; i < 40 && (await screen(page)) !== "results"; i++) {
      await hardDrop(page);
      await frames(page, 1);
    }
    await page.locator("#results").waitFor();
    await frames(page, 120);
    all(await painted(page, cells), v => v > 40, "결과 화면");

    // 리플레이: 1.5초가 지나도 보인다
    await page.click("#results-watch");
    await page.waitForFunction(() => document.body.dataset.screen === "replay");
    await frames(page, 200);
    assert.equal(await text(page, "hud-pieces"), "1");
    all(await painted(page, cells), v => v > 40, "리플레이");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const [name, effects, motion] of [
  ["효과 줄임 설정", "reduced", "no-preference"],
  ["기기의 움직임 줄이기", "full", "reduce"],
]) {
  test(`${name}: 흐려지는 과정 없이 1.5초 뒤 사라진다`, async () => {
    const { context, page, errors } = await open(effects);
    const { cells } = expected();
    try {
      await page.emulateMedia({ reducedMotion: /** @type {"reduce" | "no-preference"} */ (motion) });
      await hardDrop(page);
      await frames(page, 29);
      const solid = await painted(page, cells);
      await frames(page, 55);
      assert.deepEqual(await painted(page, cells), solid, "1.4초에도 그대로");
      await frames(page, 7);
      all(await painted(page, cells), v => v === 0, "1.5초 뒤");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("네 화면 크기 · 한국어와 영어 · 두 글꼴: 목록·플레이·결과·기록 화면이 넘치지 않는다", async () => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ])
    for (const locale of ["ko-KR", "en-US"])
      for (const font of [null, "DejaVu Sans"]) {
        const touch = width < 1000;
        const { context, page, errors } = await openPage(setup, "full", {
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
          await page.locator('[data-mode="vanish"]').scrollIntoViewIfNeeded();
          await check("다른 모드");
          await startMode(page, "vanish");
          await frames(page, 2);
          await check("플레이");
          // 한 줄도 못 지우고 끝난 판도 결과 화면은 같다
          for (let i = 0; i < 40 && (await screen(page)) !== "results"; i++) {
            await hardDrop(page);
            await frames(page, 1);
          }
          await page.locator("#results").waitFor();
          await check("결과");
          await page.click('#results [data-action="menu"]');
          await clickHome(page, "#open-records");
          await choose(page, "records-mode", "vanish");
          await check("기록");
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      }
});
