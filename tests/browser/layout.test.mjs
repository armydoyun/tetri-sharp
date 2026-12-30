// 레이아웃 고정, 글자 잘림, 언어, 대화상자, 첫 화면, 뒤로가기
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import {
  url,
  browser,
  openPage,
  choose,
  text,
  visible,
  openList,
  startMode,
  rects,
  clickHome,
  tapHome,
  openHomeTab,
} from "../helpers/app-harness.mjs";

// ---- 디자인 시스템: 원칙 2(레이아웃 고정)와 테마 — docs/DESIGN_SYSTEM.md ----

test("레이아웃 고정: 규칙 탭을 바꾸거나 메뉴 알림이 생겨도 메뉴 요소가 움직이지 않는다", async () => {
  const { context, page, errors } = await openPage();
  const sels = ["#rule-tabs", "#edit-rules", "#mode-list", "#mode-list .menu-row", "#home-tabs", "#board"];
  const before = await rects(page, sels);
  for (const id of ["retro", "arcade", "custom", "modern", "custom"]) {
    await page.click(`[data-rules="${id}"]`);
    assert.deepEqual(await rects(page, sels), before, `${id} 탭`);
  }
  await page
    .locator("#replay-file")
    .setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{") });
  await page.waitForFunction(() => document.getElementById("menu-notice")?.textContent !== "");
  assert.deepEqual(await rects(page, sels), before, "알림이 생긴 뒤");
  assert.deepEqual(errors, []);
  await context.close();
});

test("레이아웃 고정: 규칙 편집에서 조건 항목이 비활성이 돼도 줄이 움직이지 않고, 탭을 바꿔도 창 크기가 그대로", async () => {
  const { context, page, errors } = await openPage();
  await page.click('[data-rules="custom"]');
  await page.click("#edit-rules");
  const size = () =>
    page.evaluate(() => {
      const r = document.getElementById("rules-editor").getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
  const dialogSize = await size();
  const rows = () =>
    page.evaluate(() => [...document.querySelectorAll("#rules-editor .field-row")].map(r => Math.round(r.offsetTop)));

  await page.click('.dialog-tabs [data-value="고정·낙하"]');
  const lockRows = await rows();
  await choose(page, "rule-lock-type", "none");
  assert.equal(await page.locator("#rule-lock-delay").isDisabled(), true, "고정 지연은 비활성");
  assert.deepEqual(await rows(), lockRows);
  assert.match(
    await page.locator('label[for="rule-lock-delay"] small:visible').textContent(),
    /즉시 고정/,
    "이유가 보인다"
  );

  // 한글 글꼴의 폭에 따라 활성 상태의 설명이 두 줄이 되는 경우도 검사한다.
  await page.addStyleTag({ content: 'label[for="rule-fixedHandling-instantSoftDrop"] small { font-size: 14px; }' });
  await page.click('.dialog-tabs [data-value="조작"]');
  const controlRows = await rows();
  await page.locator("#rule-fixedHandlingOn").check();
  assert.deepEqual(await rows(), controlRows);
  await page.locator("#rule-fixedHandling-instantSoftDrop").check();
  assert.ok(await page.locator("#rule-fixedHandling-sdf").isDisabled());
  assert.deepEqual(await rows(), controlRows);
  for (const t of ["피스", "점수", "공유", "고정·낙하"]) {
    await page.click(`.dialog-tabs [data-value="${t}"]`);
    assert.deepEqual(await size(), dialogSize, `${t} 탭에서도 같은 크기`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("레이아웃 고정: 게임 중 점수·시간이 길어져도 보드와 정보 칸이 움직이지 않는다", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "ultra");
  const sels = ["#board", ".hud", "#hud-score"];
  const before = await rects(page, sels);
  for (let i = 0; i < 12; i++) await page.keyboard.press(i % 2 ? "Space" : "ArrowLeft");
  await page.waitForFunction(() => Number(document.getElementById("hud-score")?.textContent.replace(/,/g, "")) > 0);
  assert.deepEqual(await rects(page, sels), before);
  assert.deepEqual(errors, []);
  await context.close();
});

test("레이아웃 고정: 설정 알림이 생겨도 버튼이 움직이지 않고, 결과 화면의 배지·순위 자리는 늘 있다", async () => {
  const { context, page, errors } = await openPage();
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="keys"]');
  const sels = ["#settings-reset", "#settings-close", "#settings-notice", "#settings"];
  const before = await rects(page, sels);
  await page.click('.key-slot[data-kind="key"][data-action="HOLD"][data-slot="1"]');
  await page.keyboard.press("KeyX");
  assert.notEqual(await page.locator("#settings-notice").textContent(), "");
  assert.deepEqual(await rects(page, sels), before);
  await page.click("#settings-close");

  await startMode(page, "endless");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  const badge = await rects(page, ["#results-badge"]);
  assert.ok(badge["#results-badge"][3] > 0, "새 기록이 아니어도 배지 자리는 있다");
  assert.match(await page.locator("#results-extra").textContent(), /순위/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("테마: 라이트에서 UI는 밝고 게임 화면(보드)은 어둡다, 다크에서는 둘 다 어둡다", async () => {
  const lum = rgb => {
    const [r, g, b] = rgb.match(/\d+/g).map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({
      locale: "ko-KR",
      colorScheme: scheme,
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    // 첫 화면 진입 시 진행 중인 배경색 전환까지 끝난 뒤 대비를 잰다.
    await page.locator("body").evaluate(body => Promise.allSettled(body.getAnimations().map(a => a.finished)));
    const colors = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      game: getComputedStyle(document.querySelector(".board-wrap")).backgroundColor,
      card: getComputedStyle(document.querySelector("#mode-list .menu-row")).backgroundColor,
    }));
    assert.ok(lum(colors.game) < 40, `${scheme}: 게임 화면은 어둡다`);
    // 첫 화면의 카드는 보드 위가 아니라 페이지에 있으므로 테마를 따른다
    if (scheme === "light") assert.ok(lum(colors.card) > 200, "라이트: 첫 화면 카드는 밝다");
    else assert.ok(lum(colors.card) < 60, "다크: 첫 화면 카드는 어둡다");
    if (scheme === "light") assert.ok(lum(colors.body) > 200, "라이트: 페이지는 밝다");
    else assert.ok(lum(colors.body) < 40, "다크: 페이지도 어둡다");
    await context.close();
  }
});

test("접근성: 모든 버튼에 읽을 수 있는 이름이 있고, 화면 글자에 이모지가 없다", async () => {
  const { context, page, errors } = await openPage();
  await page.click("#open-settings");
  const result = await page.evaluate(() => {
    const unnamed = [...document.querySelectorAll("button")]
      .filter(b => !(b.getAttribute("aria-label") || b.textContent.trim()))
      .map(b => b.outerHTML.slice(0, 80));
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\u{FE0F}/u.test(document.body.innerText);
    return { unnamed, emoji };
  });
  assert.deepEqual(result.unnamed, []);
  assert.equal(result.emoji, false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("글자 잘림 없음: 첫 화면·설정 모든 탭·규칙 편집 모든 탭·기록·연습에서 넘치는 글자가 없다(데스크톱·휴대폰)", async () => {
  /** 글자가 칸보다 넓어 잘리거나(…) 넘치는 요소들 */
  const overflowing = page =>
    page.evaluate(() =>
      [...document.querySelectorAll("button, label, small, strong, td, th, dd, dt, p, .keys-label, option")]
        .filter(el => el.offsetParent !== null && el.scrollWidth > el.clientWidth + 1)
        .filter(el => getComputedStyle(el).overflowX !== "visible" || getComputedStyle(el).textOverflow === "ellipsis")
        .map(el => `${el.tagName}.${el.className}: ${el.textContent.trim().slice(0, 30)}`)
    );
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ locale: "ko-KR", viewport });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const found = [];
    const check = async where => found.push(...(await overflowing(page)).map(x => `[${viewport.width}] ${where} ${x}`));
    await check("첫 화면");
    await page.click("#open-settings");
    for (const t of ["control", "visual", "keys", "pad"]) {
      await page.click(`.dialog-tabs [data-value="${t}"]`);
      await check(`설정/${t}`);
    }
    await page.click("#settings-close");
    await page.click('[data-rules="custom"]');
    await page.click("#edit-rules");
    for (const t of ["피스", "고정·낙하", "점수", "조작", "공유"]) {
      await page.click(`.dialog-tabs [data-value="${t}"]`);
      await check(`규칙/${t}`);
    }
    await page.click("#rules-close");
    await clickHome(page, "#open-records");
    await check("기록");
    await page.click("#records-close");
    await openList(page, "#open-practice");
    await check("연습");
    assert.deepEqual(found, []);
    await context.close();
  }
});

test("영어: 브라우저가 영어면 영어로 뜨고, 설정에서 한국어로 바꾸면 다시 불러와 한국어가 된다", async () => {
  const { context, page, errors } = await openPage(null, undefined, { locale: "en-US" });
  const modeName = id => page.locator(`.menu-row[data-mode="${id}"] .menu-text strong`).textContent();
  const ruleNames = () => page.locator("#rule-tabs > button").allTextContents();
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.equal(await text(page, "mode-title"), "Modes");
  assert.equal(await modeName("sprint40"), "Sprint 40L");
  assert.equal(await modeName("endless"), "Endless");
  assert.deepEqual(await ruleNames(), ["Modern", "Retro", "Arcade", "Custom"]);
  const hangul = () => page.evaluate(() => /[가-힣]/.test(document.body.innerText));
  assert.equal(await hangul(), false, "첫 화면에 한국어가 남지 않는다");
  assert.equal(await page.locator('[data-mode="sprint40"] small').first().textContent(), "Clear 40 lines fast");
  await startMode(page, "sprint40");
  assert.equal(await text(page, "hud-lines-label"), "Lines left");
  await page.keyboard.press("Escape");
  assert.equal(await hangul(), false, "일시정지 화면도 영어");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]');

  await page.click("#open-settings");
  assert.equal(await hangul(), false, "설정 첫 탭도 영어");
  await page.click('.dialog-tabs [data-value="visual"]');
  await Promise.all([page.waitForEvent("load"), page.click('#set-lang [data-value="ko"]')]);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "ko");
  assert.equal(await text(page, "mode-title"), "플레이 모드");
  await page.click("#more-modes-toggle");
  const modeIds = ["sprint40", "endless", "marathon", "ultra", "master", "dig", "survival"];
  assert.deepEqual(await Promise.all(modeIds.map(modeName)), [
    "40줄 스프린트",
    "무한",
    "마라톤",
    "울트라",
    "마스터",
    "파내기 10줄",
    "생존",
  ]);
  assert.deepEqual(await ruleNames(), ["모던", "레트로", "아케이드", "맞춤"]);
  await clickHome(page, "#open-records");
  assert.equal(await page.locator("#records-mode .select-value").textContent(), "40줄 스프린트");
  await page.click("#records-mode");
  assert.equal(await page.locator('#records-mode-list [data-value="zen"]').count(), 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await startMode(page, "endless");
  assert.equal(await text(page, "session-title"), "무한");
  for (let i = 0; i < 40 && !(await visible(page, "results")); i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-mode"), "무한 · 모던");
  await page.click("#results-watch");
  assert.equal(await text(page, "replay-title"), "무한 · 모던");
  assert.equal(await page.locator(".replay-tag").textContent(), "다시 보기");
  assert.deepEqual(errors, []);
  await context.close();
});

test("글자 잘림 없음(영어): 첫 화면·설정·기록·연습", async () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ locale: "en-US", viewport });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const found = [];
    const check = async where =>
      found.push(
        ...(
          await page.evaluate(() =>
            [...document.querySelectorAll("button, label, small, strong, td, th, dd, dt, p, .keys-label, option")]
              .filter(el => el.offsetParent !== null && el.scrollWidth > el.clientWidth + 1)
              .filter(
                el => getComputedStyle(el).overflowX !== "visible" || getComputedStyle(el).textOverflow === "ellipsis"
              )
              .map(el => `${el.tagName}.${el.className}: ${el.textContent.trim().slice(0, 30)}`)
          )
        ).map(x => `[${viewport.width}] ${where} ${x}`)
      );
    await check("home");
    await page.click("#open-settings");
    for (const tab of ["control", "visual", "keys", "pad"]) {
      await page.click(`.dialog-tabs [data-value="${tab}"]`);
      await check(`settings/${tab}`);
    }
    await page.click("#settings-close");
    await clickHome(page, "#open-records");
    await check("records");
    await page.click("#records-close");
    await openList(page, "#open-practice");
    await check("practice");
    assert.deepEqual(found, []);
    await context.close();
  }
});

test("드롭다운: 키보드로 열고 고르며, Esc는 목록만 닫고 대화상자는 그대로", async () => {
  const { context, page, errors } = await openPage();
  await clickHome(page, "#open-records");
  await page.focus("#records-mode");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("#records-mode-list").isVisible(), true, "↓로 열린다");
  assert.equal(await page.locator("#records-mode").getAttribute("aria-expanded"), "true");
  // 처음은 40줄 → 100줄 → 마라톤
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#records-mode-list").count(), 0, "고르면 닫힌다");
  assert.equal(await page.locator("#records-mode").getAttribute("data-value"), "marathon");
  assert.equal(await page.locator("#records-mode .select-value").textContent(), "마라톤");

  await page.click("#records-mode");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#records-mode-list").count(), 0, "Esc로 목록이 닫힌다");
  assert.equal(await page.locator("#records").isVisible(), true, "대화상자는 열려 있다");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "records-mode", "포커스는 열기 버튼으로");

  await page.click("#records-mode");
  await page.mouse.click(5, 5);
  assert.equal(await page.locator("#records-mode-list").count(), 0, "바깥을 누르면 닫힌다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("조작법을 펼쳐 페이지가 길어져도(스크롤바가 생겨도) 첫 화면이 좌우로 움직이지 않는다", async () => {
  // 헤드리스는 스크롤바를 겹쳐 그려 자리를 차지하지 않으므로, 폭을 차지하는 스크롤바를 켜서 연다.
  const real = await chromium.launch({ ...launchOptions(chromium), ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    // 접었을 때는 화면에 들어가고(약 700px) 펼치면 넘치는(약 860px) 높이
    const page = await real.newPage({ locale: "ko-KR", viewport: { width: 1280, height: 760 } });
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const xs = () =>
      page.evaluate(() =>
        [".logo", "#home-tabs", '[data-panel="learn"]', "#open-practice"].map(s =>
          Math.round(document.querySelector(s).getBoundingClientRect().x)
        )
      );
    await openHomeTab(page, "#help-title");
    const closed = await xs();
    await page.click("#help-title");
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), "펼치면 스크롤이 생긴다");
    assert.deepEqual(await xs(), closed, "펼친 뒤");
    await page.click("#help-title");
    assert.deepEqual(await xs(), closed, "접은 뒤");
  } finally {
    // 따로 띄운 브라우저는 실패해도 닫는다(남으면 테스트 프로세스가 끝나지 않는다)
    await real.close();
  }
});

