// 터치 버튼 배치(설정의 크기·좌우 바꾸기·미리보기): 판과 설정에 반영, 누르는 크기, 네 화면 크기의 넘침·겹침, 터치 스크롤.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browser, url, openPage, clickHome } from "../helpers/app-harness.mjs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";

const SIZES = ["small", "normal", "large"];
const PHONE = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true };
const PHONE_LANDSCAPE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };

const open = (settings, options = PHONE) =>
  openPage(
    stored => {
      // 새로고침 뒤에는 화면에서 바꿔 저장한 값을 그대로 둔다
      if (!localStorage.getItem("tetrisharp:settings"))
        localStorage.setItem("tetrisharp:settings", JSON.stringify(stored));
    },
    { access: { countdown: "off" }, ...settings },
    options
  );
const screenIs = (page, name) => page.waitForFunction(n => document.body.dataset.screen === n, name);
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:settings")));

/** 판의 터치 버튼(보이는 것)과 보드, 페이지 크기 */
const measure = page =>
  page.evaluate(() => {
    const box = el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
    };
    return {
      board: box(document.querySelector("#board")),
      page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      view: [innerWidth, innerHeight],
      keys: Object.fromEntries(
        [...document.querySelectorAll("#touchpad button")]
          .filter(b => b.checkVisibility())
          .map(b => [b.dataset.touch, box(b)])
      ),
    };
  });

/** 누르는 곳 44px 이상 · 화면 안 · 서로 겹치지 않음 · 화살표와 회전의 순서 · 좌우 */
const assertPad = (m, swapped, where) => {
  const keys = Object.entries(m.keys);
  assert.ok(keys.length >= 10, `${where}: 버튼 ${keys.length}개`);
  for (const [id, k] of keys) {
    assert.ok(k.width >= 43.9 && k.height >= 43.9, `${where}: ${id} ${k.width}×${k.height}`);
    assert.ok(k.x >= 0 && k.y >= 0 && k.right <= m.view[0] + 0.5 && k.bottom <= m.view[1] + 0.5, `${where}: ${id} 밖`);
    const b = m.board;
    assert.ok(k.right <= b.x + 0.5 || k.x >= b.right - 0.5 || k.y >= b.bottom - 0.5, `${where}: ${id} 보드와 겹침`);
    for (const [other, o] of keys)
      if (other > id)
        assert.ok(
          k.right <= o.x + 0.5 || o.right <= k.x + 0.5 || k.bottom <= o.y + 0.5 || o.bottom <= k.y + 0.5,
          `${where}: ${id} × ${other} 겹침`
        );
  }
  assert.ok(m.page[0] <= m.view[0] && m.page[1] <= m.view[1], `${where}: 화면 넘침 ${m.page}`);
  const { LEFT, SOFT, RIGHT, CCW, CW, HARD } = m.keys;
  assert.ok(LEFT.x < SOFT.x && SOFT.x < RIGHT.x && CCW.x < CW.x, `${where}: 좌우·회전의 순서`);
  if (swapped) assert.ok(HARD.x < LEFT.x && CCW.x < LEFT.x && RIGHT.right > m.view[0] / 2, `${where}: 이동이 오른쪽`);
  else assert.ok(LEFT.x < HARD.x && LEFT.x < CCW.x && LEFT.x < m.view[0] / 4, `${where}: 이동이 왼쪽`);
};

/** 설정의 조작 탭에서 크기·좌우를 고른다(이미 열려 있어야 한다) */
/** 배치 설정의 세 줄(크기 · 좌우 · 미리보기) */
const layoutRows = page =>
  page.locator("#settings .field-row", { has: page.locator("#set-touch-size, #set-touch-swap, #set-touch-preview") });
const pick = async (page, size, swapped) => {
  await page.locator(`#set-touch-size [data-value="${size}"]`).click();
  await page.locator("#set-touch-swap").setChecked(swapped);
};
const openSettingsFromPause = async page => {
  await page.locator("#pause-settings").click();
  await page.locator("#settings[open]").waitFor();
};
const pause = async page => {
  await page.locator('[data-touch="PAUSE"]').tap();
  await screenIs(page, "paused");
};
const resume = async page => {
  await page.locator('#pause [data-action="resume"]').click();
  await screenIs(page, "play");
};

