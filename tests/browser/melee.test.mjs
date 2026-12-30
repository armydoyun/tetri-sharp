// 생존전: CPU 대전 화면에서 시작 → 상대 탈락 → 내 순위 → 결과·전적·다시 보기, 이어서 하기가 같은 판인지,
// 대상 바꾸기(키·터치 버튼·두 손가락 제스처, 다른 모드의 배치는 그대로), 네 화면 크기에서 넘치지 않는지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clickHome, openPage, rects, runKeys, startMode, text } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { createGame } from "../../js/core/engine.js";
import { formatTime } from "../../js/modes/format.js";
import { createMelee, meleeMode } from "../../js/modes/melee.js";
import { LEVELS } from "../../js/modes/versus.js";
import { MODERN } from "../../js/rules/presets.js";

/** 앱이 고르는 시드를 고정한다. 0.01이면 쉬움·3명에서 내가 가만히 있어도 상대 하나가 먼저 탈락한다. */
const RANDOM = 0.01;
const setup = ({ random, touchMode, effects }) => {
  Math.random = () => random;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem(
    "tetrisharp:settings",
    JSON.stringify({
      access: { countdown: "off" },
      ...(touchMode && { touchMode }),
      ...(effects && { visual: { effects } }),
    })
  );
};
const open = ({ random = RANDOM, touchMode, effects, ...options } = {}) =>
  openPage(setup, { random, touchMode, effects }, { frameClock: true, ...options });

/** 같은 판을 앱 없이 계산한다: 아무것도 누르지 않고 끝까지 */
const expected = () => {
  const seed = (RANDOM * 2 ** 32) >>> 0;
  const mode = meleeMode(
    LEVELS.find(level => level.id === "easy"),
    3
  );
  const me = createGame({ rules: MODERN, seed, mode });
  const match = createMelee({ me, mode, seed });
  let firstKo = null;
  while (!me.state.over) {
    const events = me.step({ held: 0, pressed: 0 });
    match.step(events);
    if (firstKo === null && events.some(e => e.type === "ko")) firstKo = me.state.frame;
  }
  return { firstKo, state: me.state };
};

const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n && document.body.dataset.screen !== "results"; i++) window.advanceFrame();
  }, n);
const screen = page => page.evaluate(() => document.body.dataset.screen);
const panel = page =>
  page.evaluate(() => ({
    alive: document.getElementById("melee-alive").textContent,
    kos: document.getElementById("melee-kos").textContent,
    badges: document.getElementById("melee-badges").textContent,
    target: document.getElementById("melee-target").textContent,
    out: document.querySelectorAll(".melee-foe.is-out").length,
    targeted: document.querySelectorAll(".melee-foe.is-target").length,
    shown: getComputedStyle(document.getElementById("melee-panel")).display !== "none",
  }));

const choose = async (page, level, count = 3) => {
  await clickHome(page, '[data-mode="versus"]');
  await page.click('#versus-format [data-value="melee"]');
  await page.click(`#versus-count [data-value="${count}"]`);
  await page.click(`#versus [data-level="${level}"]`);
  await page.waitForFunction(() => document.body.dataset.screen === "play");
};
const hardDrop = (page, times) =>
  runKeys(
    page,
    Array.from({ length: times }, () => ["Space", 1])
  );
const spamToEnd = async page => {
  for (let i = 0; i < 100 && (await screen(page)) !== "results"; i++) await hardDrop(page, 1);
  await page.locator("#results").waitFor();
};

