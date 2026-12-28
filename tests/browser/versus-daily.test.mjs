// CPU 대전, 오늘의 도전
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";
import { botDailyReplay } from "../helpers/daily.mjs";
import { dateKey } from "../../js/modes/daily-calendar.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import { url, browser, openPage, choose, text, visible, playReplayFrames, startMode } from "../helpers/app-harness.mjs";

test("CPU 대전: 난이도를 골라 시작하면 CPU 보드가 함께 움직이고, 막히면 패배와 전적이 남는다", async () => {
  const { context, page, errors } = await openPage();
  await page.click('[data-mode="versus"]');
  assert.equal(await page.locator("#versus .menu-row").count(), 7);
  await page.click('#versus [data-level="master"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, { timeout: 3000 });
  assert.equal(await visible(page, "versus-panel"), true);
  assert.equal(await visible(page, "cpu-board"), true);
  assert.equal(await text(page, "versus-name"), "CPU · 최강");
  assert.equal(await text(page, "hud-lines-label"), "받을 쓰레기");
  // CPU가 피스를 놓는다(보드에 블록이 생긴다)
  await page.waitForFunction(
    () => {
      const c = /** @type {HTMLCanvasElement} */ (document.getElementById("cpu-board"));
      const d = c.getContext("2d").getImageData(0, Math.floor(c.height * 0.9), c.width, 4).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 300) lit++;
      return lit > 10;
    },
    null,
    { timeout: 5000 }
  );
  for (let i = 0; i < 60 && !(await visible(page, "results")); i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 5000 });
  assert.equal(await text(page, "results-title"), "패배");
  assert.match(await page.locator("#results-stats").textContent(), /전적0승 1패/);
  assert.equal(
    await page.locator('#results [data-action="watch"]').isEnabled(),
    true,
    "결과 화면에서 대전을 다시 볼 수 있다"
  );
  await page.keyboard.press("Escape");
  await page.click('[data-mode="versus"]');
  assert.equal(await page.locator('#versus [data-level="master"] .mode-best').textContent(), "0승 1패");
  assert.deepEqual(errors, []);
  await context.close();
});

test("CPU 대전: 낮은 창에서도 중간 난이도를 열 수 있고 기존 전적과 따로 저장한다", async () => {
  const stages = ["easy", "easy-plus", "normal", "normal-plus", "hard", "hard-plus", "master"];
  for (const { width, height, hasTouch, locale } of [
    { width: 560, height: 320, hasTouch: false, locale: "ko-KR" },
    { width: 667, height: 300, hasTouch: true, locale: "en-US" },
    { width: 320, height: 480, hasTouch: true, locale: "en-US" },
  ]) {
    const context = await browser.newContext({ locale, viewport: { width, height }, hasTouch });
    try {
      await context.addInitScript(() => {
        localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
        localStorage.setItem("tetrisharp:versus:stats", JSON.stringify({ hard: { win: 3, loss: 1 } }));
      });
      const page = await context.newPage();
      await page.goto(url);
      await page.click('[data-mode="versus"]');
      const dialog = page.locator("#versus");
      const body = dialog.locator(".dialog-body");
      const close = dialog.locator("#versus-close");
      const rows = dialog.locator("[data-level]");
      const next = rows.filter({ hasText: hasTouch ? "Hard+" : "어려움+" });
      assert.deepEqual(await rows.evaluateAll(items => items.map(item => item.dataset.level)), stages);
      assert.match(
        await dialog.locator('[data-level="hard"] .mode-best').textContent(),
        hasTouch ? /3W 1L/ : /3승 1패/
      );
      assert.equal(await next.locator(".mode-best").textContent(), "");
      const closeBox = await close.boundingBox();
      assert.ok(closeBox && closeBox.y >= 0 && closeBox.y + closeBox.height <= height);
      const columnsFit = el => el.scrollWidth <= el.clientWidth + 1;
      assert.ok(await body.evaluate(columnsFit));
      if (hasTouch) {
        await next.scrollIntoViewIfNeeded();
      } else {
        for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
        assert.equal(await next.evaluate(el => el === document.activeElement), true);
      }
      assert.ok(await body.evaluate(el => el.scrollTop > 0));
      assert.deepEqual(await close.boundingBox(), closeBox);
      if (hasTouch) await next.tap();
      else await page.keyboard.press("Enter");
      assert.equal(await text(page, "versus-name"), hasTouch ? "CPU · Hard+" : "CPU · 어려움+");
      assert.ok(
        await page.locator(".app-header").evaluate(el => {
          const title = el.querySelector(".session-title").getBoundingClientRect();
          const header = el.getBoundingClientRect();
          return title.top >= header.top && title.bottom <= header.bottom;
        })
      );
      if (hasTouch) continue;

      for (let i = 0; i < 60 && !(await visible(page, "results")); i++) await page.keyboard.press("Space");
      await page.waitForFunction(() => document.body.dataset.screen === "results");
      const stats = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:versus:stats")));
      assert.deepEqual(stats, { hard: { win: 3, loss: 1 }, "hard-plus": { win: 0, loss: 1 } });
    } finally {
      await context.close();
    }
  }
});