test("결과 카드는 보드 안에 스크롤 없이 들어간다(데스크톱 낮은 화면·휴대폰)", async () => {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ locale: "ko-KR", viewport });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await startMode(page, "sprint40");
    for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
    await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
    const { scroll, client } = await page.evaluate(() => {
      const el = document.getElementById("results");
      return { scroll: el.scrollHeight, client: el.clientHeight };
    });
    assert.ok(scroll <= client, `${viewport.width}×${viewport.height}: 결과 카드 ${scroll}px > 보드 ${client}px`);
    await context.close();
  }
});

test("대화상자: 열면 맨 위부터 보이고, 끝까지 내려도 마지막 줄·버튼이 아래 구분선에 붙지 않는다", async () => {
  const { context, page, errors } = await openPage();
  const openBody = () =>
    page.evaluate(
      () => [...document.querySelectorAll("dialog")].find(d => d.open).querySelector(".dialog-body").scrollTop
    );
  // 열자마자 아래로 스크롤된 채 뜨면 위쪽 설정이 안 보인다(5차 검수 F39: 퍼즐 만들기)
  for (const opener of ["#open-achievements", "#open-puzzles #puzzle-create"]) {
    const [first, second] = opener.split(" ");
    await clickHome(page, first);
    if (second) await page.click(second);
    await page.waitForTimeout(100);
    assert.equal(await openBody(), 0, `${opener} 열면 맨 위`);
    await page.keyboard.press("Escape");
  }
  for (const opener of ["#open-help", "#open-practice", "#open-puzzles", "#open-records", "#open-settings"]) {
    await clickHome(page, opener);
    await page.waitForTimeout(100);
    assert.equal(await openBody(), 0, `${opener} 열면 맨 위`);
    const gap = await page.evaluate(() => {
      const body = [...document.querySelectorAll("dialog")].find(d => d.open).querySelector(".dialog-body");
      body.scrollTop = body.scrollHeight;
      let bottom = 0;
      for (const e of body.querySelectorAll("*")) {
        const r = e.getBoundingClientRect();
        // 접힌 <details> 안은 보이지 않지만 상자 크기는 잡힌다 → 보이는 것만 잰다
        if (r.height && e.checkVisibility()) bottom = Math.max(bottom, r.bottom);
      }
      return body.getBoundingClientRect().bottom - bottom;
    });
    assert.ok(gap >= 12, `${opener} 아래 여백 ${gap}px`);
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("편의: 처음 안내 줄은 닫으면 다시 뜨지 않고, 도움말은 머리글에서 언제든 연다", async () => {
  const { context, page, errors } = await openPage();
  assert.equal(await visible(page, "welcome"), true, "처음에는 안내 줄");
  await page.click("#welcome-open");
  assert.equal(await page.locator("#help").isVisible(), true);
  assert.match(await page.locator("#help").textContent(), /이렇게 시작해요/);
  await page.click("#help-close");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await visible(page, "welcome"), false, "한 번 본 뒤에는 뜨지 않는다");
  await page.click("#open-help");
  assert.equal(await page.locator("#help").isVisible(), true);
  await page.click("#help-to-access");
  assert.equal(await page.locator("#settings").isVisible(), true);
  assert.equal(await page.locator('.dialog-tabs [data-value="access"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  await context.close();
});

// 실제 휴대폰 흉내(isMobile → pointer: coarse). hasTouch만 켠 창에서는 드러나지 않던 잘림을 잡는다.
test("휴대폰: 일시정지·결과 카드가 잘리지 않고, 리플레이 보드는 알아볼 수 있는 크기다", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  for (const [width, height] of [
    [320, 568],
    [390, 664],
    [750, 342],
  ]) {
    const where = `${width}×${height}`;
    const context = await browser.newContext({
      locale: "ko-KR",
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    await context.addInitScript(({ replay, record }) => {
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
      localStorage.setItem("tetrisharp:replay:last", JSON.stringify(replay));
      localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [record] }));
    }, fixture);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    // 가끔 30초를 넘긴 적이 있는데 원인을 모른다: 실패하면 어느 단계였고 화면이 어땠는지 남긴다
    let step = "첫 화면";
    const describe = () =>
      page.evaluate(() => ({
        screen: document.body.dataset.screen,
        ready: document.documentElement.dataset.ready,
        visibility: document.visibilityState,
        time: document.getElementById("hud-time")?.textContent,
        pieces: document.getElementById("hud-pieces")?.textContent,
        dialogs: [...document.querySelectorAll("dialog[open]")].map(d => d.id),
        buttons: [...document.querySelectorAll("#pause .btn, #confirm .btn, #results .actions .btn, .replay-bar .btn")]
          .filter(b => b.checkVisibility({ visibilityProperty: true }))
          .map(b => b.textContent.trim()),
      }));
    try {
      await page.goto(url);
      assert.equal(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), true);

      /** 버튼이 화면 안에 다 보이고, 가운데를 누르면 그 버튼이 눌리는가 */
      const reachable = async (selector, scroll = false) => {
        const unreachable = [];
        for (const button of await page.locator(`${selector}:visible`).all()) {
          if (scroll) await button.scrollIntoViewIfNeeded();
          const problem = await button.evaluate(el => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            const inside = r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
            return inside && !!hit && el.contains(hit) ? null : el.textContent.trim() || el.getAttribute("aria-label");
          });
          if (problem) unreachable.push(problem);
        }
        return unreachable;
      };
      /** 글자가 한 줄을 넘게 꺾인 버튼 라벨 */
      const wrappedLabels = selector =>
        page.$$eval(selector, els =>
          els
            .filter(el => el.checkVisibility())
            .filter(el => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight) * 1.5)
            .map(el => el.textContent.trim())
        );

      step = "판 시작";
      await page.tap('[data-mode="sprint40"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      await page.tap('[data-touch="PAUSE"]');
      await page.waitForFunction(() => document.body.dataset.screen === "paused");
      assert.deepEqual(await reachable("#pause .btn"), [], `일시정지 버튼이 다 보인다 · ${where}`);

      step = "확인 대화상자";
      await page.tap('#pause [data-action="menu"]');
      assert.deepEqual(await reachable("#confirm .btn"), [], `확인 버튼이 다 보인다 · ${where}`);
      await page.tap('[data-confirm="cancel"]');
      await page.tap('#pause [data-action="resume"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      step = "판 끝내기";
      const hardDrop = page.locator('[data-touch="HARD"]');
      for (let i = 0; i < 40 && (await hardDrop.isVisible()); i++) {
        try {
          await hardDrop.tap({ timeout: 1000 });
        } catch (error) {
          if ((await page.evaluate(() => document.body.dataset.screen)) !== "results") throw error;
        }
      }
      await page.waitForFunction(() => document.body.dataset.screen === "results");
      assert.deepEqual(await reachable("#results .actions .btn"), [], `결과 버튼이 다 보인다 · ${where}`);
      assert.deepEqual(
        await wrappedLabels("#results .actions .btn-label"),
        [],
        `결과 버튼 글자가 꺾이지 않는다 · ${where}`
      );
      assert.equal(await page.locator("#results-stats").isVisible(), true, `결과 통계가 보인다 · ${where}`);

      step = "리플레이 열기";
      await page.goto(url);
      await tapHome(page, "#watch-last");
      await page.waitForFunction(() => document.body.dataset.screen === "replay");
      await page.waitForTimeout(100);
      step = "리플레이 검사";
      const board = await page.locator("#board").boundingBox();
      // 알아볼 수 있는지는 판(10칸) 폭으로 본다 — 옆 홀드·다음 칸 폭은 화면마다 다르다(휴대폰 세로 2칸, 5차 검수 G2).
      // 68px = 예전 기준(캔버스 110px, 16칸 중 10칸)과 같은 판 폭
      const cols = Math.round((board.width / board.height) * 22);
      const field = (board.width * 10) / cols;
      assert.ok(field >= 68 && board.height >= 150, `리플레이 판 ${field}×${board.height}(${cols}칸) · ${where}`);
      assert.deepEqual(await reachable(".replay-bar .btn", true), [], `리플레이 조작이 스크롤로 다 닿는다 · ${where}`);
      assert.deepEqual(errors, []);
    } catch (error) {
      const state = await describe().catch(String);
      throw new Error(`${where} · ${step}: ${JSON.stringify({ state, errors })}\n${error.message}`, { cause: error });
    }
    await context.close();
  }
});

test("처음 안내 줄에서 소리를 켜고 끌 수 있고, 설정의 효과음 크기와 같은 값이다", async () => {
  const { context, page, errors } = await openPage();
  const sound = page.locator("#welcome-sound");
  const volume = () => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:settings") ?? "{}").volume ?? 0);
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  assert.equal(await volume(), 0, "공용 PC를 생각해 기본은 꺼져 있다");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-pressed"), "true");
  assert.equal(await sound.textContent(), "소리 끄기");
  assert.ok((await volume()) > 0);
  await sound.click();
  assert.equal(await volume(), 0);
  assert.equal(await sound.textContent(), "소리 켜기");
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면 정리: 백업·리플레이 파일은 설정의 데이터 탭, 내 기록과 달리기는 기록 대화상자에서", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(({ replay, record }) => {
    localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [record] }));
    localStorage.setItem("tetrisharp:replay:best", JSON.stringify({ "sprint40|modern": [replay] }));
  }, fixture);
  // 기록 탭은 두 블록: 기록 · 다시 보기
  assert.equal(await page.locator('[data-panel="records"] .home-block').count(), 2);
  for (const gone of ["#export-backup", "#import-backup", "#open-replay", "#race-modes"])
    assert.equal(await page.locator(`#menu ${gone}`).count(), 0, `${gone}는 첫 화면에 없다`);

  // 데이터 탭: 첫 화면에서 열면 불러오기도 된다
  await page.click("#open-settings");
  await page.click('#settings .dialog-tabs [data-value="data"]');
  assert.equal(await page.locator("#import-backup").isEnabled(), true);
  assert.equal(await page.locator("#open-replay").isEnabled(), true);
  await page.keyboard.press("Escape");

  // 기록 대화상자에서 최고 기록과 달리기
  await clickHome(page, "#open-records");
  await page.click("#records-race");
  await page.waitForFunction(() => ["countdown", "play"].includes(document.body.dataset.screen));
  assert.equal(await visible(page, "race-panel"), true);

  // 게임 중에 연 설정에서는 불러오기를 끈다(판을 덮어쓰지 않게)
  await page.click("#open-settings");
  await page.click('#settings .dialog-tabs [data-value="data"]');
  assert.equal(await page.locator("#import-backup").isDisabled(), true);
  assert.equal(await page.locator("#export-backup").isEnabled(), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("키보드: 대화상자는 열면 안으로 포커스가 가고, Esc로 닫으면 연 버튼으로 돌아온다", async () => {
  const { context, page, errors } = await openPage();
  const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.mode || "");
  for (const [opener, id] of [
    ["open-settings", "settings"],
    ["open-help", "help"],
    ["open-practice", "practice"],
    ["open-puzzles", "puzzles"],
    ["open-records", "records"],
    ["open-achievements", "achievements"],
  ]) {
    await openHomeTab(page, `#${opener}`);
    await page.focus(`#${opener}`);
    await page.keyboard.press("Enter");
    // 몇몇 대화상자는 그린 다음 차례에 포커스를 옮긴다(느린 CI 기계에서는 바로 재면 아직 밖에 있다)
    await page
      .waitForFunction(d => document.getElementById(d).contains(document.activeElement), id, { timeout: 3000 })
      .catch(async () => assert.fail(`${id} 열기: 포커스 ${await active()}`));
    await page.keyboard.press("Escape");
    await page
      .waitForFunction(o => document.activeElement?.id === o, opener, { timeout: 3000 })
      .catch(async () => assert.fail(`${id} 닫기: 포커스 ${await active()}`));
    assert.equal(await active(), opener);
  }
  // 설정에서 값을 바꿔 다시 그려도 포커스는 같은 조작에 남는다
  await page.focus("#open-settings");
  await page.keyboard.press("Enter");
  await page.focus('#set-handling-preset [data-value="relaxed"]');
  await page.keyboard.press("Enter");
  assert.equal(
    await page.evaluate(() => document.activeElement?.matches('#set-handling-preset [data-value="relaxed"]')),
    true
  );
  assert.deepEqual(errors, []);
  await context.close();
});

