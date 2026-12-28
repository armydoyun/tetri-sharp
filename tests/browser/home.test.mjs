// 첫 화면의 세 탭(플레이 | 퍼즐·연습 | 기록): 전환, 진입점, 돌아온 탭·포커스, 휴대폰 스크롤, 터치 스와이프.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { browser, clickHome, openPage, startMode, url } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";

const quiet = () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
const tab = page => page.locator("#menu").getAttribute("data-tab");
const pickTab = (page, id) => page.click(`#home-tabs [data-value="${id}"]`);
const focused = page =>
  page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("data-mode") || "");
const waitFocus = async (page, key) => {
  await page
    .waitForFunction(
      k => document.activeElement?.id === k || document.activeElement?.getAttribute("data-mode") === k,
      key,
      { timeout: 3000 }
    )
    .catch(async () => assert.fail(`포커스 ${key}: 지금 ${await focused(page)}`));
};
const screen = (page, value) => page.waitForFunction(v => document.body.dataset.screen === v, value, { timeout: 3000 });
/** 게임 중에 로고로 나간다: 진행 중이라 한 번 묻는다 */
const leaveGame = async page => {
  await page.click("#go-home");
  await page.click('#confirm [data-confirm="ok"]');
  await screen(page, "menu");
};

const ENTRIES = {
  play: [
    '[data-mode="daily"]',
    "#open-daily-puzzle",
    "#rule-tabs",
    "#edit-rules",
    '[data-mode="sprint40"]',
    '[data-mode="endless"]',
    '[data-mode="versus"]',
    "#more-modes-toggle",
  ],
  learn: [
    "#open-puzzles",
    "#open-puzzle-packs",
    "#open-time-shift",
    "#open-expedition",
    "#open-practice",
    "#help-title",
  ],
  records: ["#open-records", "#open-achievements", "#watch-last"],
};

