// 퍼즐 만들기·내 퍼즐·공유
import { test } from "node:test";
import assert from "node:assert/strict";
import { keysFor, solvePuzzle } from "../helpers/puzzle-solve.mjs";
import { PUZZLES } from "../../js/modes/puzzles.js";
import {
  editorTab,
  url,
  browser,
  openPage,
  choose,
  text,
  visible,
  openList,
  pickTemplate,
  clickHome,
  tapHome,
  openHomeTab,
} from "../helpers/app-harness.mjs";

test("퍼즐 만들기: 도장과 피스 순서 단축키는 조작 버튼에 포커스가 있어도 동작한다", async () => {
  const { context, page } = await openPage();
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await page.click('#puzzle-tool [data-value="piece"]');
    await choose(page, "puzzle-stamp", "I");
    await page.hover('[data-cell="175"]');
    const preview = () => page.$$eval("[data-stamp]", cells => cells.map(cell => Number(cell.dataset.cell)));
    const horizontal = await preview();
    assert.equal(horizontal.length, 4);
    assert.equal(await page.locator(":focus").getAttribute("id"), "puzzle-stamp");

    await page.keyboard.press("r");
    assert.deepEqual(await preview(), [165, 175, 185, 195]);
    await page.locator("#puzzle-stamp").dispatchEvent("keydown", { key: "ㄱ", code: "KeyR" });
    assert.deepEqual(await preview(), horizontal);

    for (const piece of ["I", "O", "T"]) await page.click(`.puzzle-editor-pieces [data-piece="${piece}"]`);
    const order = () => page.locator(".puzzle-seq-chip").allTextContents();
    assert.deepEqual(await order(), ["01 I", "02 O", "03 T"]);
    await page.keyboard.press("Alt+ArrowLeft");
    assert.deepEqual(await order(), ["01 I", "02 T", "03 O"]);
    await page.keyboard.press("Alt+ArrowRight");
    assert.deepEqual(await order(), ["01 I", "02 O", "03 T"]);
    await page.keyboard.press("Shift+ArrowLeft");
    assert.deepEqual(await order(), ["01 I", "02 T", "03 O"]);

    await page.getByRole("button", { name: "2번째 T", exact: true }).focus();
    await page.keyboard.press("Alt+ArrowRight");
    assert.deepEqual(await order(), ["01 I", "02 O", "03 T"]);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.locator(":focus").textContent(), "02 O");
    assert.deepEqual(await order(), ["01 I", "02 O", "03 T"]);

    await page.focus("#puzzle-title");
    await page.keyboard.type("ar");
    await page.keyboard.press("Shift+ArrowLeft");
    assert.equal(await page.locator("#puzzle-title").inputValue(), "ar");
    assert.equal(await page.locator("#puzzle-title").evaluate(input => input.selectionStart), 1);
    assert.deepEqual(await order(), ["01 I", "02 O", "03 T"]);
  } finally {
    await context.close();
  }
});

test("퍼즐 만들기: 도장에서 피스 글자 키로 모양을 바로 바꾼다", async () => {
  const { context, page } = await openPage();
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await page.click('#puzzle-tool [data-value="piece"]');
    const picker = page.locator("#puzzle-stamp");
    const cell = page.locator('[data-cell="175"]');
    const preview = () => page.$$eval("[data-stamp]", cells => cells.map(tile => Number(tile.dataset.cell)));
    await cell.focus();
    for (const piece of "IJLOSTZ") {
      await page.keyboard.press(piece.toLowerCase());
      assert.equal(await picker.getAttribute("data-value"), piece);
      assert.equal((await preview()).length, 4);
    }

    await page.keyboard.press("i");
    await page.keyboard.press("r");
    assert.deepEqual(await preview(), [165, 175, 185, 195]);
    await page.keyboard.press("i");
    assert.deepEqual(await preview(), [165, 175, 185, 195], "같은 모양은 현재 방향을 유지한다");
    await cell.dispatchEvent("keydown", { key: "ㅐ", code: "KeyO" });
    assert.equal(await picker.textContent(), "O");
    await page.keyboard.press("i");
    assert.deepEqual(await preview(), [174, 175, 176, 177], "모양을 바꾸면 기본 방향으로 돌아간다");
    await picker.click();
    assert.equal(await page.locator('#puzzle-stamp-list [aria-selected="true"]').getAttribute("data-value"), "I");
    await page.keyboard.press("Escape");
    await cell.click();
    assert.deepEqual(
      await page.$$eval('[data-cell][aria-pressed="true"]', cells => cells.map(tile => Number(tile.dataset.cell))),
      [174, 175, 176, 177]
    );
    const erasePreview = page.locator('[data-stamp="erase"]');
    assert.equal(await erasePreview.count(), 4);
    assert.match(
      await erasePreview.first().evaluate(tile => getComputedStyle(tile).backgroundImage),
      /linear-gradient/
    );
    await page.keyboard.press("ArrowRight");
    assert.equal(await erasePreview.count(), 0);
    assert.equal(await page.locator('[data-stamp="place"]').count(), 4, "일부만 차 있으면 채우기");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator('[data-cell][aria-pressed="true"]').count(), 0);
    assert.match(await page.locator("#puzzles .dialog-foot .notice-slot").textContent(), /도장으로 4칸을 지웠어요/);

    await page.focus('.puzzle-editor-pieces [data-piece="T"]');
    await page.keyboard.press("z");
    assert.equal(await page.locator(".puzzle-seq-chip").textContent(), "01 Z");
    assert.equal(await picker.getAttribute("data-value"), "I");
    await page.focus("#puzzle-title");
    await page.keyboard.type("ost");
    assert.equal(await page.locator("#puzzle-title").inputValue(), "ost");
    assert.equal(await picker.getAttribute("data-value"), "I");
  } finally {
    await context.close();
  }
});