test("CPU 대전 화면 → 생존전: 상대 탈락 → 내 순위 → 결과·전적 · 이어서 하기와 다시 보기가 같은 판", async () => {
  const end = expected();
  const { rank } = end.state.melee;
  assert.equal(rank, 2);
  const { context, page, errors } = await open();
  try {
    await choose(page, "easy");
    await frames(page, 1);
    assert.equal(await text(page, "session-title"), "생존전 · 쉬움 · 상대 3명");
    const start = await panel(page);
    assert.deepEqual(start, {
      alive: "4/4",
      kos: "0",
      badges: "0/4",
      target: "무작위",
      out: 0,
      targeted: 1,
      shown: true,
    });
    const before = await rects(page, ["#board", "#melee-panel", ".melee-foe"]);

    // 이어서 하기: 대상 방식까지 그대로
    await frames(page, 900);
    await runKeys(page, [["KeyS", 1]]);
    assert.equal((await panel(page)).target, "위태로운 상대");
    const middle = await panel(page);
    const time = await text(page, "hud-time");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen !== "menu" && !document.hidden);
    await frames(page, 1);
    if ((await screen(page)) === "paused") await page.keyboard.press("Escape");
    assert.deepEqual(await panel(page), middle);
    assert.equal((await text(page, "hud-time")).slice(0, 4), time.slice(0, 4));
    assert.deepEqual(await rects(page, ["#board", "#melee-panel", ".melee-foe"]), before);
    // 상대가 탈락해도 배치는 그대로
    for (let i = 0; i < 400 && (await panel(page)).alive === "4/4"; i++) await frames(page, 20);
    const after = await panel(page);
    assert.equal(await screen(page), "play");
    assert.equal(after.alive, "3/4");
    assert.equal(after.out, 1);
    assert.deepEqual(await rects(page, ["#board", "#melee-panel", ".melee-foe"]), before);

    await frames(page, 20000);
    await page.locator("#results").waitFor();
    const results = await page.locator("#results-stats").textContent();
    const title = await text(page, "results-title");
    assert.match(title, /^\d위$/);
    assert.match(results, /최고 순위/);

    await page.click("#results-watch");
    await page.waitForFunction(() => document.body.dataset.screen === "replay");
    const hud = async () => ({ time: await text(page, "hud-time"), panel: await panel(page) });
    for (let i = 0; i < 100 && (await panel(page)).alive !== `${title[0]}/4`; i++)
      await page.evaluate(() => {
        for (let i = 0; i < 100; i++) window.advanceFrame();
      });
    await page.evaluate(() => {
      for (let i = 0; i < 200; i++) window.advanceFrame();
    });
    const replayed = await hud();
    assert.equal(replayed.panel.alive, `${title[0]}/4`, "다시 보기도 같은 순위에서 끝난다");
    await page.keyboard.press("Escape");
    assert.equal(await text(page, "results-title"), title);

    // 전적은 상대 수·난이도별로 남고, 기록 지우기에 들어간다
    await page.click('#results [data-action="menu"]');
    await clickHome(page, '[data-mode="versus"]');
    const best = page.locator('#versus [data-level="easy"] .mode-best');
    assert.equal(await best.textContent(), `최고 ${title}\n1판 · KO 0`);
    await page.click('#versus-count [data-value="7"]');
    assert.equal(await best.textContent(), "");
    await page.click('#versus-format [data-value="duel"]');
    assert.equal(await best.textContent(), "", "1:1 전적은 그대로 비어 있다");
    await page.keyboard.press("Escape");
    await page.click("#open-settings");
    await page.click('#settings .dialog-tabs [data-value="data"]');
    await page.click("#clear-records");
    await page.click("#clear-records");
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:versus:melee")), "{}");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("상대가 탈락하면 그 작은 판 테두리만 잠깐 깜빡이고, 효과를 끄거나 동작을 줄이면 깜빡이지 않는다", async () => {
  const { firstKo } = expected();
  for (const { effects, motion } of [{}, { effects: "off" }, { effects: "reduced" }, { motion: "reduce" }]) {
    const app = await open({ effects });
    try {
      const { page } = app;
      if (motion) await page.emulateMedia({ reducedMotion: motion });
      await choose(page, "easy");
      const before = await rects(page, ["#board", "#melee-panel", ".melee-foe"]);
      const seen = await page.evaluate(ko => {
        let lit = 0;
        for (let i = 0; i < ko + 60; i++) {
          window.advanceFrame();
          if (document.querySelector(".melee-foe.is-out.is-hit")) lit++;
        }
        return { lit, left: document.querySelectorAll(".melee-foe.is-out.is-hit").length };
      }, firstKo);
      const expectFlash = !effects && !motion;
      assert.equal(seen.lit > 0, expectFlash, JSON.stringify({ effects, motion, seen }));
      assert.ok(seen.lit <= 12, String(seen.lit));
      assert.equal(seen.left, 0);
      assert.deepEqual(await rects(page, ["#board", "#melee-panel", ".melee-foe"]), before);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

test("가만히 둔 판의 결과는 앱 없이 계산한 것과 같다(결정론)", async () => {
  const end = expected();
  const { context, page, errors } = await open();
  try {
    await choose(page, "easy");
    await frames(page, 20000);
    await page.locator("#results").waitFor();
    assert.equal(await text(page, "results-title"), `${end.state.melee.rank}위`);
    assert.match(await page.locator("#results").textContent(), new RegExp(formatTime(end.state.frame)));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const TOUCH = ["LEFT", "RIGHT", "SOFT", "HARD", "CW", "CCW", "R180", "HOLD", "PAUSE", "RESTART"].map(
  action => `.touchpad [data-touch="${action}"]`
);

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`터치 ${viewport.width}×${viewport.height}: 대상 바꾸기 버튼은 이 모드에서만 보이고 눌러 차례로 바꾼다`, async () => {
    const { context, page, errors } = await open({ ...PHONE, viewport, touchMode: "buttons" });
    const button = page.locator('.touchpad [data-touch="TARGET"]');
    const leave = async () => {
      await page.tap('.touchpad [data-touch="PAUSE"]');
      await frames(page, 2);
      await page.tap('#pause [data-action="menu"]');
      const ok = page.locator('[data-confirm="ok"]');
      if (await ok.isVisible()) await ok.tap();
      await page.waitForFunction(() => document.body.dataset.screen === "menu");
    };
    try {
      await startMode(page, "marathon");
      await frames(page, 1);
      const marathon = await rects(page, TOUCH);
      assert.ok(await button.isHidden());
      assert.equal((await panel(page)).shown, false);
      await leave();

      await choose(page, "easy", 7);
      await frames(page, 2);
      assert.ok(await button.isVisible());
      const box = await button.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
      const board = await page.locator("#board").boundingBox();
      for (const name of ["위태로운 상대", "나를 공격한 상대", "배지 많은 상대", "무작위"]) {
        await button.tap();
        await frames(page, 2);
        const now = await panel(page);
        assert.equal(now.target, name);
        assert.equal(now.targeted, 1);
        assert.deepEqual(await button.boundingBox(), box, "자리 그대로");
        assert.deepEqual(await page.locator("#board").boundingBox(), board);
      }
      assert.deepEqual(await page.evaluate(auditInPage), []);
      await leave();

      await startMode(page, "marathon");
      await frames(page, 1);
      assert.deepEqual(await rects(page, TOUCH), marathon);
      assert.ok(await button.isHidden());
      assert.equal((await panel(page)).shown, false);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("제스처 조작: 두 손가락을 아래로 쓸면 대상이 바뀌고, 위로 쓸면 바뀌지 않는다", async () => {
  const { context, page, errors } = await open({ ...PHONE, touchMode: "gestures" });
  try {
    await choose(page, "easy");
    await frames(page, 2);
    const box = await page.locator("#board").boundingBox();
    const cdp = await context.newCDPSession(page);
    const swipe = async direction => {
      const fingers = dy =>
        [0.3, 0.7].map((at, id) => ({ id, x: box.x + box.width * at, y: box.y + box.height * 0.4 + dy }));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(0) });
      for (const dy of [40, 80, 120])
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(dy * direction) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await frames(page, 2);
    };
    await swipe(-1);
    assert.equal((await panel(page)).target, "무작위");
    await swipe(1);
    assert.equal((await panel(page)).target, "위태로운 상대");
    assert.equal(await text(page, "hud-pieces"), "0", "두 손가락 쓸기는 피스를 떨어뜨리지 않는다");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("네 화면 크기 · 한국어와 영어 · 두 글꼴: 고르기·플레이·일시정지·결과·다시 보기·도움말·키 설정이 넘치지 않는다", async () => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ])
    for (const locale of ["ko-KR", "en-US"])
      for (const font of [null, "DejaVu Sans"]) {
        const touch = width < 1000;
        const { context, page, errors } = await open({
          locale,
          viewport: { width, height },
          hasTouch: touch,
          isMobile: touch,
        });
        try {
          if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
          const audit = async step =>
            assert.deepEqual(
              await page.evaluate(auditInPage),
              [],
              `${width}×${height} ${locale} ${font ?? "기본 글꼴"} · ${step}`
            );
          await clickHome(page, '[data-mode="versus"]');
          await page.click('#versus-format [data-value="melee"]');
          await page.click('#versus-count [data-value="7"]');
          await audit("고르기");
          await page.click('#versus [data-level="easy-plus"]');
          await frames(page, 2);
          // 곧바로 몇 개 놓는다(가만히 두면 다시 보기에 "오래 고민" 표시가 생긴다)
          await hardDrop(page, 3);
          await audit("플레이");
          // 내 판이 지나치게 작아지지 않는다
          const board = await page.locator("#board").boundingBox();
          assert.ok(board.height >= Math.min(300, height * 0.45), `내 판 ${board.width}×${board.height}`);
          await page.keyboard.press("Escape");
          await frames(page, 1);
          await audit("일시정지");
          await page.keyboard.press("Escape");
          await spamToEnd(page);
          await audit("결과");
          await page.click("#results-watch");
          await page.waitForFunction(() => document.body.dataset.screen === "replay");
          await frames(page, 10);
          await audit("다시 보기");
          await page.keyboard.press("Escape");
          await page.click('#results [data-action="menu"]');
          await clickHome(page, '[data-mode="versus"]');
          await audit("전적이 있는 고르기");
          await page.keyboard.press("Escape");
          await page.click("#open-help");
          await audit("도움말");
          await page.keyboard.press("Escape");
          await page.click("#open-settings");
          await page.click('#settings .dialog-tabs [data-value="keys"]');
          await audit("키 설정");
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      }
});