test("오늘의 도전: 창에서 시작하고, 받은 코드(이름 포함)로 겨루며, #daily= 링크로 열면 코드가 채워진다", async () => {
  const code = await encodeReplayCode(botDailyReplay(dateKey()), "봇");
  const { context, page, errors } = await openPage();
  await clickHomeMode(page, "daily");
  assert.equal(await page.locator("#daily").isVisible(), true);
  assert.equal(await page.locator("#daily-copy").count(), 0, "오늘 기록이 없으면 공유 섹션을 표시하지 않는다");
  assert.equal(await page.locator("#daily-race").isDisabled(), true);
  const pasteCode = value =>
    page.locator("#daily-paste").evaluate((input, text) => {
      input.value = text;
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
    }, value);
  await pasteCode("invalid-code");
  await page.click("#daily-race");
  assert.match(await text(page, "daily-notice"), /읽을 수 없는 코드/);

  await pasteCode(code);
  await page.click("#daily-race");
  await page.waitForFunction(
    () => document.body.dataset.screen === "countdown" || document.body.dataset.screen === "play"
  );
  assert.equal(await visible(page, "race-panel"), true);
  assert.equal(await text(page, "race-label"), "봇의 기록");
  assert.match(await text(page, "session-title"), /오늘의 도전/);
  await page.waitForFunction(() => Number(document.getElementById("race-progress").value) > 0, null, { timeout: 8000 });
  await context.close();

  const linked = await browser.newContext({ locale: "ko-KR", viewport: { width: 1280, height: 900 } });
  const p2 = await linked.newPage();
  await p2.goto(`${url}#daily=${code}`);
  await p2.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await p2.waitForFunction(() => document.getElementById("daily")?.open, null, { timeout: 3000 });
  assert.match(await p2.locator("#daily-paste").inputValue(), /daily=TD1-/);
  assert.equal(await p2.evaluate(() => location.hash), "", "주소의 해시는 지운다");
  assert.deepEqual(errors, []);
  await linked.close();
});