test("첫 화면 로고: 여섯 번은 아무 일 없고, 3초 안에 일곱 번이면 숨은 테마·업적이 열린다", async () => {
  const { context, page, errors } = await openPage();
  try {
    const tap = async n => {
      for (let i = 0; i < n; i++) await page.click("#go-home");
    };
    const themeChips = () => page.locator("#set-theme button").count();
    await tap(6);
    assert.equal(await text(page, "menu-notice"), "", "여섯 번은 조용하다");
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
    assert.equal(await themeChips(), 20, "아직 숨어 있다");
    await page.click("#settings-close");

    await page.waitForTimeout(3100); // 앞의 여섯 번은 3초가 지나 사라진다
    await tap(6);
    assert.equal(await text(page, "menu-notice"), "");
    await tap(1);
    assert.equal(await text(page, "menu-notice"), "무언가 열렸어요");
    // 휴대폰에서도 바로 보이게 머리글에서 반응한다(로고 애니메이션 + 가운데 한 줄)
    assert.equal(await text(page, "session-title"), "무언가 열렸어요");
    assert.match((await page.locator("#go-home").getAttribute("class")) ?? "", /is-found/);
    assert.equal(await page.locator("#go-home").textContent(), "Tetri#", "로고 글자는 그대로");
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:settings") || "{}").visual?.theme),
      "sharp"
    );
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
    assert.equal(await themeChips(), 21);
    assert.equal(await page.locator('#set-theme [data-value="sharp"]').getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".theme-stage-name").textContent(), "샤프");
    await page.click("#settings-close");

    await clickHome(page, "#open-achievements");
    assert.match(await page.locator('[data-achievement="secret-sharp"]').textContent(), /샵을 찾았다/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("첫 화면은 바로 시작할 모드를 먼저 보여 주고 다른 모드는 키보드로 펼칠 수 있다", async () => {
  const { context, page } = await openPage(null, undefined, {
    viewport: { width: 320, height: 568 },
    locale: "en-US",
    hasTouch: true,
  });
  try {
    assert.deepEqual(
      await page.locator("#mode-list [data-mode]").evaluateAll(rows => rows.map(row => row.dataset.mode)),
      ["sprint40", "endless", "versus"]
    );
    assert.equal(await page.locator("#more-modes").getAttribute("open"), null);
    assert.equal(await page.locator('#more-mode-list [data-mode="ultra"]').isVisible(), false);
    assert.equal(await page.locator('#mode-list [data-mode="time-shift-1"]').count(), 0);
    // 시간차는 플레이 모드 목록이 아니라 퍼즐·연습 탭에 둔다
    assert.equal(
      await page.locator("#open-time-shift").evaluate(el => el.closest(".home-panel")?.getAttribute("data-panel")),
      "learn"
    );
    assert.equal(await page.locator("#open-puzzles, #open-daily-puzzle, #open-time-shift").count(), 3);
    assert.deepEqual(await page.evaluate(auditInPage), []);
    // 순서는 오늘 → 규칙 → 모드(설계 §3.2)라 아주 작은 화면에서는 모드가 첫 화면 아래다. 처음 포커스는 Sprint라 Enter로 바로 시작한다
    const sprint = await page.locator('#mode-list [data-mode="sprint40"]').boundingBox();
    const rules = await page.locator(".rule-card").boundingBox();
    assert.ok(rules.y + rules.height <= sprint.y, "규칙은 영향을 주는 모드 목록 위");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-mode")), "sprint40");
    await page.locator("#more-modes-toggle").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator('#more-mode-list [data-mode="ultra"]').isVisible(), true);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator('#more-mode-list [data-mode="ultra"]').isVisible(), false);
  } finally {
    await context.close();
  }
});