test("일시정지 중 설정에서 바꾸면 판에 바로 반영되고, 저장돼 다시 열어도 남는다", async () => {
  const { context, page, errors } = await open({});
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "play");
  const before = await measure(page);
  assert.equal(before.keys.HARD.height, 56);
  await pause(page);
  const boardHeight = async () => (await page.locator("#board").boundingBox()).height;
  const pausedHeight = await boardHeight();
  await openSettingsFromPause(page);
  assert.equal(await page.locator('#set-touch-size [data-value="normal"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#set-touch-swap").isChecked(), false);
  await pick(page, "large", true);
  assert.ok((await boardHeight()) < pausedHeight, "설정을 닫기 전에 판이 줄어든다");
  await page.keyboard.press("Escape");
  await resume(page);
  const after = await measure(page);
  assert.equal(after.keys.HARD.height, 66);
  assert.ok(after.board.height >= 320, `크게의 보드 ${after.board.height}`);
  assertPad(after, true, "바꾼 뒤");
  const stored = await saved(page);
  assert.deepEqual([stored.touchSize, stored.touchSwap], ["large", true]);

  // 바꾼 자리의 버튼이 같은 동작을 한다
  await page.locator('[data-touch="HARD"]').tap();
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1");

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await page.locator("body").getAttribute("data-touch-size"), "large");
  assert.equal(await page.locator("body.touch-swap").count(), 1);
  // 설정 초기화는 기본값으로
  await page.locator("#open-settings").click();
  await page.locator("#settings-reset").click();
  await page.locator("#settings-reset").click();
  const reset = await saved(page);
  assert.deepEqual([reset.touchSize, reset.touchSwap], ["normal", false]);
  assert.equal(await page.locator("body.touch-swap").count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("몰아 지우기·생존전: 여섯째 칸은 회전·드롭 쪽 끝에 있고 좌우를 바꾸면 따라간다", async () => {
  for (const [options, label] of [
    [PHONE, "세로"],
    [PHONE_LANDSCAPE, "가로"],
  ]) {
    for (const mode of ["burst", "melee"]) {
      for (const swapped of [false, true]) {
        const { context, page, errors } = await open({ touchSwap: swapped, touchSize: "small" }, options);
        if (mode === "melee") {
          await clickHomeMode(page, "versus");
          await page.click('#versus [data-value="melee"]');
          await page.click('#versus [data-level="hard"]');
        } else await clickHomeMode(page, mode);
        await screenIs(page, "play");
        const m = await measure(page);
        const where = `${label} ${mode} ${swapped}`;
        assertPad(m, swapped, where);
        const extra = m.keys[mode === "burst" ? "BURST" : "TARGET"];
        if (label === "세로") assert.equal(extra.x < m.keys.CCW.x, swapped, where);
        else assert.equal(extra.x < m.board.x, swapped, where);
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
  }
});

// 네 화면 크기 × ko·en × 기본 글꼴·DejaVu Sans에서 크기 셋 × 좌우 둘을 화면의 설정으로 바꿔 가며 설정과 판을 검수한다
for (const [width, height, touch] of [
  [360, 640, true],
  [390, 844, true],
  [844, 390, true],
  [1440, 900, false],
]) {
  test(`배치 여섯 가지: 설정과 판에 넘침·잘림·겹침이 없다 (${width}×${height})`, { timeout: 240000 }, async () => {
    for (const locale of ["ko-KR", "en-US"]) {
      for (const font of [null, "DejaVu Sans"]) {
        const where = `${width}×${height} ${locale} ${font ?? "기본 글꼴"}`;
        const { context, page, errors } = await openPage(
          () =>
            localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" }, touch: "on" })),
          undefined,
          { locale, viewport: { width, height }, hasTouch: touch, isMobile: touch }
        );
        if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
        const audit = async label => assert.deepEqual(await page.evaluate(auditInPage), [], `${where} ${label}`);
        await clickHome(page, '[data-mode="sprint40"]');
        await screenIs(page, "play");
        const boards = {};
        for (const size of SIZES) {
          for (const swapped of [false, true]) {
            const label = `${size} ${swapped ? "바꿈" : "기본"}`;
            await page.locator('[data-touch="PAUSE"]').click();
            await screenIs(page, "paused");
            if (await page.locator("#pause-settings").isVisible()) await openSettingsFromPause(page);
            else await page.locator("#open-settings").click();
            const heights = () => layoutRows(page).evaluateAll(els => els.map(el => el.getBoundingClientRect().height));
            const beforeHeights = await heights();
            await pick(page, size, swapped);
            assert.deepEqual(await heights(), beforeHeights, `${where} ${label}: 줄 높이가 그대로`);
            await page.locator("#set-touch-preview").scrollIntoViewIfNeeded();
            await audit(`${label} 설정`);
            // 미리보기도 같은 좌우·순서
            const x = id =>
              page.locator(`#set-touch-preview [data-pad="${id}"]`).evaluate(el => el.getBoundingClientRect().x);
            assert.equal((await x("LEFT")) > (await x("CCW")), swapped, `${where} ${label}: 미리보기 좌우`);
            assert.ok((await x("LEFT")) < (await x("RIGHT")), `${where} ${label}: 미리보기 화살표 순서`);
            await page.keyboard.press("Escape");
            await resume(page);
            const m = await measure(page);
            assertPad(m, swapped, `${where} ${label}`);
            await audit(`${label} 판`);
            boards[size] = m.board.height;
          }
        }
        assert.ok(boards.small >= boards.normal && boards.normal >= boards.large, `${where} ${JSON.stringify(boards)}`);
        // 크게에서도 보드는 보통의 90% 이상
        assert.ok(boards.large >= boards.normal * 0.9, `${where} ${JSON.stringify(boards)}`);
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
  });
}

test("버튼이 안 보이거나 제스처 방식이면 자리는 그대로 두고 끈다", async () => {
  const { context, page, errors } = await open({}, PHONE);
  const size = page.locator('#set-touch-size [data-value="large"]');
  const swap = page.locator("#set-touch-swap");
  const rows = layoutRows(page);
  // 위의 설정 줄은 설명 길이가 달라 밀릴 수 있으므로, 세 줄의 높이와 서로의 자리를 본다
  const layout = () => rows.evaluateAll(els => els.map(el => el.getBoundingClientRect().height));
  await page.tap("#open-settings");
  assert.equal(await size.isEnabled(), true);
  assert.equal(await swap.isEnabled(), true);
  const enabled = await layout();
  await size.tap();
  for (const [selector, reason] of [
    ['#set-touch [data-value="off"]', /터치 버튼이 보일 때/],
    ['#set-touch-mode [data-value="gestures"]', /‘버튼’에서/],
  ]) {
    await page.tap(selector);
    assert.equal(await size.isDisabled(), true, selector);
    assert.equal(await swap.isDisabled(), true, selector);
    assert.match(await rows.first().innerText(), reason);
    assert.equal(await size.getAttribute("aria-pressed"), "true", "고른 값은 남는다");
    assert.equal(await page.locator("#set-touch-preview").isVisible(), true);
    assert.deepEqual(await layout(), enabled, `${selector}: 자리가 그대로`);
  }
  assert.deepEqual(errors, []);
  await context.close();

  // 마우스 화면의 "자동": 버튼이 안 보인다
  const desktop = await open({}, { viewport: { width: 1280, height: 900 } });
  await desktop.page.click("#open-settings");
  assert.equal(await desktop.page.locator("#set-touch-swap").isDisabled(), true);
  await desktop.page.click('#set-touch [data-value="on"]');
  assert.equal(await desktop.page.locator("#set-touch-swap").isEnabled(), true);
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();
});

test("터치: 배치 항목 위에서 세로로 쓸어 넘기면 스크롤만 되고 값은 그대로다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", ...PHONE });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const cdp = await context.newCDPSession(page);
    await page.tap("#open-settings");
    const body = page.locator("#settings .dialog-body");
    for (const selector of [
      '#set-touch-size [data-value="large"]',
      '#set-touch-size [data-value="small"]',
      "#set-touch-swap",
      "#set-touch-preview",
    ]) {
      const target = page.locator(selector);
      await target.evaluate(el => el.scrollIntoView({ block: "center" }));
      const box = await target.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const before = await body.evaluate(el => el.scrollTop);
      // 관성 스크롤 중에 시작한 터치는 스크롤을 멈추는 데 쓰인다. 이 스와이프의 scrollend까지 기다린다.
      await body.evaluate(el => {
        delete el.dataset.swipeEnded;
        const ended = () => (el.dataset.swipeEnded = "true");
        el.addEventListener("touchstart", () => el.addEventListener("scrollend", ended, { once: true }), {
          once: true,
        });
      });
      const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", [{ x, y }]);
      for (let i = 1; i <= 8; i++) await touch("touchMove", [{ x, y: y - (120 * i) / 8 }]);
      await touch("touchEnd", []);
      await page.locator("#settings .dialog-body[data-swipe-ended]").waitFor();
      assert.ok((await body.evaluate(el => el.scrollTop)) > before, `${selector}: 스크롤`);
      assert.equal(await page.locator('#set-touch-size [data-value="normal"]').getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#set-touch-swap").isChecked(), false, selector);
    }
    // 두드리면 바뀐다(터치가 실제로 닿는 자리인지)
    await page.locator("#set-touch-swap").tap();
    assert.equal(await page.locator("#set-touch-swap").isChecked(), true);
    assert.equal(await page.locator("#set-touch-swap").evaluate(el => el === document.activeElement), true);
  } finally {
    await context.close();
  }
});