test("좁은 터치 화면: 퍼즐 도구를 읽을 수 있고 색 견본을 44px 이상으로 누를 수 있다", async () => {
  const { context, page } = await openPage(null, undefined, {
    locale: "en-US",
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  try {
    await tapHome(page, "#open-puzzles");
    await page.tap("#puzzle-create");
    assert.equal(await page.getByRole("dialog", { name: "Create puzzle", exact: true }).isVisible(), true);
    const goalFits = await page
      .locator("#puzzle-goal .select-value")
      .evaluate(label => label.scrollWidth <= label.clientWidth);
    assert.equal(goalFits, true);
    assert.equal(await page.locator("#puzzle-check").isVisible(), false, "빈 편집기에는 다음 단계 안내가 보인다");
    await page.tap('#puzzle-tool [data-value="piece"]');
    assert.equal(await page.locator("#puzzle-stamp").isVisible(), true);
    await page.setViewportSize({ width: 740, height: 360 });
    const editor = await page.locator("#puzzles").evaluate(dialog => ({
      body: dialog.querySelector(".dialog-body").clientHeight,
      footer: dialog.querySelector(".dialog-foot").clientHeight,
    }));
    assert.ok(editor.body > editor.footer);
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 360, height: 740 });
    await page.tap("#open-settings");
    await page.tap('#settings [data-value="visual"]');
    await page.tap('#set-palette [data-value="custom"]');
    const swatches = await page.locator(".color-swatch").evaluateAll(buttons =>
      buttons.map(btn => {
        const { width, height } = btn.getBoundingClientRect();
        return [width, height];
      })
    );
    assert.equal(swatches.length, 16);
    assert.ok(swatches.every(([width, height]) => width >= 44 && height >= 44));
  } finally {
    await context.close();
  }
});

test("퍼즐 만들기: 피스 50개를 넣어도 추가 버튼은 같은 자리에 있고 본문만 스크롤한다", async () => {
  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
    { width: 740, height: 360 },
  ]) {
    const { context, page } = await openPage(null, undefined, { viewport, hasTouch: viewport.width < 800 });
    try {
      await openList(page, "#open-puzzles");
      await page.click("#puzzle-create");
      const body = page.locator("#puzzles > .puzzle-editor");
      const add = body.getByRole("button", { name: "T 넣기", exact: true });
      await editorTab(page, "pieces");
      await add.scrollIntoViewIfNeeded();
      const top = await add.evaluate(button => button.getBoundingClientRect().top);
      await add.click();
      await add.evaluate(button => {
        for (let i = 0; i < 48; i++) button.click();
      });
      assert.equal(await add.evaluate(button => button.getBoundingClientRect().top), top);
      await add.click();
      assert.ok(await add.isDisabled());
      const last = body.getByRole("button", { name: "50번째 T", exact: true });
      assert.equal(await last.textContent(), "50 T");
      await last.click();
      assert.equal(await last.getAttribute("aria-pressed"), "false");
      await last.click();
      assert.equal(await last.getAttribute("aria-pressed"), "true");

      const scroll = await body.evaluate(element => {
        const paletteBottom = element.querySelector(".puzzle-editor-palette").getBoundingClientRect().bottom;
        const selectedTop = element.querySelector(".puzzle-seq-chip[aria-pressed=true]").getBoundingClientRect().top;
        element.scrollTop = element.scrollHeight;
        return {
          body: element.scrollTop,
          dialog: element.parentElement.scrollTop,
          pageOverflow: getComputedStyle(document.documentElement).overflowY,
          paletteBottom,
          selectedTop,
        };
      });
      assert.ok(scroll.body > 0);
      assert.equal(scroll.dialog, 0);
      assert.equal(scroll.pageOverflow, "hidden");
      assert.ok(scroll.paletteBottom <= scroll.selectedTop);
      await page.click("#puzzle-editor-close");
      assert.notEqual(await page.locator("html").evaluate(element => getComputedStyle(element).overflowY), "hidden");
    } finally {
      await context.close();
    }
  }
});

