// 좁은 세로 화면의 플레이 화면(docs/REDESIGN_BLUEPRINT.md §3.3)
import { test } from "node:test";
import assert from "node:assert/strict";
import { openPage, clickHome } from "../helpers/app-harness.mjs";

const open = (touchMode, viewport = { width: 360, height: 640 }) =>
  openPage(
    touchMode =>
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "short" }, touchMode })),
    touchMode,
    { viewport, hasTouch: true, isMobile: true }
  );
const screenIs = (page, name) => page.waitForFunction(n => document.body.dataset.screen === n, name);
const box = (page, selector) => page.locator(selector).boundingBox();
const layout = async page => ({ header: await box(page, ".app-header"), board: await box(page, "#board") });
const shown = (page, selector) => page.locator(selector).isVisible();

test("좁은 세로 터치 버튼: 보드 360px 이상, 판과 일시정지에서 배치가 그대로, 도움말·설정은 일시정지 카드에", async () => {
  const { context, page, errors } = await open("buttons");
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "countdown");
  const counting = await layout(page);
  await screenIs(page, "play");
  assert.equal(await shown(page, "#sprint-guide"), true, "첫 스프린트 안내가 보이는 상태에서 잰다");
  assert.ok(counting.board.height >= 360, `보드 높이 ${counting.board.height}`);
  assert.deepEqual(await layout(page), counting, "카운트다운 → 플레이");
  for (const id of ["#pause-game", "#open-help", "#open-settings"]) assert.equal(await shown(page, id), false, id);

  await page.locator('[data-touch="PAUSE"]').tap();
  await screenIs(page, "paused");
  assert.deepEqual(await layout(page), counting, "일시정지");
  for (const [opener, dialog] of [
    ["pause-help", "#help"],
    ["pause-settings", "#settings"],
  ]) {
    await page.locator(`#${opener}`).tap();
    await page.locator(`${dialog}[open]`).waitFor();
    await page.keyboard.press("Escape");
    await page.waitForFunction(id => document.activeElement?.id === id, opener);
    assert.equal(await page.locator("body").getAttribute("data-screen"), "paused");
  }
  // 도움말에서 설정으로 넘어갔다 닫으면 도움말 버튼으로
  await page.locator("#pause-help").tap();
  await page.locator("#help-to-control").tap();
  await page.locator("#settings[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.id === "pause-help");

  await page.locator('#pause [data-action="resume"]').tap();
  await screenIs(page, "play");
  assert.deepEqual(await layout(page), counting, "재개");
  assert.deepEqual(errors, []);
  await context.close();
});

// close 이벤트는 다음 프레임에 온다: 도움말에서 설정으로 넘어가자마자 닫으면 도움말의 close가 설정이 닫힌 뒤에 도착한다
test("일시정지 카드: 도움말에서 설정으로 넘어가자마자 닫아도 도움말 버튼으로 돌아간다", async () => {
  const { context, page, errors } = await open("buttons");
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "play");
  await page.locator('[data-touch="PAUSE"]').tap();
  await page.locator("#pause-help").tap();
  await page.locator("#help[open]").waitFor();
  // 한 작업 안에서 넘어가고 닫아, 두 close가 모두 밀린 순서를 만든다
  const focused = await page.evaluate(
    () =>
      new Promise(resolve => {
        const settings = /** @type {HTMLDialogElement} */ (document.querySelector("#settings"));
        settings.addEventListener("close", () => resolve(document.activeElement?.id), { once: true });
        /** @type {HTMLElement} */ (document.querySelector("#help-to-control")).click();
        settings.close();
      })
  );
  assert.equal(focused, "pause-help");
  assert.deepEqual(errors, []);
  await context.close();
});