test("뒤로가기: 게임·대화상자에서는 페이지를 떠나지 않고 앱 안에서 한 단계씩 물러난다", async () => {
  for (const options of [{}, { viewport: { width: 390, height: 844 }, hasTouch: true }]) {
    const { context, page, errors } = await openPage(
      () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
      undefined,
      options
    );
    const back = () => page.evaluate(() => history.back());
    const screen = value =>
      page.waitForFunction(v => document.body.dataset.screen === v, value, { polling: 25, timeout: 3000 });
    const guard = value =>
      page.waitForFunction(v => (history.state?.tetriSharpBack === true) === v, value, { polling: 25, timeout: 3000 });
    try {
      const url = page.url();
      await guard(false);
      // 플레이 → 일시정지 → 목록으로 갈지 묻기(뒤로가기로는 판을 잃지 않는다) → 취소 → 다시 묻기 → 확인
      await startMode(page, "sprint40");
      await guard(true);
      await back();
      await screen("paused");
      await back();
      await page.locator("#confirm").waitFor({ state: "visible" });
      await back();
      await page.locator("#confirm").waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.body.dataset.screen), "paused");
      await back();
      await page.locator("#confirm").waitFor({ state: "visible" });
      await page.locator('#confirm [data-confirm="ok"]').click();
      await screen("menu");
      // 첫 화면으로 돌아오면 칸을 치워, 다음 뒤로가기는 원래대로 페이지를 떠난다
      await guard(false);

      // 결과 화면 → 목록 → 목록 닫기
      await clickHome(page, '[data-mode="time-shift-1"]');
      await guard(true);
      await back();
      await page.waitForFunction(() => !document.getElementById("time-shift-stages")?.open, null, { polling: 25 });
      await guard(false);
      await clickHome(page, '[data-mode="time-shift-1"]');
      await page.locator('[data-time-shift-stage="time-shift-1"]').click();
      await screen("play");
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press("Space");
        await page.waitForTimeout(80);
      }
      await screen("results");
      await back();
      await screen("menu");
      await page.locator("#time-shift-stages[open]").waitFor();
      await guard(true);
      await back();
      await page.waitForFunction(() => !document.getElementById("time-shift-stages")?.open, null, { polling: 25 });
      await guard(false);
      assert.equal(page.url(), url, "페이지를 떠나지 않았다");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