test("퍼즐 만들기: 끌어서 칠하기·구멍 줄·되돌리기·높이·피스 순서 편집, 시작 틀로 만든 퍼즐을 풀면 공유할 수 있다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const pressed = () => page.$$eval('[data-cell][aria-pressed="true"]', els => els.map(e => Number(e.dataset.cell)));
  const center = async i => {
    const r = await page.locator(`[data-cell="${i}"]`).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const drag = async (from, to) => {
    const [x, y] = await center(from);
    await page.mouse.move(x, y);
    await page.mouse.down();
    const [x2, y2] = await center(to);
    await page.mouse.move(x2, y2, { steps: 8 });
    await page.mouse.up();
  };
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  assert.equal(await page.locator("[data-cell]").count(), 80, "처음에는 아래 8줄만 크게");
  // 열면 맨 위(이름·시작 틀·목표)부터 보이고, 닫기는 다른 버튼과 같은 줄 오른쪽 끝(5차 검수 F39·U54)
  const opened = await page.evaluate(() => {
    const body = document.querySelector("dialog[open] .dialog-body");
    const close = document.getElementById("puzzle-editor-close").getBoundingClientRect();
    const trial = document.getElementById("puzzle-trial").getBoundingClientRect();
    return {
      scrollTop: body.scrollTop,
      sameRow: Math.abs(close.top - trial.top) < 2,
      closeRight: close.right > trial.right,
    };
  });
  assert.deepEqual(opened, { scrollTop: 0, sameRow: true, closeRight: true });

  // 끌어서 칠하기 한 번 = 되돌리기 한 번
  await drag(190, 194);
  assert.deepEqual(await pressed(), [190, 191, 192, 193, 194]);
  // 바닥 줄을 아래로 밀면 지워지고, 그렇다고 알린다(퍼즐 다시 보기 P7). 되돌리면 돌아온다
  await page.click('#puzzles [data-shift="0,1"]');
  assert.deepEqual(await pressed(), []);
  assert.match(await page.locator("#puzzles .dialog-foot .notice-slot").textContent(), /칸 5개가 판 밖으로/);
  await page.keyboard.press("Control+z");
  assert.deepEqual(await pressed(), [190, 191, 192, 193, 194]);
  // 피스 도장(퍼즐 다시 보기 P9): 고른 피스 모양을 누른 칸에 찍고, R로 돌리며, 판 밖이면 찍지 않고 알린다
  assert.ok(await page.locator("#puzzle-stamp").isDisabled(), "도장 도구가 아니면 도장 피스는 못 고른다");
  await page.click('#puzzle-tool [data-value="piece"]');
  await page.click("#puzzle-stamp");
  await page.click('#puzzle-stamp-list [data-value="O"]');
  await page.click('[data-cell="186"]');
  assert.deepEqual(await pressed(), [186, 187, 190, 191, 192, 193, 194, 196, 197], "O는 누른 칸이 왼쪽 위");
  await page.click('[data-cell="186"]');
  assert.deepEqual(await pressed(), [190, 191, 192, 193, 194], "같은 자리에 다시 찍으면 지운다");
  await page.click('[data-cell="189"]');
  assert.match(await page.locator("#puzzles .dialog-foot .notice-slot").textContent(), /판 밖으로 나가/);
  await page.click("#puzzle-stamp");
  await page.click('#puzzle-stamp-list [data-value="I"]');
  await page.focus('[data-cell="175"]');
  await page.keyboard.press("r");
  assert.deepEqual(
    await page.$$eval("[data-stamp]", els => els.map(e => Number(e.dataset.cell))),
    [165, 175, 185, 195],
    "세운 I 미리보기"
  );
  await page.keyboard.press("Enter");
  assert.equal((await pressed()).length, 9, "세운 I 네 칸");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  assert.deepEqual(await pressed(), [190, 191, 192, 193, 194]);
  await page.click('#puzzle-tool [data-value="cell"]');
  await page.keyboard.press("Control+z");
  assert.deepEqual(await pressed(), []);
  await page.keyboard.press("Control+Shift+z");
  assert.deepEqual(await pressed(), [190, 191, 192, 193, 194]);
  // 같은 칸에서 다시 끌면 지운다
  await drag(193, 194);
  assert.deepEqual(await pressed(), [190, 191, 192]);

  // 구멍 줄: 처음 누른 열(5)을 구멍으로 두고 위로 끈 줄마다
  await page.click('#puzzle-tool [data-value="garbage"]');
  await drag(185, 165);
  for (const r of [16, 17, 18]) {
    const line = (await pressed()).filter(i => Math.floor(i / 10) === r).map(i => i % 10);
    assert.deepEqual(line, [0, 1, 2, 3, 4, 6, 7, 8, 9], `${r}행`);
  }
  await page.click("#puzzle-undo");
  assert.deepEqual(await pressed(), [190, 191, 192]);

  // 높이: 20줄이면 칸이 다 보이고, 블록이 8줄 위에 있으면 8줄은 고를 수 없다
  await page.click('#puzzle-height [data-value="20"]');
  assert.equal(await page.locator("[data-cell]").count(), 200);
  await page.click('[data-cell="0"]');
  assert.ok(await page.locator('#puzzle-height [data-value="8"]').isDisabled());
  await page.click("#puzzle-undo");
  await page.click('#puzzle-height [data-value="8"]');
  assert.equal(await page.locator("[data-cell]").count(), 80);

  // 피스 순서: 고른 피스 뒤에 넣고, Delete로 빼고, Alt+화살표로 옮긴다
  const sequence = () => page.$$eval(".puzzle-seq-chip", els => els.map(e => e.textContent.split(" ").at(-1)).join(""));
  for (const piece of ["T", "I", "O"]) await page.click(`#puzzles [data-piece="${piece}"]`);
  await page.click('.puzzle-seq-chip[data-at="0"]');
  await page.click('#puzzles [data-piece="S"]');
  assert.equal(await sequence(), "TSIO");
  await page.focus('.puzzle-seq-chip[data-at="1"]');
  await page.keyboard.press("Alt+ArrowRight");
  assert.equal(await sequence(), "TISO");
  // 좌우 뒤집기는 피스도 S와 Z, J와 L을 바꾸고, 되돌리기 한 번으로 판·피스가 함께 돌아간다(퍼즐 다시 보기 P1)
  const mirrorButton = page.locator('#puzzles button[aria-label^="좌우 뒤집기"]');
  await mirrorButton.click();
  assert.equal(await sequence(), "TIZO");
  await page.click("#puzzle-undo");
  assert.equal(await sequence(), "TISO");
  await page.focus('.puzzle-seq-chip[data-at="2"]');
  await page.keyboard.press("Delete");
  assert.equal(await sequence(), "TIO");
  assert.equal(await text(page, "puzzles .puzzle-editor-count"), `3 / 50`);
  // 글자 키로 넣고, "S J" 같은 순서 글자를 붙여 넣는다 — 되돌리기는 키 한 번·붙여 넣기 한 번(퍼즐 다시 보기 P5)
  await page.click('.puzzle-seq-chip[data-at="2"]');
  await page.focus('#puzzles [data-piece="I"]');
  await page.keyboard.press("z");
  assert.equal(await sequence(), "TIOZ");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "s j");
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
  });
  assert.equal(await sequence(), "TIOZSJ");
  await page.click("#puzzle-undo");
  await page.click("#puzzle-undo");
  assert.equal(await sequence(), "TIO");

  // 시작 틀: 퍼즐 1단계를 복사해 시험 플레이로 풀면 링크를 복사할 수 있다(되돌리면 이전 판)
  const stage = PUZZLES[0];
  await pickTemplate(page, `stage-${stage.number}`);
  assert.equal(await sequence(), stage.pieces.join(""));
  await page.click("#puzzle-undo");
  assert.equal(await sequence(), "TIO");
  await page.click("#puzzle-redo");
  await page.click("#puzzle-trial");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (const key of keysFor(solvePuzzle(stage))) {
    await page.keyboard.press(key);
    await page.waitForTimeout(20);
  }
  await page.waitForFunction(() => document.body.dataset.screen === "results");
  assert.equal(await text(page, "results-title"), "성공!");
  await page.click('#results [data-action="export"]');
  assert.ok(await page.locator("#puzzle-copy").isEnabled());
  assert.equal(await sequence(), stage.pieces.join(""), "다시 연 편집기는 시험한 퍼즐 그대로");
  assert.deepEqual(errors, []);
  await context.close();
});

