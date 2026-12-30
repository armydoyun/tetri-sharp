// 모드 안내 창: 첫 화면·일시정지에서 열기, 펼치기, 키보드·게임패드·터치, 네 화면 크기의 배치
import { test } from "node:test";
import assert from "node:assert/strict";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { browser, clickHome, openPage, tapHome, url } from "../helpers/app-harness.mjs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";

const openGuides = page => page.$$eval("#mode-guide details[open]", els => els.map(e => e.dataset.guide));
const focusedId = page => page.evaluate(() => document.activeElement?.id);
const focusedGuide = page => page.evaluate(() => document.activeElement?.closest("#mode-guide details")?.dataset.guide);
const screen = page => page.evaluate(() => document.body.dataset.screen);
const isOpen = page => page.evaluate(() => document.querySelector("#mode-guide").open);

const pauseIn = async (page, mode, press = clickHomeMode) => {
  await press(page, mode);
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, { timeout: 8000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#pause-guide", { state: "visible" });
};

test("모드 안내: 첫 화면에서 키보드로 열고 펼치고 닫으면 포커스가 돌아온다", async () => {
  const { context, page, errors } = await openPage();
  try {
    await clickHome(page, "#open-mode-guide");
    assert.ok(await isOpen(page));
    assert.deepEqual(await openGuides(page), []);
    assert.equal(await focusedGuide(page), "sprint");
    assert.deepEqual(await page.locator("#mode-guide h3").allTextContents(), ["기본", "도전", "대전", "연습과 퍼즐"]);
    await page.keyboard.press("Enter");
    assert.deepEqual(await openGuides(page), ["sprint"]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    assert.deepEqual(await openGuides(page), ["sprint", "marathon"]);
    await page.keyboard.press("Space");
    assert.deepEqual(await openGuides(page), ["sprint"]);
    await page.keyboard.press("Escape");
    assert.equal(await isOpen(page), false);
    assert.equal(await focusedId(page), "open-mode-guide");
    // 다시 열면 모두 접혀 있다
    await page.click("#open-mode-guide");
    assert.deepEqual(await openGuides(page), []);
    await page.click("#mode-guide-close");
    assert.equal(await focusedId(page), "open-mode-guide");
    // 도움말에는 모드 설명이 없다
    await page.click("#open-help");
    assert.equal(await page.locator("#help [data-guide], #help .disclosure").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("모드 안내: 일시정지의 '이 모드 설명'은 그 모드를 펼쳐 열고, 닫으면 일시정지로 돌아온다", async () => {
  const { context, page, errors } = await openPage();
  try {
    await pauseIn(page, "burst");
    await page.click("#pause-guide");
    assert.deepEqual(await openGuides(page), ["burst"]);
    assert.equal(await focusedGuide(page), "burst");
    const body = page.locator('#mode-guide [data-guide="burst"]');
    assert.match(await body.textContent(), /V 키로 발동해요\./);
    assert.match(await body.textContent(), /4줄 1,000점, 8줄 3,600점, 12줄 7,800점/);
    const [top, view] = await Promise.all([body.boundingBox(), page.locator("#mode-guide .dialog-body").boundingBox()]);
    assert.ok(Math.abs(top.y - view.y) < 2 || top.y + top.height <= view.y + view.height + 1, "그 항목이 보인다");
    await page.keyboard.press("Escape");
    assert.equal(await isOpen(page), false);
    assert.equal(await screen(page), "paused");
    assert.equal(await focusedId(page), "pause-guide");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("모드 안내: 게임패드로 열고 옮겨 다니고 펼치고 닫는다", async () => {
  const { context, page, errors } = await openPage(() => {
    const pad = { index: 0, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0] };
    window.__pad = pad;
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
  });
  const press = async button => {
    for (const pressed of [true, false]) {
      await page.evaluate(([i, down]) => (window.__pad.buttons[i].pressed = down), [button, pressed]);
      await page.waitForTimeout(60);
    }
  };
  try {
    await page.locator("#open-mode-guide").focus();
    await press(0);
    assert.ok(await isOpen(page));
    assert.equal(await focusedGuide(page), "sprint");
    await press(13);
    assert.equal(await focusedGuide(page), "marathon");
    await press(0);
    assert.deepEqual(await openGuides(page), ["marathon"]);
    await press(0);
    assert.deepEqual(await openGuides(page), []);
    // 위로 끝까지 가면 닫기 단추
    await press(12);
    await press(12);
    await press(12);
    assert.equal(await focusedId(page), "mode-guide-close");
    await press(0);
    assert.equal(await isOpen(page), false);
    assert.equal(await focusedId(page), "open-mode-guide");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("모드 안내: 터치에서 세로로 밀면 스크롤만 되고 항목이 펼쳐지지 않는다", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await tapHome(page, "#open-mode-guide");
    const cdp = await context.newCDPSession(page);
    const box = await page.locator('#mode-guide [data-guide="master"] > summary').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 12 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(() => document.querySelector("#mode-guide .dialog-body").scrollTop > 30);
    assert.deepEqual(await openGuides(page), []);
    await page.waitForTimeout(400); // 밀던 스크롤이 멈춘 뒤에 누른다
    await page.tap('#mode-guide [data-guide="master"] > summary');
    assert.deepEqual(await openGuides(page), ["master"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const [width, height] of [
  [360, 640],
  [568, 320],
  [390, 844],
  [844, 390],
  [1440, 900],
]) {
  test(`모드 안내 배치: 넘침·잘림·겹침 없음 (${width}×${height})`, { timeout: 120000 }, async () => {
    const touch = width < 900;
    const problems = [];
    for (const locale of ["ko-KR", "en-US"]) {
      const context = await browser.newContext({ locale, viewport: { width, height }, hasTouch: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(url);
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      const check = async where => {
        for (const font of ["", ':root { --font-ui: "DejaVu Sans"; }']) {
          const style = font ? await page.addStyleTag({ content: font }) : null;
          await page.waitForTimeout(50);
          const found = await page.evaluate(auditInPage);
          problems.push(...found.map(p => `${locale} ${font ? "DejaVu" : "기본"} ${where}: ${p}`));
          await style?.evaluate(el => el.remove());
        }
      };
      await check("첫 화면");
      await clickHome(page, "#open-mode-guide");
      await check("접은 목록");
      await page.$$eval("#mode-guide details", els => els.forEach(d => (d.open = true)));
      for (const at of [0, 0.5, 1]) {
        await page.$eval(
          "#mode-guide .dialog-body",
          (el, r) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * r),
          at
        );
        await check(`모두 펼침 ${at}`);
      }
      await page.keyboard.press("Escape");
      await pauseIn(page, "sprint40");
      await check("일시정지 카드");
      await page.click("#pause-guide");
      await check("일시정지에서 연 안내");
      assert.deepEqual(errors, []);
      await context.close();
    }
    assert.deepEqual(problems, []);
  });
}
