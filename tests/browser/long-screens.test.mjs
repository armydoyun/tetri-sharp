// 긴 화면과 편집기(docs/REDESIGN_BLUEPRINT.md §3.5): 좁은 화면의 전체 화면 대화상자, 업적 묶음 탭, 좁은 화면의 편집기 탭.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openPage, clickHome, pickTemplate } from "../helpers/app-harness.mjs";

/** 처음 안내를 닫고 연다 */
const open = async (viewport, options = {}) => {
  const session = await openPage(null, undefined, { viewport, ...options });
  await session.page.click("#welcome-close");
  return session;
};
const touch = (width, height) => [
  { width, height },
  { hasTouch: true, isMobile: true },
];

const rect = (page, selector) =>
  page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  });
/** 판이 스크롤 없이 몸통과 화면 안에 다 보이는가 */
const boardInFirstScreen = async page => {
  const board = await rect(page, ".puzzle-editor-board");
  const body = await rect(page, "#puzzles > .dialog-body");
  const height = page.viewportSize().height;
  assert.ok(board.height > 100, `판 높이 ${board.height}`);
  assert.ok(board.top >= body.top - 0.5, `판 위 ${board.top} < 몸통 ${body.top}`);
  assert.ok(board.bottom <= Math.min(body.bottom, height) + 0.5, `판 아래 ${board.bottom} > 몸통 ${body.bottom}`);
};
const openEditor = async page => {
  await clickHome(page, "#open-puzzles");
  await page.click("#puzzle-create");
};
const tab = (page, name) => page.click(`#puzzle-editor-tab [data-value="${name}"]`);
const shown = (page, selector) => page.locator(selector).isVisible();