test("리플레이의 '퍼즐로': 그 장면의 판·지금 피스와 다음 피스로 새 퍼즐을 연다(퍼즐 다시 보기 P4)", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await page.click('[data-mode="sprint40"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (let i = 0; i < 45 && (await page.evaluate(() => document.getElementById("results").hidden)); i++)
    await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results").hidden);
  await page.click('[data-action="watch"]');
  await page.waitForFunction(() => document.body.dataset.screen === "replay");
  // 끝 장면으로 가서 만든다(판이 쌓여 있다)
  await page.$eval("#replay-progress", el => {
    el.value = el.max;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click('[data-replay="puzzle"]');
  await page.waitForFunction(() => document.querySelector("#puzzles[open] .puzzle-editor"));
  // 지금 피스 + 다음 5개(막혀 끝난 장면에는 지금 피스가 없다)
  const chips = await page.locator(".puzzle-seq-chip").count();
  assert.ok(chips === 5 || chips === 6, `피스 ${chips}개`);
  assert.ok((await page.locator('[data-cell][aria-pressed="true"]').count()) > 0, "쌓인 판");
  assert.equal(await text(page, "puzzle-saved"), "내 퍼즐에 저장했어요. 고치면 저절로 저장돼요.");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "replay", "닫으면 리플레이로");
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 만들기: 닫았다 다시 열어도 저장 전 새 퍼즐은 이어서, 내 퍼즐은 되돌리기 기록이 남는다(퍼즐 다시 보기 P8·P11)", async () => {
  const { context, page, errors } = await openPage();
  const pressed = () => page.locator('[data-cell][aria-pressed="true"]').count();
  // 이름만 적은 새 퍼즐(아직 저장되지 않는다)은 닫았다 다시 "퍼즐 만들기"를 누르면 이어서 보인다
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  await page.fill("#puzzle-title", "초안");
  await page.click("#puzzle-editor-close");
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  assert.equal(await page.inputValue("#puzzle-title"), "초안");

  // 판·피스를 넣어 저장된 퍼즐: 칸을 고치고 닫았다 목록에서 다시 열면 되돌릴 수 있다
  await pickTemplate(page, `stage-${PUZZLES[0].number}`);
  const before = await pressed();
  await page.click('[data-cell="120"]');
  assert.equal(await pressed(), before + 1);
  await page.click("#puzzle-editor-close");
  await openList(page, "#open-puzzles");
  await page.click('#puzzles .dialog-tabs [data-value="mine"]');
  await page.click("[data-made-edit]");
  assert.ok(await page.locator("#puzzle-undo").isEnabled(), "다시 열어도 되돌리기 기록");
  await page.click("#puzzle-undo");
  assert.equal(await pressed(), before);

  // 내 퍼즐 시험 플레이에서는 한 피스 되돌리기(U·버튼)를 쓸 수 있다(퍼즐 다시 보기 P10).
  // 퍼즐은 틀린 수에서 바로 끝나므로, 실패 결과에서 되돌리면 그 수 앞으로 판에 돌아간다
  await page.click("#puzzle-trial");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await visible(page, "undo-piece"), true);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.body.dataset.screen === "results");
  assert.equal(await text(page, "results-title"), "실패");
  assert.equal(await visible(page, "undo-piece"), true, "실패 결과에서도 되돌리기");
  assert.equal(await text(page, "puzzle-goal-hud .goal-status"), "목표 미달성");
  await page.keyboard.press("KeyU");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "0");
  assert.equal(await text(page, "puzzle-goal-hud .goal-status"), "시작 전");
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]');
  // 시험을 그만두면 내 퍼즐 목록이 열린다
  await page.waitForFunction(() => document.querySelector("#puzzles[open] [data-made-edit]"));
  await page.keyboard.press("Escape");
  // 저장된 퍼즐을 닫은 뒤 새로 만들면 빈 편집기
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  assert.equal(await page.inputValue("#puzzle-title"), "");
  assert.equal(await pressed(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 만들기 자동 확인: 고치기를 멈추면 저절로 확인하고, 풀 수 있으면 시험 없이 공유, 풀이를 한 수씩 보고, 미리 알려 주고, 긴 확인은 멈출 수 있다", async () => {
  const { context, page, errors } = await openPage();
  const status = () => text(page, "puzzle-status");
  /** 저절로 확인(퍼즐 다시 보기 P3)이 끝나 결과가 나올 때까지 */
  const autoChecked = pattern =>
    page.waitForFunction(
      source => new RegExp(source).test(document.getElementById("puzzle-status")?.textContent ?? ""),
      pattern.source,
      { timeout: 20000 }
    );
  const settled = () =>
    page.waitForFunction(() => !document.getElementById("puzzle-status")?.textContent?.includes("찾는 중"), null, {
      timeout: 20000,
    });
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  assert.equal(await page.evaluate(() => typeof window.__TETRISHARP_SOLVER__), "string", "배포본에 Worker 소스");

  // 풀 수 있는 판: 시험 플레이 없이 링크를 복사할 수 있다
  const stage = PUZZLES.find(p => p.kind === "pc" && p.pieces.length === 3);
  await pickTemplate(page, `stage-${stage.number}`);
  assert.ok(await page.locator("#puzzle-copy").isDisabled());
  assert.ok(await page.locator("#puzzle-solution-view").isDisabled());
  assert.equal(await status(), "고치기를 멈추면 저절로 풀 수 있는지 찾아봐요.");
  await autoChecked(/^풀 수 있어요 · \d수/);
  assert.ok(await page.locator("#puzzle-copy").isEnabled());
  assert.equal(await text(page, "puzzles .notice-slot"), "풀 수 있는 퍼즐이에요. 링크를 공유할 수 있어요.");
  assert.ok(await page.locator("#puzzle-check").isDisabled(), "같은 퍼즐은 다시 확인하지 않는다");

  // 풀이 보기: 수마다 놓을 칸 네 개, 판을 누르면 편집으로(칸은 바뀌지 않는다)
  const before = await page.$$eval('[data-cell][aria-pressed="true"]', els => els.length);
  await page.click("label.puzzle-editor-switch");
  assert.equal(await text(page, "puzzle-solution-step"), `1 / ${(await status()).match(/(\d)수/)[1]}`);
  assert.equal(await page.locator("[data-ghost]").count(), 4);
  await page.click("#puzzle-solution-next");
  assert.match(await text(page, "puzzle-solution-step"), /^2 \//);
  await page.click('[data-cell="150"]');
  assert.equal(await page.locator("[data-ghost]").count(), 0);
  assert.equal(await page.$$eval('[data-cell][aria-pressed="true"]', els => els.length), before);

  // 바꾸면 확인은 지워진다
  await page.click('#puzzles [data-piece="O"]');
  assert.ok(await page.locator("#puzzle-copy").isDisabled());
  assert.equal(await status(), "고치기를 멈추면 저절로 풀 수 있는지 찾아봐요.");

  // 미리 알려 주기: 홀수 칸이면 판을 비울 수 없다
  await pickTemplate(page, "empty");
  for (const cell of [190, 191, 192]) await page.click(`[data-cell="${cell}"]`);
  await page.click('#puzzles [data-piece="T"]');
  assert.match(await status(), /^칸 3개와 이 피스로는/);
  await page.click("#puzzle-check");
  await settled();
  assert.equal(await status(), "이 피스로는 판을 비울 수 없어요.");

  // 피스가 많으면(12개 넘게) 저절로 확인하지 않는다. 오래 걸리는 확인은 멈출 수 있고, 그동안 화면은 움직인다
  await pickTemplate(page, "empty");
  await page.click('#puzzle-height [data-value="12"]');
  for (let r = 10; r < 20; r++) for (let c = 4; c < 10; c++) await page.click(`[data-cell="${r * 10 + c}"]`);
  for (const piece of "TSZOJLITSZOJLIT") await page.click(`#puzzles [data-piece="${piece}"]`);
  await page.waitForTimeout(900);
  assert.equal(await status(), "피스가 많아 확인을 눌러야 찾아봐요.");
  await page.click("#puzzle-check");
  assert.equal(await status(), "풀 수 있는지 찾는 중이에요…");
  await page.click('#puzzle-tool [data-value="row"]');
  assert.equal(await page.locator('#puzzle-tool [data-value="row"]').getAttribute("aria-pressed"), "true");
  await page.click("#puzzle-check-stop");
  assert.equal(await status(), "확인을 누르면 풀 수 있는지 찾아봐요.");
  assert.ok(await page.locator("#puzzle-check").isEnabled());
  await page.click("#puzzle-check");
  await settled();
  assert.equal(await status(), "너무 길어서 자동으로 확인하지 못했어요. 시험 플레이로 직접 풀어 주세요.");
  assert.ok(await page.locator("#puzzle-copy").isDisabled(), "확인하지 못한 퍼즐은 직접 풀어야 공유한다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 편집기: Worker 차단 시 상태를 알리고 편집을 계속한다", async () => {
  const { context, page, errors } = await openPage(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException("Worker blocked", "SecurityError");
      }
    };
  });
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await pickTemplate(page, "well");
    await page.getByText(/백그라운드 풀이기를 열 수 없어요/).waitFor();
    assert.ok(await page.locator("#puzzle-check").isEnabled());
    assert.ok(await page.locator("#puzzle-trial").isEnabled());
    await page.click('#puzzles [data-piece="O"]');
    assert.equal(await page.locator("#puzzles .puzzle-editor-count").textContent(), "2 / 50");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("퍼즐 자동 풀이: 시간이 긴 자동 검색을 멈추고 수동 확인으로 계속한다", async () => {
  const { context, page, errors } = await openPage(() => {
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      postMessage(message) {
        if (!message.task.maxStates) super.postMessage(message);
      }
    };
  });
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await pickTemplate(page, "well");
    await page.getByText(/이 퍼즐은 더 살펴봐야 해요/).waitFor();
    assert.ok(await page.locator("#puzzle-check-stop").isDisabled());
    await page.click("#puzzle-check");
    await page.getByText(/풀 수 있어요 · 1수/).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("퍼즐 편집기 풀이 비교: 다른 첫 배치를 나란히 보고 T스핀 한 경로의 탐색 범위를 읽는다", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await pickTemplate(page, "empty");
    for (const row of [18, 19]) {
      for (const col of [0, 1, 4, 5, 8, 9]) await page.click(`[data-cell="${row * 10 + col}"]`);
    }
    await editorTab(page, "pieces");
    await page.click('#puzzles [data-piece="O"]');
    await page.click('#puzzles [data-piece="O"]');
    await editorTab(page, "board");
    const compare = page.locator("#puzzle-compare");
    await compare.click();
    const dialog = page.locator("#puzzle-comparison");
    await dialog.getByText("서로 다른 첫 배치 2가지를 확인했어요.").waitFor();
    assert.ok(await dialog.locator(".dialog-foot .puzzle-comparison-nav").isVisible());
    const boards = dialog.getByRole("img");
    assert.equal(await boards.count(), 2);
    const [a, b] = await boards.evaluateAll(canvases => canvases.map(canvas => canvas.toDataURL()));
    assert.notEqual(a, b, "첫 O가 놓이는 위치가 다른 두 보드");
    assert.ok(await dialog.evaluate(root => root.scrollWidth <= root.clientWidth));
    await dialog.getByRole("button", { name: "다음 수" }).click();
    assert.equal(await dialog.getByText("O 피스 · 2줄 삭제", { exact: true }).count(), 2);
    await page.keyboard.press("Escape");
    assert.ok(await compare.evaluate(control => control === document.activeElement));

    await pickTemplate(page, "tsd");
    await compare.click();
    await dialog.getByText("탐색 범위에서 다른 첫 배치를 찾지 못했어요.").waitFor();
    assert.equal(await dialog.getByText("T 피스 · 2줄 삭제 · T스핀").count(), 1);
    assert.ok(await dialog.getByRole("button", { name: "다음 수" }).isDisabled());
    await dialog.locator("#puzzle-comparison-close").click();
    assert.ok(await page.locator("#puzzle-copy").isEnabled(), "비교는 편집 내용과 공유 확인을 유지한다");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("퍼즐 만들기 목표·고급 설정: 목표와 규칙이 링크로 가고, 받는 쪽은 목표·규칙·확인 표시를 보고, '규칙대로'는 확인·첫 수 보기를 끈다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  const status = () => text(page, "puzzle-status");
  const pick = async (id, value) => {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(50);
    await page.click(`#${id}`);
    await page.click(`#${id}-list [data-value="${value}"]`);
  };
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");

  // 시작 틀 T-spin Double 자리: 목표도 함께 바뀐다
  await pickTemplate(page, "tsd");
  assert.equal(await page.getAttribute("#puzzle-goal", "data-value"), "tsd");
  assert.ok(await page.locator("#puzzle-goal-lines").isDisabled(), "줄 수는 'N줄 지우기'에서만");
  // 쓸 수 없는 드롭다운·스위치는 흐리게(누를 수 있어 보이지 않게)
  const opacity = sel => page.$eval(sel, e => getComputedStyle(e).opacity);
  assert.equal(await opacity("#puzzle-goal-lines"), "0.4");
  assert.equal(await opacity("#puzzle-goal"), "1");
  assert.equal(await opacity("#puzzle-solution-view"), "0.4");

  // 고급 설정: 홀드 켜기·처음 홀드 피스, 20G. 요약 한 줄과 되돌리기
  assert.equal(await text(page, "puzzles .puzzle-editor-advanced-summary"), "모던 · 홀드 없음 · 중력 없음");
  await page.click("#puzzle-advanced summary");
  assert.ok(await page.locator("#puzzle-hold-start").isDisabled(), "홀드가 꺼져 있으면 처음 홀드 피스는 못 고른다");
  assert.equal(await opacity("#puzzle-hold-start"), "1", "줄이 통째로 흐리므로 한 번 더 흐리지 않는다");
  await page.click("#puzzle-hold");
  await pick("puzzle-hold-start", "I");
  await page.click('#puzzle-gravity [data-value="20g"]');
  assert.equal(await text(page, "puzzles .puzzle-editor-advanced-summary"), "20G · 홀드(처음 I)");
  await page.click("#puzzle-undo");
  assert.equal(await text(page, "puzzles .puzzle-editor-advanced-summary"), "홀드(처음 I)");
  await page.click("#puzzle-redo");

  // 저절로 확인 → 링크 복사(자동 복사가 막혀 링크 칸에 나온다)
  await page.waitForFunction(
    () => /^풀 수 있어요/.test(document.getElementById("puzzle-status")?.textContent ?? ""),
    null,
    {
      timeout: 20000,
    }
  );
  await page.click("#puzzle-copy");
  const link = await page.locator("#custom-puzzle-link").inputValue();
  assert.match(link, /#puzzle=2\.od_g2_h1_pI_e1\./, link);

  // 받는 쪽: 같은 목표·규칙으로 열리고, 목표 줄에 규칙 요약과 확인 표시
  // (다른 사람의 브라우저: 저장소를 나누지 않는다)
  const other = await browser.newContext({ locale: "ko-KR" });
  await other.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const recipient = await other.newPage();
  await recipient.goto(link);
  await recipient.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await text(recipient, "puzzle-goal-hud .goal-title"), "T스핀 더블");
  assert.equal(await text(recipient, "mode-objective"), "20G · 홀드(처음 I) · 자동 확인으로 풀 수 있는 퍼즐");
  await other.close();

  // 규칙대로 떨어지는 퍼즐: 자동 확인을 쓸 수 없고, 게임 중 첫 수 보기도 꺼진다
  await page.click('#puzzle-gravity [data-value="rules"]');
  assert.ok(await page.locator("#puzzle-check").isDisabled());
  assert.match(await status(), /^규칙대로 떨어지는 퍼즐은/);
  assert.ok(await page.locator("#puzzle-copy").isDisabled(), "직접 풀어야 공유한다");
  await page.click("#puzzle-trial");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.ok(await page.locator("#downstack-hint").isDisabled());

  // N줄 지우기: 줄 수를 고르면 목표 이름에 담긴다
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]').catch(() => {});
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  await pick("puzzle-goal", "lines");
  await pick("puzzle-goal-lines", "3");
  assert.equal(await text(page, "puzzle-goal .select-value"), "3줄 지우기");
  assert.deepEqual(errors, []);
  await context.close();
});

test("내 퍼즐·받은 퍼즐: 고치면 저절로 저장되고, 목록에서 편집·플레이·링크·지우기, 받은 퍼즐은 풀었는지 남고 복사해서 고친다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const stage = PUZZLES[0];
  const rows = (p = page) =>
    p.$$eval(".custom-puzzle-row", els => els.map(e => e.innerText.replace(/\s+/g, " ").trim()));
  const openTab = async (tab, p = page) => {
    if (!(await p.locator("#puzzles[open]").count())) await clickHome(p, "#open-puzzles");
    await p.click(`#puzzles .dialog-tabs [data-value="${tab}"]`);
  };
  const solve = async p => {
    await p.waitForFunction(() => document.body.dataset.screen === "play");
    for (const key of keysFor(solvePuzzle(stage))) {
      await p.keyboard.press(key);
      await p.waitForTimeout(20);
    }
    await p.waitForFunction(() => document.body.dataset.screen === "results");
  };

  // 만들기: 판과 피스가 생기면 저장되고, 이름·설명도 담긴다
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  assert.equal(await text(page, "puzzle-saved"), "판과 피스를 넣으면 내 퍼즐에 저절로 저장돼요.");
  await pickTemplate(page, `stage-${stage.number}`);
  await page.fill("#puzzle-title", "첫 퍼즐");
  await page.fill("#puzzle-desc", "오른쪽을 보세요");
  assert.equal(await text(page, "puzzle-saved"), "내 퍼즐에 저장했어요. 고치면 저절로 저장돼요.");
  await page.click("#puzzle-editor-close");
  await openTab("mine");
  assert.deepEqual(await rows(), [
    `첫 퍼즐 판 비우기 · 확인 안 됨 ${await page.locator(".custom-puzzle-row .mode-best").textContent()} 지우기`,
  ]);
  assert.ok(await page.locator("[data-made-link]").isDisabled(), "확인 전에는 링크를 보낼 수 없다");

  // 목록에서 플레이 → 풀면 '직접 풀어 봄'이 저장되고, 결과의 '목록으로'는 내 퍼즐 탭
  await page.click("[data-made-play]");
  await solve(page);
  assert.equal(await text(page, "session-title"), "첫 퍼즐");
  await page.click('#results [data-action="menu"]');
  await page.waitForFunction(() => document.getElementById("puzzles")?.open);
  assert.equal(await page.getAttribute('#puzzles .dialog-tabs [aria-pressed="true"]', "data-value"), "mine");
  assert.match((await rows())[0], /직접 풀어 봄/);
  assert.ok(await page.locator("[data-made-link]").isEnabled());
  await page.click("[data-made-link]");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /#puzzle=2\.e2\./);

  // 목록에서 편집 → 같은 퍼즐을 고친다(새로 생기지 않는다)
  await page.click("[data-made-edit]");
  assert.equal(await page.inputValue("#puzzle-title"), "첫 퍼즐");
  await page.fill("#puzzle-title", "고친 퍼즐");
  await page.click("#puzzle-editor-close");
  await openTab("mine");
  assert.equal((await rows()).length, 1);
  assert.match((await rows())[0], /^고친 퍼즐 /);
  assert.match((await rows())[0], /직접 풀어 봄/, "이름만 고치면 확인 표시는 그대로(퍼즐 다시 보기 P12)");

  // 복제(퍼즐 다시 보기 P6): 같은 판·피스의 새 내 퍼즐을 열고, 확인 표시는 빼며 원본은 그대로
  await page.click("[data-made-duplicate]");
  assert.equal(await page.inputValue("#puzzle-title"), "고친 퍼즐 사본");
  await page.click("#puzzle-editor-close");
  await openTab("mine");
  const afterCopy = await rows();
  assert.equal(afterCopy.length, 2);
  assert.ok(afterCopy.some(r => /^고친 퍼즐 사본 .*확인 안 됨/.test(r)));
  assert.ok(afterCopy.some(r => /^고친 퍼즐 .*직접 풀어 봄/.test(r)));
  await page.click('.custom-puzzle-row:has-text("사본") [data-made-delete]');
  await page.click('.custom-puzzle-row:has-text("사본") [data-made-delete]');
  assert.equal((await rows()).length, 1);

  // 받는 쪽: 링크로 열면 받은 퍼즐에 남고, 못 풀면 '아직', 풀면 시간
  const other = await browser.newContext({ locale: "ko-KR" });
  await other.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const friend = await other.newPage();
  await friend.goto(link);
  await friend.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await text(friend, "session-title"), "첫 퍼즐");
  assert.equal(await text(friend, "puzzle-goal-hud .goal-title"), "퍼펙트 클리어");
  assert.equal(await text(friend, "mode-objective"), "만든 사람이 직접 풀어 봤어요 · 오른쪽을 보세요");
  await friend.keyboard.press("Space");
  await friend.waitForFunction(() => document.body.dataset.screen === "results");
  await friend.click('#results [data-action="menu"]');
  await friend.waitForFunction(() => document.getElementById("puzzles")?.open);
  assert.match((await rows(friend))[0], /^첫 퍼즐 판 비우기 · 오른쪽을 보세요 아직/);
  await friend.click("[data-received-play]");
  await solve(friend);
  await friend.click('#results [data-action="menu"]');
  await friend.waitForFunction(() => document.getElementById("puzzles")?.open);
  assert.match((await rows(friend))[0], /풀었어요 \d/);
  // 복사해서 편집 → 내 퍼즐에 새로(확인 표시는 빼고)
  await friend.click("[data-received-copy]");
  assert.equal(await friend.inputValue("#puzzle-title"), "첫 퍼즐");
  await friend.click("#puzzle-editor-close");
  await openTab("mine", friend);
  assert.match((await rows(friend))[0], /^첫 퍼즐 판 비우기 · 확인 안 됨/);
  await other.close();

  // 지우기는 두 번 눌러 확정
  await openTab("mine");
  await page.click("[data-made-delete]");
  assert.equal((await rows()).length, 1);
  await page.click("[data-made-delete]");
  assert.equal((await rows()).length, 0);
  assert.equal(
    await text(page, "puzzles .custom-puzzle-empty"),
    "아직 만든 퍼즐이 없어요. 아래 '퍼즐 만들기'로 시작해요."
  );
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 고친 것: 열린 앱에서 링크를 열면 그 퍼즐로, 첫 수 보기를 쓴 판도 이어서 하기, 이름 칸의 Ctrl+Z는 글자만", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  // 이미 열린 앱(첫 화면)에서 퍼즐 링크를 열면 주소의 해시만 바뀐다 → 그 퍼즐이 시작돼야 한다
  await page.evaluate(code => {
    location.hash = `puzzle=${code}`;
  }, "2.-.1fc0.I.66eB7YGsIO2NvOymkAo");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await text(page, "session-title"), "링크 퍼즐");

  // 첫 수 보기를 쓴 뒤 새로 고침 → 이어서 하기가 된다(전에는 '이어서 할 수 없어요')
  await page.click("#downstack-hint");
  await page.waitForFunction(() => document.getElementById("downstack-status")?.textContent?.startsWith("첫 수 ·"));
  assert.equal(await text(page, "downstack-status"), "첫 수 · 오른쪽 3칸, 하드 드롭", "누를 것이 적은 길");
  await page.waitForTimeout(300);
  await page.reload();
  await page.click("#continue-run");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await text(page, "session-title"), "링크 퍼즐");
  assert.equal(await text(page, "menu-notice"), "");

  // 편집기: 판을 칠한 뒤 이름 칸에서 Ctrl+Z → 판은 그대로(글자 되돌리기만)
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]').catch(() => {});
  await openList(page, "#open-puzzles");
  await page.click("#puzzle-create");
  await page.click('[data-cell="190"]');
  await page.fill("#puzzle-title", "abc");
  await page.focus("#puzzle-title");
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator('[data-cell="190"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  await context.close();
});