test("좁은 세로 제스처: 머리글 일시정지가 남고, 일시정지 중 조작 방식을 바꾸면 머리글·카드가 따라간다", async () => {
  const { context, page, errors } = await open("gestures");
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "play");
  assert.equal(await shown(page, "#pause-game"), true);
  await page.locator("#pause-game").tap();
  await screenIs(page, "paused");
  assert.equal(await shown(page, "#pause-settings"), true);
  await page.locator('#pause [data-action="resume"]').tap();
  await screenIs(page, "play");

  /** 일시정지 카드의 설정에서 조작 방식을 바꾸고 닫는다 */
  const switchTo = async value => {
    await page.locator("#pause-settings").tap();
    await page.locator("#settings[open]").waitFor();
    await page.locator('#settings .dialog-tabs [data-value="control"]').tap();
    await page.locator(`#set-touch-mode [data-value="${value}"]`).tap();
    await page.keyboard.press("Escape");
    await page.locator("#settings").waitFor({ state: "hidden" });
    await screenIs(page, "paused");
    await page.waitForFunction(() => document.activeElement?.id === "pause-settings");
  };
  await page.locator("#pause-game").tap();
  await screenIs(page, "paused");
  for (const value of ["buttons", "gestures"]) {
    await switchTo(value);
    assert.equal(await shown(page, "#pause-settings"), true, value);
    assert.equal(await shown(page, "#pause-game"), false, "일시정지 중에는 머리글 일시정지가 없다");
    assert.equal(await shown(page, "#open-settings"), value === "gestures", value);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

/** 일시정지 막과 카드가 넘치지 않고, 모든 버튼이 화면 안에서 눌리는가 */
const pauseProblems = page =>
  page.evaluate(() => {
    const out = [];
    const panel = document.querySelector("#pause");
    if (panel.scrollHeight > panel.clientHeight + 1) out.push(`막 ${panel.scrollHeight} > ${panel.clientHeight}`);
    if (panel.scrollWidth > panel.clientWidth + 1) out.push("막 가로 넘침");
    for (const el of panel.querySelectorAll(".btn, .btn-label, .panel-card")) {
      if (!el.getClientRects().length) continue;
      const name = el.id || el.textContent.trim().slice(0, 20);
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${name} 밖`);
      if (el.scrollWidth > el.clientWidth + 1) out.push(`${name} 잘림`);
      if (el.matches(".btn") && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
        out.push(`${name} 가림`);
    }
    return out;
  });

test("좁거나 낮은 터치 화면: 두 조작 방식 모두 일시정지 카드에서 도움말·설정을 열고 돌아온다(ko·en, 두 글꼴)", async () => {
  for (const viewport of [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 568, height: 320 },
  ])
    for (const locale of ["ko-KR", "en-US"])
      for (const touchMode of ["gestures", "buttons"]) {
        const { context, page, errors } = await openPage(
          touchMode =>
            localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" }, touchMode })),
          touchMode,
          { viewport, locale, hasTouch: true, isMobile: true }
        );
        await clickHome(page, '[data-mode="sprint40"]');
        await screenIs(page, "play");
        await page.locator(touchMode === "buttons" ? '[data-touch="PAUSE"]' : "#pause-game").tap();
        await screenIs(page, "paused");
        for (const font of [null, "DejaVu Sans"]) {
          if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
          const at = `${viewport.width}×${viewport.height} ${locale} ${touchMode} ${font ?? "기본 글꼴"}`;
          assert.deepEqual(await pauseProblems(page), [], at);
          for (const [opener, dialog, close] of [
            ["pause-help", "#help", "#help-close"],
            ["pause-settings", "#settings", "#settings-close"],
          ]) {
            await page.locator(`#${opener}`).tap();
            await page.locator(`${dialog}[open]`).waitFor();
            await page.locator(close).tap();
            await page.waitForFunction(id => document.activeElement?.id === id, opener);
            assert.equal(await page.locator("body").getAttribute("data-screen"), "paused", at);
          }
        }
        await page.locator('#pause [data-action="resume"]').tap();
        await screenIs(page, "play");
        assert.deepEqual(errors, [], `${viewport.width}×${viewport.height} ${locale} ${touchMode}`);
        await context.close();
      }
});

test("좁은 세로 터치 버튼: 조작을 되풀이하고 세로로 밀어도 판 배치가 그대로고, 설정을 거쳐 계속한다", async () => {
  const { context, page, errors } = await open("buttons");
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "play");
  const start = await layout(page);
  for (const action of ["LEFT", "RIGHT", "CW", "HOLD", "HARD", "LEFT", "HARD"])
    await page.locator(`[data-touch="${action}"]`).tap();
  // 보드·정보 칸에서 시작한 세로 스와이프: 화면이 밀리지 않고 판이 이어진다
  const cdp = await context.newCDPSession(page);
  for (const selector of ["#board", ".stage-side"]) {
    const { x, y, width, height } = await box(page, selector);
    const at = dy => [{ x: x + width / 2, y: y + height / 2 + dy }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (const dy of [-30, -60, -90])
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(dy) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.deepEqual(await layout(page), start);
  await page.locator('[data-touch="PAUSE"]').tap();
  await page.locator("#pause-settings").tap();
  await page.locator("#settings[open]").waitFor();
  await page.locator("#settings-close").tap();
  await page.waitForFunction(() => document.activeElement?.id === "pause-settings");
  await page.locator('#pause [data-action="resume"]').tap();
  await screenIs(page, "play");
  assert.deepEqual(await layout(page), start);
  assert.deepEqual(errors, []);
  await context.close();
});

test("데스크톱: 일시정지 카드에 도움말·설정을 더하지 않는다", async () => {
  const { context, page, errors } = await open("buttons", { width: 1440, height: 900 });
  await clickHome(page, '[data-mode="sprint40"]');
  await screenIs(page, "play");
  await page.keyboard.press("Escape");
  await screenIs(page, "paused");
  assert.equal(await shown(page, "#pause-help"), false);
  assert.equal(await shown(page, "#open-help"), true);
  assert.equal((await box(page, ".app-header")).height === 46, false);
  assert.deepEqual(errors, []);
  await context.close();
});