test("좁은 편집기: 360×640·844×390에서 열면 판이 첫 화면에 다 보이고, 탭을 바꿔도 편집·되돌리기·알림이 남는다", async () => {
  for (const size of [touch(360, 640), touch(844, 390)]) {
    const { context, page, errors } = await open(size[0], size[1]);
    await openEditor(page);
    assert.equal(await page.locator("#puzzle-editor-tab [data-value=board]").getAttribute("aria-pressed"), "true");
    await boardInFirstScreen(page);
    // 시험 플레이 · 링크 복사 · 닫기는 한 줄
    const tops = await Promise.all(
      ["#puzzle-trial", "#puzzle-copy", "#puzzle-editor-close"].map(async id => (await rect(page, id)).top)
    );
    assert.equal(new Set(tops.map(Math.round)).size, 1, `발 버튼 줄 ${tops}`);

    await page.locator('[data-cell="190"]').tap();
    await pickTemplate(page, "t-slot");
    await page.waitForSelector('#puzzle-status[data-tone="ok"]');
    const cells = await page.locator('[data-cell][aria-pressed="true"]').count();
    assert.ok(cells > 1);
    const tabTop = (await rect(page, "#puzzle-editor-tab")).top;

    await tab(page, "pieces");
    assert.equal(await shown(page, ".puzzle-editor-board"), false);
    await page.locator('.puzzle-piece-add[data-piece="I"]').tap();
    assert.equal(await page.locator(".puzzle-seq-chip").count(), 2);
    assert.equal(await shown(page, "#puzzle-status"), true, "확인 결과는 피스 탭에서도 보인다");

    await tab(page, "info");
    await page.fill("#puzzle-title", "탭 시험");
    assert.equal(await shown(page, "#puzzle-status"), true, "확인 결과는 정보 탭에서도 보인다");
    assert.equal((await rect(page, "#puzzle-editor-tab")).top, tabTop, "탭 줄은 움직이지 않는다");

    await tab(page, "board");
    assert.equal(await page.locator('[data-cell][aria-pressed="true"]').count(), cells);
    await boardInFirstScreen(page);
    await page.locator("#puzzle-undo").tap(); // 이름 → 피스 넣기 순으로 되돌린다
    await page.locator("#puzzle-undo").tap();
    await tab(page, "pieces");
    assert.equal(await page.locator(".puzzle-seq-chip").count(), 1);
    await tab(page, "info");
    assert.equal(await page.inputValue("#puzzle-title"), "");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("편집기: 넓은 화면은 두 칸 그대로이고, 화면을 좁혔다 넓혀도 편집과 포커스가 남는다", async () => {
  const { context, page, errors } = await open({ width: 1280, height: 900 });
  await openEditor(page);
  await pickTemplate(page, "t-slot");
  assert.equal(await shown(page, "#puzzle-editor-tab"), false);
  const [canvas, side] = await Promise.all([".puzzle-editor-canvas", ".puzzle-editor-side"].map(s => rect(page, s)));
  assert.ok(side.left >= canvas.right, "판 옆에 피스");

  await page.focus('[data-cell="160"]');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#puzzle-editor-tab").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-cell")), "160");
  await tab(page, "pieces");
  assert.equal(await shown(page, ".puzzle-seq-chip"), true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("#puzzle-editor-tab").waitFor({ state: "hidden" });
  assert.equal(await shown(page, ".puzzle-editor-board"), true);
  assert.equal(await shown(page, "#puzzle-status"), true);
  assert.equal(await page.locator(".puzzle-editor-check #puzzle-status").count(), 1, "상태 줄은 확인 칸으로 돌아온다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("업적: 묶음이 탭이라 고른 묶음만 보이고, 다시 열면 그 탭이다", async () => {
  const { context, page, errors } = await open(...touch(360, 640));
  await clickHome(page, "#open-achievements");
  const tabs = page.locator("#achievements .dialog-tabs [data-value]");
  assert.deepEqual(await tabs.allInnerTexts(), ["플레이", "모드", "CPU 대전", "퍼즐", "누적"]);
  let total = 0;
  for (const name of ["play", "modes", "cpu", "puzzle", "total"]) {
    await page.click(`#achievements [data-value="${name}"]`);
    assert.equal(await page.locator("#achievements .achievement-group:visible").count(), 1);
    assert.equal(await page.locator("#achievements .achievement-group:visible").getAttribute("data-group"), name);
    total += await page.locator("#achievements .achievement:visible").count();
  }
  assert.equal(total, 36);
  await page.keyboard.press("Escape");
  await clickHome(page, "#open-achievements");
  assert.equal(await page.locator('#achievements [data-value="total"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  await context.close();
});

/** 대화상자가 화면 전체를 덮는가 */
const fillsScreen = async (page, id) => {
  const r = await rect(page, `#${id}`);
  const { width, height } = page.viewportSize();
  // 데스크톱에서는 늘 비워 두는 스크롤바 자리(base.css, 16px 안)만큼 좁다
  return r.left === 0 && r.top === 0 && r.width >= width - 16 && r.height === height;
};

const DIALOGS = [
  ["puzzles", "#open-puzzles"],
  ["achievements", "#open-achievements"],
  ["records", "#open-records"],
];

test("긴 대화상자: 좁으면 전체 화면, 넓으면 창이고, 제목·닫기는 스크롤해도 보이며 Esc·뒤로가기로 닫으면 연 조작으로 돌아온다", async () => {
  for (const [[viewport, options], full] of [
    [[{ width: 1440, height: 900 }], false],
    [[{ width: 681, height: 900 }], false],
    [touch(390, 844), true],
    [touch(844, 390), true],
  ]) {
    const { context, page, errors } = await open(viewport, options);
    for (const [id, opener] of DIALOGS) {
      const at = `${id} ${viewport.width}×${viewport.height}`;
      await clickHome(page, opener);
      assert.equal(await fillsScreen(page, id), full, `${at} 전체 화면`);
      // 내용은 늘어지지 않는다
      const widths = await page
        .locator(`#${id} > .dialog-body > *`)
        .evaluateAll(children => children.map(child => child.getBoundingClientRect().width));
      assert.ok(Math.max(...widths) <= 800, `${at} 내용 폭 ${widths}`);
      await page.locator(`#${id} > .dialog-body`).evaluate(el => (el.scrollTop = el.scrollHeight));
      const close = await rect(page, `#${id} .dialog-head .btn`);
      assert.ok(close.top >= 0 && close.bottom <= viewport.height, `${at} 닫기가 보인다`);

      await page.keyboard.press("Escape");
      await page.waitForFunction(sel => document.activeElement?.matches(sel), opener);
      await clickHome(page, opener);
      await page.goBack();
      await page.locator(`#${id}`).waitFor({ state: "hidden" });
      await page.waitForFunction(sel => document.activeElement?.matches(sel), opener);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("업적 창: 묶음 탭을 바꿔도 창의 크기와 닫기·탭 위치가 그대로다", async () => {
  for (const viewport of [
    { width: 681, height: 900 },
    { width: 1440, height: 900 },
  ]) {
    const { context, page, errors } = await open(viewport);
    await clickHome(page, "#open-achievements");
    const layout = () =>
      Promise.all(
        ["", " .dialog-head .btn", " .dialog-tabs", " .dialog-tabs [data-value=play]"].map(part =>
          rect(page, `#achievements${part}`)
        )
      );
    const first = await layout();
    for (const name of ["modes", "cpu", "puzzle", "total", "play"]) {
      await page.click(`#achievements [data-value="${name}"]`);
      assert.deepEqual(await layout(), first, `${viewport.width} ${name}`);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("설정도 좁은 화면에서만 전체 화면이다", async () => {
  for (const [size, full] of [
    [[{ width: 1280, height: 900 }], false],
    [[{ width: 768, height: 1024 }], false],
    [[{ width: 681, height: 900 }], false],
    [[{ width: 680, height: 900 }], true],
    [touch(390, 844), true],
    [touch(844, 390), true],
  ]) {
    const { context, page } = await open(...size);
    await page.click("#open-settings");
    assert.equal(await fillsScreen(page, "settings"), full, JSON.stringify(page.viewportSize()));
    await context.close();
  }
});

test("퍼즐 목록: 다시 열면 보던 위치와 단계에 있다", async () => {
  const { context, page, errors } = await open(...touch(390, 844));
  await clickHome(page, "#open-puzzles");
  const body = page.locator("#puzzles > .dialog-body");
  await page.locator('[data-puzzle="40"]').focus();
  const scroll = await body.evaluate(el => el.scrollTop);
  assert.ok(scroll > 200, `스크롤 ${scroll}`);
  await page.keyboard.press("Escape");
  await clickHome(page, "#open-puzzles");
  assert.equal(await body.evaluate(el => el.scrollTop), scroll);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-puzzle")), "40");

  // 탭을 다녀와도 기본 퍼즐의 위치가 남는다
  await page.click('#puzzles [data-value="mine"]');
  await page.click('#puzzles [data-value="stages"]');
  assert.equal(await body.evaluate(el => el.scrollTop), scroll);
  // 편집기를 거쳐도 같다
  await page.click("#puzzle-create");
  await page.keyboard.press("Escape");
  await clickHome(page, "#open-puzzles");
  assert.equal(await body.evaluate(el => el.scrollTop), scroll);
  assert.deepEqual(errors, []);
  await context.close();
});

test("좁은 편집기 피스 탭: 세로 스와이프는 스크롤만 하고, 뒤이은 탭과 탭 전환에도 스크롤이 남는다", async () => {
  const { context, page, errors } = await open(...touch(360, 640));
  await openEditor(page);
  await tab(page, "pieces");
  const add = page.locator('.puzzle-piece-add[data-piece="T"]');
  await add.evaluate(button => {
    for (let i = 0; i < 49; i++) button.click();
  });
  const body = page.locator("#puzzles > .dialog-body");
  await body.evaluate(el => (el.scrollTop = 0));
  const chips = page.locator(".puzzle-seq-chip");
  const box = await add.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await context.newCDPSession(page);
  // 관성 스크롤 중의 탭은 click이 되지 않으므로 이 스와이프의 scrollend까지 기다린다
  await body.evaluate(el => {
    const ended = () => (el.dataset.swipeEnded = "true");
    el.addEventListener("touchstart", () => el.addEventListener("scrollend", ended, { once: true }), { once: true });
  });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 12 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.locator("#puzzles > .dialog-body[data-swipe-ended]").waitFor();
  // scrollend 뒤에도 느린 기기에서는 관성이 남을 수 있다 → 위치가 15프레임 동안 그대로일 때까지 기다린다
  await body.evaluate(
    el =>
      new Promise(done => {
        let last = el.scrollTop;
        let still = 0;
        const step = () => {
          still = el.scrollTop === last ? still + 1 : 0;
          last = el.scrollTop;
          if (still < 15) requestAnimationFrame(step);
          else done(null);
        };
        requestAnimationFrame(step);
      })
  );
  const scroll = await body.evaluate(el => el.scrollTop);
  assert.ok(scroll > 0, "피스 탭은 스크롤된다");
  assert.equal(await chips.count(), 49, "스와이프로는 피스가 들어가지 않는다");

  const last = chips.nth(48);
  // 칩이 화면 끝에 걸치면 tap()이 스스로 더 스크롤할 수 있다. 관성이 멈춘 자리와 상관없게 가운데로 가져온다
  await last.evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = await body.evaluate(el => el.scrollTop);
  await last.tap();
  assert.equal(await body.evaluate(el => el.scrollTop), before, "조작 뒤 스크롤 유지");
  await tab(page, "board");
  await tab(page, "pieces");
  assert.equal(await body.evaluate(el => el.scrollTop), before, "탭을 다녀와도 유지");
  assert.deepEqual(errors, []);
  await context.close();
});