test("만든 퍼즐: 시험 플레이 성공 후에만 공유하고, 휴대폰에서 링크를 열어 풀 수 있다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  const mobile = await browser.newContext({
    locale: "en",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    const trial = page.locator("#puzzle-trial");
    const share = page.locator("#puzzle-copy");
    assert.ok(await trial.isDisabled());
    await page.fill("#puzzle-desc", "A long sentence explaining the goal and the expected move.");
    for (const cell of [190, 191, 192, 197, 198, 199]) await page.click(`[data-cell="${cell}"]`);
    await page.click('#puzzles [data-piece="I"]');
    assert.ok(await share.isDisabled());
    await trial.click();
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(50);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.body.dataset.screen === "results");
    assert.equal(await text(page, "results-title"), "실패");
    await page.click('#results [data-action="export"]');
    assert.ok(await share.isDisabled());
    await trial.click();
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.reload();
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.body.dataset.screen === "results");
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await page.locator('[data-action="next-puzzle"]').isVisible(), false);
    await page.click('#results [data-action="export"]');
    await share.click();
    const link = await page.locator("#custom-puzzle-link").inputValue();
    assert.match(link, /#puzzle=2\./);
    assert.match(link, /_e2|\.e2|-e2|e2\./, "직접 풀어 본 표시");
    await page.click('[data-cell="190"]');
    await page.click('[data-cell="190"]');
    assert.ok(await share.isDisabled(), "편집 뒤 원상복구해도 다시 시험해야 한다");
    assert.deepEqual(errors, []);

    await mobile.addInitScript(() => {
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    });
    const recipient = await mobile.newPage();
    await recipient.goto(link);
    await recipient.waitForFunction(() => document.body.dataset.screen === "play");
    assert.equal(await text(recipient, "session-title"), "Custom puzzle");
    assert.equal(await text(recipient, "puzzle-goal-hud .goal-value"), "1 row left");
    await recipient.waitForFunction(() => document.body.style.getPropertyValue("--lesson-hud-h"));
    const touchRowFits = () =>
      recipient.locator("#touchpad").evaluate(pad => pad.getBoundingClientRect().bottom <= innerHeight);
    assert.equal(await touchRowFits(), true, "받은 퍼즐을 열면 터치 조작 두 줄이 한 화면 안에 들어간다");
    await recipient.tap("#downstack-hint");
    await recipient.waitForFunction(() =>
      document.getElementById("downstack-status").textContent.startsWith("First move")
    );
    await recipient.waitForFunction(
      () => document.getElementById("touchpad").getBoundingClientRect().bottom <= innerHeight
    );
    await recipient.tap('[data-touch="HARD"]');
    await recipient.waitForFunction(() => document.body.dataset.screen === "results");
    assert.equal(await text(recipient, "results-title"), "Solved!");
    assert.ok(await recipient.locator('#results [data-action="export"]').isDisabled());
    await recipient.tap('#results [data-action="retry"]');
    await recipient.waitForFunction(() => document.body.dataset.screen === "play");
    await recipient.tap('[data-touch="HARD"]');
    await recipient.waitForFunction(() => document.body.dataset.screen === "results");
    assert.equal(await text(recipient, "results-title"), "Solved!");
    const invalid = await mobile.newPage();
    await invalid.goto(`${url}#puzzle=invalid`);
    assert.equal(await invalid.locator("body").getAttribute("data-screen"), "menu");
    assert.equal(await text(invalid, "menu-notice"), "Could not read the puzzle link.");
    assert.equal(
      await invalid.locator("#menu-notice").evaluate(notice => {
        const { top, bottom } = notice.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      }),
      true,
      "깨진 링크 안내는 스크롤하기 전에 보인다"
    );
    // 연습 도구는 스크롤하지 않고 탭으로 간다
    const tools = invalid.locator('#home-tabs [data-value="learn"]');
    assert.equal(await tools.evaluate(tab => tab.getBoundingClientRect().bottom <= innerHeight), true);
    await tools.tap();
    assert.equal(
      await invalid.locator("#open-practice").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
      true
    );
    await invalid.evaluate(() => {
      location.hash = "daily=invalid";
    });
    await invalid.waitForFunction(() => {
      const notice = document.getElementById("menu-notice");
      if (!notice.textContent.includes("result code")) return false;
      const { top, bottom } = notice.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    });
  } finally {
    await mobile.close();
    await context.close();
  }
});