test("첫 화면 탭: 진입점이 정해진 탭에만 보이고, 바꿔도 머리글·탭 줄은 움직이지 않는다", async () => {
  const { context, page, errors } = await openPage();
  const rects = () =>
    page.evaluate(() =>
      [".app-header", "#home-tabs"].map(s => JSON.stringify(document.querySelector(s).getBoundingClientRect()))
    );
  const before = await rects();
  assert.equal(await tab(page), "play", "처음에는 플레이");
  for (const current of Object.keys(ENTRIES)) {
    await pickTab(page, current);
    assert.equal(await tab(page), current);
    assert.equal(await page.locator(`#home-tabs [data-value="${current}"]`).getAttribute("aria-pressed"), "true");
    for (const [owner, selectors] of Object.entries(ENTRIES))
      for (const selector of selectors)
        assert.equal(await page.locator(selector).isVisible(), owner === current, `${current} 탭에서 ${selector}`);
    for (const id of ["marathon", "ultra", "master", "dig", "survival"])
      assert.equal(await page.locator(`[data-panel="play"] #more-mode-list [data-mode="${id}"]`).count(), 1, id);
    assert.deepEqual(await rects(), before, `${current} 탭: 머리글·탭 줄 위치`);
  }

  // 감춘 탭은 Tab 순서에도 없다: 마지막 탭 칸 다음은 지금 탭의 첫 조작
  await pickTab(page, "records");
  await page.keyboard.press("Tab");
  assert.equal(await focused(page), "open-records");

  // 탭 줄은 화살표·Home·End로 옮기고 포커스가 따라간다
  await page.focus('#home-tabs [data-value="records"]');
  for (const [key, id] of [
    ["ArrowLeft", "learn"],
    ["Home", "play"],
    ["ArrowRight", "learn"],
    ["End", "records"],
  ]) {
    await page.keyboard.press(key);
    assert.equal(await tab(page), id, key);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-value")), id, key);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면 탭: 알림 줄은 어느 탭에서도 보이고, 고른 탭은 저장하지 않는다", async () => {
  const { context, page, errors } = await openPage();
  const storage = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const before = await storage();
  for (const id of ["learn", "records"]) await pickTab(page, id);
  assert.equal(await storage(), before, "탭을 바꿔도 저장하지 않는다");

  for (let i = 0; i < 7; i++) await page.click("#go-home");
  for (const id of ["records", "learn", "play"]) {
    await pickTab(page, id);
    assert.equal(await page.locator("#menu-notice").isVisible(), true, id);
  }
  await pickTab(page, "records");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await tab(page), "play", "다시 열면 플레이");
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면으로 돌아오기: 목록을 닫으면 연 탭과 줄에 포커스가 간다", async () => {
  const { context, page, errors } = await openPage();
  for (const [opener, dialog] of [
    ["open-daily-puzzle", "daily-puzzle"],
    ["open-puzzles", "puzzles"],
    ["open-puzzle-packs", "puzzle-packs"],
    ["open-time-shift", "time-shift-stages"],
    ["open-expedition", "expedition"],
    ["open-practice", "practice"],
    ["open-records", "records"],
    ["open-achievements", "achievements"],
  ]) {
    await clickHome(page, `#${opener}`);
    const owner = await tab(page);
    await page.locator(`#${dialog}[open]`).waitFor();
    await page.keyboard.press("Escape");
    await waitFocus(page, opener);
    assert.equal(await tab(page), owner, opener);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면으로 돌아오기: 판에서 나오면 그 판을 연 탭과 줄로 온다", async () => {
  const { context, page, errors } = await openPage(quiet);

  await startMode(page, "sprint40");
  await leaveGame(page);
  await waitFocus(page, "sprint40");
  assert.equal(await tab(page), "play");

  await startMode(page, "dig");
  await leaveGame(page);
  assert.equal(await tab(page), "play");
  await waitFocus(page, "dig");

  await clickHome(page, '[data-mode="versus"]');
  await page.click('#versus [data-level="hard"]');
  await screen(page, "play");
  await leaveGame(page);
  await waitFocus(page, "versus");
  assert.equal(await tab(page), "play");

  await clickHome(page, '[data-mode="daily"]');
  await page.click("#daily-start");
  await screen(page, "play");
  await leaveGame(page);
  await waitFocus(page, "daily");

  // 목록으로 돌아가는 판: 뒤의 첫 화면도 그 탭이고, 목록을 닫으면 그 줄
  await clickHome(page, "#open-expedition");
  await page.click('[data-expedition-stage="expedition-1"]');
  await screen(page, "play");
  await leaveGame(page);
  await page.locator("#expedition[open]").waitFor();
  assert.equal(await tab(page), "learn");
  await page.keyboard.press("Escape");
  await waitFocus(page, "open-expedition");

  // 플레이 탭의 "이어서 하기"로 시간차 판을 잇고 나오면 퍼즐·연습 탭으로 옮겨 온다
  await clickHome(page, "#open-time-shift");
  await page.click('[data-time-shift-stage="time-shift-1"]');
  await screen(page, "play");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await tab(page), "play");
  await waitFocus(page, "continue-run");
  await page.keyboard.press("Enter");
  await screen(page, "play");
  await leaveGame(page);
  await page.locator("#time-shift-stages[open]").waitFor();
  assert.equal(await tab(page), "learn");
  await page.keyboard.press("Escape");
  await waitFocus(page, "open-time-shift");
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면으로 돌아오기: 기록 탭에서 연 다시 보기를 닫으면 기록 탭에 남는다", async () => {
  const { replay } = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(value => {
    localStorage.setItem("tetrisharp:replay:last", JSON.stringify(value));
    localStorage.setItem("tetrisharp:lastMode", JSON.stringify("sprint40"));
  }, replay);
  await waitFocus(page, "sprint40");
  await clickHome(page, "#watch-last");
  await screen(page, "replay");
  await page.click('[data-replay="exit"]');
  await screen(page, "menu");
  assert.equal(await tab(page), "records");
  await waitFocus(page, "watch-last");
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면 탭: 설계의 네 크기에서 세 탭 모두 넘침·잘림·겹침이 없다(안내를 편 상태와 닫은 상태)", async () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [360, 640],
    [844, 390],
  ]) {
    const { context, page, errors } = await openPage(null, undefined, {
      viewport: { width, height },
      hasTouch: width < 1000,
    });
    for (const welcome of ["안내 편 상태", "안내 닫은 상태"]) {
      for (const id of ["play", "learn", "records"]) {
        await pickTab(page, id);
        assert.deepEqual(await page.evaluate(auditInPage), [], `${width}×${height} ${id} ${welcome}`);
      }
      await pickTab(page, "play");
      if (welcome === "안내 편 상태") await page.click("#welcome-close");
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("휴대폰(390×844): 처음 안내를 닫으면 세 탭 모두 세로 스크롤이 없다", async () => {
  for (const locale of ["ko-KR", "en-US"]) {
    const { context, page, errors } = await openPage(null, undefined, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      locale,
    });
    await page.click("#welcome-close");
    for (const id of ["play", "learn", "records"]) {
      await pickTab(page, id);
      const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      assert.ok(overflow <= 0, `${locale} ${id} 탭: 스크롤 ${overflow}px`);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

/** 최고 기록·전적이 있고 40줄 스프린트를 이어 할 수 있는 첫 화면 */
const openFilled = async (locale, viewport, date) => {
  // 휴대폰처럼: 스크롤 막대가 폭을 차지하지 않는다
  const opened = await openPage(null, undefined, { viewport, hasTouch: true, isMobile: true, locale });
  const { page } = opened;
  if (date) await page.clock.setFixedTime(date);
  await page.evaluate(() => {
    const d = new Date();
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("");
    const rec = { frames: 3600, lines: 40, pieces: 100, score: 12345, level: 5, date: d.toISOString() };
    const records = Object.fromEntries(["sprint40", "endless", `daily-${day}`].map(id => [`${id}|modern`, [rec]]));
    localStorage.setItem("tetrisharp:records", JSON.stringify(records));
    localStorage.setItem("tetrisharp:versus:stats", JSON.stringify({ normal: { win: 2, loss: 1 } }));
    localStorage.setItem("tetrisharp:welcomeSeen", "true");
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
  });
  await page.reload();
  await startMode(page, "sprint40");
  await page.keyboard.press("Space");
  await page.reload();
  await page.locator("#continue-run").waitFor();
  assert.match(await page.locator('[data-mode="sprint40"] .mode-best').textContent(), /1:00/);
  return opened;
};

test("첫 화면: 기록·이어 할 판이 있어도 390×844 플레이 탭은 스크롤이 없고, 낮은 화면에도 첫 모드 줄이 보인다", async () => {
  const sizes = [
    { width: 390, height: 844, noScroll: true },
    { width: 360, height: 640 },
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ];
  for (const locale of ["ko-KR", "en-US"])
    for (const { noScroll, ...viewport } of sizes) {
      const { context, page, errors } = await openFilled(locale, viewport);
      for (const rules of ["modern", "custom"]) {
        await page.click(`[data-rules="${rules}"]`);
        await page.evaluate(() => window.scrollTo(0, 0));
        const at = `${locale} ${viewport.width}×${viewport.height} ${rules}`;
        const state = await page.evaluate(() => ({
          overflow: document.documentElement.scrollHeight - innerHeight,
          rowBottom: document.querySelector("#mode-list .menu-row").getBoundingClientRect().bottom,
          clipped: [...document.querySelectorAll("#rule-tabs > button")]
            .filter(b => b.scrollWidth > b.clientWidth)
            .map(b => b.textContent),
        }));
        if (noScroll) assert.ok(state.overflow <= 0, `${at}: 스크롤 ${state.overflow}px`);
        assert.ok(state.rowBottom <= viewport.height, `${at}: 첫 모드 줄 아래 ${state.rowBottom}px`);
        assert.deepEqual(state.clipped, [], at);
        assert.deepEqual(await page.evaluate(auditInPage), [], at);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
});

test("첫 화면(360×640): 오늘의 모드와 글꼴이 달라도 첫 모드 줄이 보이고 오늘 카드 설명 높이는 날짜와 무관하다", async () => {
  const viewport = { width: 360, height: 640 };
  // 순환 모드 셋: Dig · Sprint 40L · Ultra
  const days = [27, 28, 29].map(day => new Date(2026, 11, day, 12));
  // CI(리눅스)의 기본 글꼴인 DejaVu Sans는 폭이 넓다
  for (const locale of ["ko-KR", "en-US"])
    for (const font of [null, "DejaVu Sans"]) {
      const heights = {};
      for (const date of days) {
        const { context, page, errors } = await openFilled(locale, viewport, date);
        if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
        for (const rules of ["modern", "custom"]) {
          await page.click(`[data-rules="${rules}"]`);
          await page.evaluate(() => window.scrollTo(0, 0));
          const at = `${locale} ${font ?? "기본 글꼴"} ${date.getDate()}일 ${rules}`;
          const state = await page.evaluate(() => ({
            rowBottom: document.querySelector("#mode-list .menu-row").getBoundingClientRect().bottom,
            descs: [...document.querySelectorAll("#today-list .menu-text small")].map(
              e => e.getBoundingClientRect().height
            ),
          }));
          assert.ok(state.rowBottom <= viewport.height, `${at}: 첫 모드 줄 아래 ${state.rowBottom}px`);
          // 카드 전체 높이는 재지 않는다: 최고 기록 줄은 점수 기록(Ultra, ko)이면 두 줄이 된다
          assert.deepEqual(state.descs, (heights[rules] ??= state.descs), `${at}: 오늘 카드 설명 높이`);
        }
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
});

test("작은 휴대폰: 플레이 탭을 조금 내린 채 짧은 탭으로 바꿔도 탭 줄이 움직이지 않는다", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    viewport: { width: 360, height: 640 },
    hasTouch: true,
  });
  await page.click("#welcome-close");
  await page.evaluate(() => window.scrollTo(0, 60));
  const top = () => page.evaluate(() => Math.round(document.getElementById("home-tabs").getBoundingClientRect().top));
  const before = await top();
  for (const id of ["records", "learn", "play"]) {
    await pickTab(page, id);
    assert.equal(await top(), before, id);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("터치: 첫 화면에서 세로로 밀면 스크롤만 되고 모드·규칙·탭은 그대로다", async () => {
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
        tab: document.getElementById("menu").dataset.tab,
        rules: document.querySelector('#rule-tabs [aria-pressed="true"]').dataset.rules,
        dialogs: document.querySelectorAll("dialog[open]").length,
        more: document.getElementById("more-modes").open,
      }));
    const before = await state();
    for (const selector of [
      '#home-tabs [data-value="records"]',
      '[data-mode="daily"]',
      "#open-daily-puzzle",
      '#rule-tabs [data-rules="retro"]',
      '[data-mode="sprint40"]',
    ]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const box = await page.locator(selector).boundingBox();
      const x = box.x + box.width / 2;
      const y = Math.min(box.y + box.height / 2, 630);
      // 관성 스크롤이 남으면 다음 스와이프의 터치가 그것을 멈추는 데만 쓰인다. 이 스와이프의 scrollend까지 기다린다.
      await page.evaluate(() => {
        delete document.body.dataset.swipeEnded;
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
      assert.deepEqual(await state(), before, selector);
    }
  } finally {
    await context.close();
  }
});

test("게임패드: 감춘 탭의 버튼은 건너뛰고, 탭 칸을 골라 바꿀 수 있다", async () => {
  const { context, page, errors } = await openPage(() => {
    window.__pad = { pressed: new Set() };
    const make = () => ({
      id: "test pad",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const on = window.__pad.pressed.has(i);
        return { pressed: on, touched: on, value: on ? 1 : 0 };
      }),
    });
    Object.defineProperty(navigator, "getGamepads", { value: () => [make()] });
  });
  const press = async button => {
    await page.evaluate(b => window.__pad.pressed.add(b), button);
    await page.waitForTimeout(80);
    await page.evaluate(b => window.__pad.pressed.delete(b), button);
    await page.waitForTimeout(80);
  };
  await page.focus('#home-tabs [data-value="learn"]');
  await press(0); // A: 탭 고르기
  assert.equal(await tab(page), "learn");
  await press(13); // 아래: 기록 칸
  await press(13); // 아래: 지금 탭의 첫 줄(감춘 플레이 탭은 건너뛴다)
  assert.equal(await focused(page), "open-puzzles");
  await press(12);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-value")), "records");
  assert.deepEqual(errors, []);
  await context.close();
});