test("최근 도전: 날짜별 최고 기록을 다시 보고 같은 시드로 도전한다", async () => {
  const date = "2026-11-19";
  const replay = botDailyReplay(date);
  assert.equal(replay.result.over, "clear");
  const { context, page, errors } = await openPage(value => {
    const key = `${value.mode}|modern`;
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    localStorage.setItem("tetrisharp:records", JSON.stringify({ [key]: [{ ...value.result, date: value.date }] }));
    localStorage.setItem("tetrisharp:replay:best", JSON.stringify({ [key]: [value] }));
  }, replay);
  try {
    await page.clock.setFixedTime(new Date(2026, 10, 21, 12));
    const open = () => clickHomeMode(page, "daily");
    const picker = page.locator("#daily-date");
    const pick = value => choose(page, "daily-date", value);
    await open();
    assert.equal(await picker.getAttribute("data-value"), "2026-11-21");
    await picker.click();
    assert.equal(await page.locator("#daily-date-list [role=option]").count(), 7);
    await page.keyboard.press("Escape");
    assert.equal(await visible(page, "daily"), true, "Esc는 목록만 닫는다");
    assert.equal(await text(page, "daily-best"), "이 날짜의 기록이 없어요");
    await pick(date);
    assert.match(await text(page, "daily-best"), /최고 기록/);
    await page.locator("#daily-code").waitFor();
    const shared = await decodeReplayCode(await page.locator("#daily-code").inputValue());
    assert.equal(shared.mode, replay.mode);
    assert.equal(shared.seed, replay.seed);
    await pick("2026-11-20");
    assert.equal(await page.locator("#daily-watch").isVisible(), false);
    assert.equal(await page.locator("#daily-code").count(), 0);

    await pick(date);
    await page.click("#daily-watch");
    assert.match(await text(page, "replay-title"), new RegExp(date));
    await page.click('[data-replay="exit"]');
    await open();
    await pick(date);
    await page.click("#daily-start");
    assert.match(await text(page, "session-title"), new RegExp(date));
    for (let i = 0; i < 60 && !(await visible(page, "results")); i++) {
      await page.keyboard.press("Space");
      await page.waitForTimeout(20);
    }
    assert.ok(await visible(page, "results"));
    // 연타로 금방 막힌 판은 "마지막 판"으로 남기지 않는다(F21) → 결과의 다시 보기로 같은 날짜(시드) 판인지 본다
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:replay:last")), null);
    await page.click('#results [data-action="watch"]');
    assert.match(await text(page, "replay-title"), new RegExp(date));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("CPU 대전: 첫 싱글의 공격 0줄과 콤보 공격 이유를 플레이 중 보여 준다", async () => {
  const { replay } = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(
    seed => {
      Math.random = () => seed / 2 ** 32;
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off", announce: "on" } }));
    },
    replay.seed,
    { locale: "en-US", frameClock: true }
  );
  try {
    await page.click('[data-mode="versus"]');
    // 알림 칸은 다른 대화상자처럼 비어 있는 자리(숨기면 닫기 버튼이 발 폭 전체로 늘어난다 — 2차 평가 U35)
    assert.equal(await page.locator("#versus .notice-slot").textContent(), "");
    const closeBox = await page.locator("#versus-close").boundingBox();
    const footBox = await page.locator("#versus .dialog-foot").boundingBox();
    assert.ok(closeBox.width < footBox.width / 2, `닫기 버튼 폭 ${closeBox.width} / 발 ${footBox.width}`);
    await page.click('#versus [data-level="easy"]');
    await page.setViewportSize({ width: 560, height: 360 });
    const rect = () => page.locator("#board").boundingBox();
    const board = await rect();
    const message = page.locator("#versus-feedback");
    const outcome = message.locator(".versus-feedback-outcome");
    const parts = () => message.locator(".versus-feedback-parts span").allTextContents();

    await playReplayFrames(page, replay.inputs, 0, 21);
    assert.equal(await outcome.textContent(), "No attack");
    assert.deepEqual(await parts(), ["1-line clear +0"]);
    assert.ok(await message.evaluate(el => Boolean((window.firstAttackAnimation = el.getAnimations()[0]))));
    await playReplayFrames(page, replay.inputs, 21, 31);
    assert.equal(await message.evaluate(el => el.getAnimations()[0] === window.firstAttackAnimation), true);

    await playReplayFrames(page, replay.inputs, 31, 241);
    assert.equal(await outcome.textContent(), "1 sent");
    assert.deepEqual(await parts(), ["2-line clear +1"]);
    assert.equal(await text(page, "versus-cpu-incoming"), "1");
    await playReplayFrames(page, replay.inputs, 241, 255);
    assert.deepEqual(await parts(), ["1-line clear +0", "Combo +1"]);
    assert.match(await text(page, "sr-status"), /1 sent.*Combo \+1/);
    assert.deepEqual(await rect(), board);
    const box = await message.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 560 && box.y >= 0 && box.y + box.height <= 360);
    await page.keyboard.press("KeyR");
    await page.keyboard.press("KeyR");
    assert.equal(await message.evaluate(el => el.classList.contains("is-shown")), false);
    await playReplayFrames(page, replay.inputs, 0, 21);
    assert.equal(await outcome.textContent(), "No attack");
    assert.equal(await message.evaluate(el => el.classList.contains("is-shown")), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("CPU 대전 리플레이: 양쪽 보드와 승패를 보고 공격 프레임으로 이동한다", async () => {
  const { replay } = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(
    seed => {
      Math.random = () => seed / 2 ** 32;
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    },
    replay.seed,
    { locale: "en-US", frameClock: true }
  );
  try {
    await page.click('[data-mode="versus"]');
    await page.click('#versus [data-level="easy"]');
    await playReplayFrames(page, replay.inputs, 0, 255);
    await playReplayFrames(page, replay.inputs, 255, 755, 0, true);
    const watch = page.locator('#results [data-action="watch"]');
    assert.ok(await watch.isVisible());
    const result = await text(page, "results-title");
    await watch.click();
    assert.equal(await visible(page, "board"), true);
    assert.equal(await visible(page, "replay-cpu-board"), true);
    const boardGroup = await page.locator(".board-wrap").boundingBox();
    const controls = await page.locator("#replay-bar").boundingBox();
    assert.ok(boardGroup.x + boardGroup.width + 8 <= controls.x);
    assert.equal(await page.locator('[data-replay="share"]').isVisible(), false);

    const progress = page.locator("#replay-progress");
    const attack = page.locator(".replay-mark.is-sent").first();
    await attack.click();
    assert.equal(await progress.inputValue(), "241");
    assert.equal(await text(page, "replay-cpu-pending"), "1");
    assert.match(await text(page, "replay-battle-event"), /My board.*1 sent/);
    const snapshot = () =>
      page.evaluate(() => {
        window.advanceFrame();
        return ["board", "replay-cpu-board"].map(id => document.getElementById(id).toDataURL());
      });
    const boards = await snapshot();
    await progress.fill(await progress.getAttribute("max"));
    assert.equal(await text(page, "replay-status"), result);
    await attack.click();
    assert.deepEqual(await snapshot(), boards);

    for (const [width, height] of [
      [960, 360],
      [560, 360],
      [320, 480],
    ]) {
      await page.setViewportSize({ width, height });
      const before = await page.locator("#board").boundingBox();
      await page.locator('[data-board-view="cpu"]').click();
      assert.equal(await visible(page, "board"), false);
      assert.deepEqual(await page.locator("#replay-cpu-board").boundingBox(), before);
      assert.equal(await progress.inputValue(), "241");
      assert.equal(await page.locator('[data-board-view="cpu"]').getAttribute("aria-pressed"), "true");
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight + 1
        )
      );
      await page.locator('[data-board-view="own"]').click();
    }
    await page.locator('[data-replay="step"]').click();
    assert.equal(await progress.inputValue(), "242");
    await page.locator('[data-replay="step-back"]').click();
    assert.equal(await progress.inputValue(), "241");
    await page.keyboard.press("Escape");
    assert.equal(await text(page, "results-title"), result);
    assert.equal(await watch.evaluate(el => document.activeElement === el), true);
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:replay:last")), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("오늘의 도전: 날마다 바뀌는 모드가 첫 화면·대화상자·게임에 그대로 나온다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12));
  await page.goto(url);
  assert.equal(await page.locator('[data-mode="daily"] .menu-text small').textContent(), "울트라");
  await clickHomeMode(page, "daily");
  assert.equal(await page.locator("#daily-date").getAttribute("data-value"), "2026-12-02", "대화상자의 날짜");
  assert.equal(await text(page, "daily-mode"), "울트라 · 모던 · 모두 같은 블록 순서");
  await choose(page, "daily-date", "2026-11-30");
  assert.equal(await text(page, "daily-mode"), "40줄 스프린트 · 모던 · 모두 같은 블록 순서", "시작일 전은 Sprint");
  await choose(page, "daily-date", "2026-12-02");
  await page.click("#daily-start");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  // 정보 칸은 시작할 때 모드로 정해진다: Ultra는 점수 칸이 있고 Sprint의 "최고 기록 대비" 칸은 없다
  const shown = cell => page.locator(`.hud [data-hud="${cell}"]`).evaluate(el => !el.classList.contains("is-off"));
  assert.equal(await shown("score"), true, "Ultra 정보 칸");
  assert.equal(await shown("split"), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("CPU 성향: 대전 목록 위에서 고르고 기억하며, 전적은 성향마다 따로 보인다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    localStorage.setItem("tetrisharp:versus:stats", JSON.stringify({ easy: { win: 2, loss: 1 } }));
  });
  await page.click('[data-mode="versus"]');
  const easyRow = page.locator('#versus [data-level="easy"]');
  assert.match(await easyRow.textContent(), /2승 1패/, "균형 전적은 예전 전적 그대로");
  await page.click('#versus-style [data-value="quad"]');
  assert.equal(await page.locator('#versus-style [data-value="quad"]').getAttribute("aria-pressed"), "true");
  assert.doesNotMatch(await easyRow.textContent(), /승/, "4줄 노림 전적은 따로");
  await easyRow.click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await text(page, "session-title"), "CPU · 쉬움 · 4줄 노림");
  await page.click("#go-home");
  await page.click('[data-confirm="ok"]');
  await page.click('[data-mode="versus"]');
  assert.equal(
    await page.locator('#versus-style [data-value="quad"]').getAttribute("aria-pressed"),
    "true",
    "마지막 성향을 기억한다"
  );
  assert.deepEqual(errors, []);
  await context.close();
});

test("휴대폰 CPU 대전: 공격 알림 자리를 따로 비워 두지 않아 보드가 Sprint와 비슷한 크기다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 390, height: 664 }, hasTouch: true });
  await context.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const boardHeight = () => page.evaluate(() => document.getElementById("board").getBoundingClientRect().height);
    await startMode(page, "sprint40");
    const sprint = await boardHeight();
    await page.keyboard.press("Escape");
    await page.click('#pause [data-action="menu"]');
    await page.click('[data-confirm="ok"]').catch(() => {});
    await page.click('[data-mode="versus"]');
    await page.click('[data-level="easy"]');
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    const versus = await boardHeight();
    assert.ok(versus >= sprint * 0.85, `CPU 대전 보드 ${versus}px · Sprint ${sprint}px`);
    // 알림은 CPU 상황 줄 위에 겹쳐 뜬다(보드를 가리지 않는다)
    const overlap = await page.evaluate(() => {
      const f = document.getElementById("versus-feedback").getBoundingClientRect();
      const b = document.getElementById("board").getBoundingClientRect();
      return f.bottom - b.top;
    });
    assert.ok(overlap <= 0, `알림이 보드를 ${overlap}px 가린다`);
  } finally {
    await context.close();
  }
});