test("모바일 퍼즐 편집판: 스와이프는 스크롤하고 탭과 끌어 칠하기는 편집한다", async () => {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    const shortcut = page.locator("#open-puzzles");
    await openHomeTab(page, "#open-puzzles", "tap");
    assert.ok((await shortcut.boundingBox()).y + (await shortcut.boundingBox()).height <= 568);
    await shortcut.tap();
    await page.locator("#puzzle-close").tap();
    await page.waitForFunction(() => document.activeElement?.id === "open-puzzles");
    await shortcut.tap();
    await page.tap("#puzzle-create");
    await page.tap('#puzzle-height [data-value="20"]');
    const tile = page.locator('[data-cell="85"]');
    await tile.scrollIntoViewIfNeeded();
    const box = await tile.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const body = page.locator("#puzzles .dialog-body");
    const cells = () => page.locator('[data-cell][aria-pressed="true"]').count();
    const cdp = await context.newCDPSession(page);
    const scroll = await body.evaluate(el => el.scrollTop);
    // 관성 스크롤 중의 탭은 스크롤을 멈추는 데 쓰이고 click이 되지 않는다. 이 스와이프의 scrollend까지 기다린다.
    await body.evaluate(el => {
      const ended = () => (el.dataset.swipeEnded = "true");
      el.addEventListener("touchstart", () => el.addEventListener("scrollend", ended, { once: true }), { once: true });
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 8 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.locator("#puzzles .dialog-body[data-swipe-ended]").waitFor();
    assert.ok((await body.evaluate(el => el.scrollTop)) > scroll);
    assert.equal(await cells(), 0);
    await tile.tap();
    assert.equal(await cells(), 1);
    await page.locator(".puzzle-touch-paint").tap();
    assert.equal(await page.locator("#puzzle-drag-paint").isChecked(), true);
    const nextTile = page.locator('[data-cell="96"]');
    await nextTile.scrollIntoViewIfNeeded();
    const next = await nextTile.boundingBox();
    const nextX = next.x + next.width / 2;
    const nextY = next.y + next.height / 2;
    const paintScroll = await body.evaluate(el => el.scrollTop);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: nextX, y: nextY }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: nextX, y: nextY - 22 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok((await cells()) >= 3);
    assert.equal(await body.evaluate(el => el.scrollTop), paintScroll);
  } finally {
    await context.close();
  }
});
