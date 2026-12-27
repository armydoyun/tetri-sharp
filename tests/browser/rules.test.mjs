// 규칙 선택·편집·공유, 규칙 원정
import { test } from "node:test";
import assert from "node:assert/strict";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { DEFAULT_RULES, encodePuzzle, PUZZLE_CELLS } from "../../js/modes/custom-puzzle.js";
import { decodeRules } from "../../js/rules/share.js";
import { ALL_SPINS, spinBit, spinMask, spinSettings, T_SPIN } from "../../js/rules/spins.js";
import {
  url,
  browser,
  openPage,
  choose,
  text,
  openList,
  startMode,
  runKeys,
  editorTab,
} from "../helpers/app-harness.mjs";

test("규칙 선택: Retro는 하드 드롭이 안 되고, 선택이 새로고침 후에도 남는다", async () => {
  const { context, page, errors } = await openPage();
  const pressed = id => page.locator(`[data-rules="${id}"]`).getAttribute("aria-pressed");
  assert.equal(await pressed("modern"), "true");
  await page.click('[data-rules="retro"]');
  assert.equal(await pressed("retro"), "true");
  assert.equal(await page.locator("#edit-rules").isVisible(), true, "편집 버튼은 늘 같은 자리에 있다");
  assert.equal(await page.locator("#edit-rules").isDisabled(), true, "프리셋에서는 비활성");

  await startMode(page, "sprint40");
  await page.keyboard.press("Space");
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(150);
  assert.equal(await text(page, "hud-pieces"), "0", "하드 드롭 없음");
  await page.keyboard.down("ArrowDown");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, {
    timeout: 5000,
  });
  await page.keyboard.up("ArrowDown");

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await pressed("retro"), "true");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Custom 규칙: 편집 내용이 저장되고 기록표 id가 바뀌며, 게임에 반영된다", async () => {
  const { context, page, errors } = await openPage();
  await page.click('[data-rules="custom"]');
  await page.click("#edit-rules");
  assert.equal(await page.locator("#rules-editor").isVisible(), true);
  const idText = () => page.locator("#rules-record").getAttribute("data-record-key");
  const before = await idText();

  // 하드 드롭 끄기
  await page.locator("#rule-hardDrop").uncheck();
  const after = await idText();
  assert.notEqual(after, before, "조합이 바뀌면 기록표도 바뀐다");
  // 프리셋 버튼으로 채우면 해당 값으로 바뀐다
  await page.click('[data-preset="arcade"]');
  assert.equal(await page.locator("#rule-rotation .select-value").textContent(), "ARS");
  assert.match(
    await page.locator('label[for="rule-rotation"] small').textContent(),
    /중앙열/,
    "고른 선택지의 설명은 아래 줄에"
  );
  await page.locator("#rule-hardDrop").uncheck();
  await page.click("#rules-close");

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await page.click("#edit-rules");
  assert.equal(await page.locator("#rule-hardDrop").isChecked(), false, "새로고침 후에도 유지");
  await page.click("#rules-close");

  await startMode(page, "sprint40");
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  assert.equal(await text(page, "hud-pieces"), "0", "Custom에서 끈 하드 드롭은 동작하지 않는다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Custom 옵션: 고정 중력의 적용값이 메뉴에 보이고 180도·DCD·즉시 소프트 드롭을 공유한다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" }, touch: "on" })),
    undefined,
    { viewport: { width: 390, height: 844 }, hasTouch: true }
  );
  try {
    await page.click('[data-rules="custom"]');
    const marathon = page.locator('[data-mode="marathon"]');
    assert.equal(await marathon.getAttribute("aria-description"), "모드별 중력");
    await page.click("#edit-rules");
    await page.locator("#rule-allow180").uncheck();
    await page.click('#rules-editor [data-value="고정·낙하"]');
    await choose(page, "rule-gravityMode", "fixed");
    await choose(page, "rule-gravity", "0");
    await page.click('#rules-editor [data-value="조작"]');
    await page.locator("#rule-fixedHandlingOn").check();
    await page.locator("#rule-fixedHandling-instantSoftDrop").check();
    assert.ok(await page.locator("#rule-fixedHandling-sdf").isDisabled());
    await choose(page, "rule-fixedHandling-dcd", "3");
    await page.click('#rules-editor [data-value="공유"]');
    const exported = decodeRules(await page.locator("#rule-share-code").inputValue());
    assert.equal(exported.allow180, false);
    assert.equal(exported.gravityMode, "fixed");
    assert.equal(exported.gravity, 0);
    assert.equal(exported.fixedHandling.dcd, 3);
    assert.equal(exported.fixedHandling.instantSoftDrop, true);
    await page.click("#rules-close");
    await page.waitForFunction(() => document.getElementById("active-rules")?.textContent.includes("0G"));
    assert.match(await marathon.getAttribute("aria-description"), /0G/);
    await clickHomeMode(page, "marathon");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    assert.ok(await page.locator('[data-touch="R180"]').isDisabled());
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("올스핀: Custom과 퍼즐 편집에서 미노별로 조정하고 O스핀을 플레이에서 표시한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({
          access: { countdown: "off" },
          handling: { sdf: 41 },
          visual: { effects: "full" },
        })
      );
      window.spinArcs = 0;
      const arc = CanvasRenderingContext2D.prototype.arc;
      CanvasRenderingContext2D.prototype.arc = function (...args) {
        if (this.canvas.id === "board" && args[5] === true) window.spinArcs++;
        return arc.apply(this, args);
      };
    },
    undefined,
    { frameClock: true, viewport: { width: 320, height: 568 }, hasTouch: true }
  );
  try {
    await page.click('[data-rules="custom"]');
    await page.click("#edit-rules");
    await page.click('#rules-editor [data-value="점수"]');
    assert.equal(await text(page, "rule-spin .select-value"), "T스핀만");
    await choose(page, "rule-spin", "0");
    await page.click("#rule-spin-details summary");
    assert.ok(!(await page.locator("#rule-spin-T").isChecked()));
    await choose(page, "rule-spin", String(ALL_SPINS));
    assert.ok(await page.locator("#rule-spin-O").isChecked());
    await page.locator("#rule-spin-O").uncheck();
    assert.equal(await text(page, "rule-spin .select-value"), "직접 선택 · I, J, L, S, T, Z");
    await page.click('#rules-editor [data-value="공유"]');
    assert.equal(spinMask(decodeRules(await page.locator("#rule-share-code").inputValue())), ALL_SPINS ^ spinBit("O"));
    await page.click("#rules-close");
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    await editorTab(page, "info");
    await page.click("#puzzle-advanced summary");
    await page.click("#puzzle-spin-details summary");
    await page.locator("#puzzle-spin-L").check();
    assert.equal(await text(page, "puzzle-spin .select-value"), "직접 선택 · L, T");
    assert.ok(await page.locator("#puzzle-spin-T").isChecked());
    assert.equal(Number(await page.getAttribute("#puzzle-spin", "data-value")), T_SPIN | spinBit("L"));

    const cells = new Uint8Array(PUZZLE_CELLS);
    cells.fill(1, cells.length - 10);
    cells[cells.length - 6] = cells[cells.length - 5] = 0;
    cells[cells.length - 25] = 1;
    const code = encodePuzzle({
      cells,
      pieces: "OO",
      goal: { kind: "lines", lines: 2 },
      rules: { ...DEFAULT_RULES, ...spinSettings(spinBit("O")) },
    });
    await page.goto(`${url}#puzzle=${code}`);
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await runKeys(page, [
      ["ArrowLeft", 1],
      ["ArrowDown", 1],
      ["ArrowUp", 1],
      ["Space", 1],
      ["F24", 5],
    ]);
    assert.match(await text(page, "action"), /O-SPIN SINGLE/);
    assert.ok(await page.evaluate(() => window.spinArcs > 0));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("규칙 공유: 받은 코드·링크는 지금 규칙을 덮어쓰지 않고 내 규칙에 새 칸으로 들어온다", async () => {
  const { context, page, errors } = await openPage();
  // Retro 내용의 코드를 편집기에서 얻는다
  await page.click('[data-rules="custom"]');
  await page.click("#edit-rules");
  await page.click('[data-preset="retro"]');
  await page.click('.dialog-tabs [data-value="공유"]');
  const code = await page.locator("#rule-share-code").inputValue();
  assert.match(code, /^TS1-/);
  await page.click('[data-preset="modern"]');
  await page.locator("#rule-share-paste").fill(code);
  await page.click("#rule-share-load");
  await page.locator("#ask-ok").waitFor();
  assert.match(await page.locator("#ask .dialog-body").textContent(), /모던 기본값과 다른 설정.*회전 시스템 킥 없음/);
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "내 규칙 1");
  await page.click("#ask-cancel");
  assert.equal(await page.locator("#rule-share-paste").inputValue(), code, "취소하면 입력값을 유지한다");
  await page.click("#rule-share-load");
  await page.click("#ask-ok");
  await page.waitForFunction(() => document.querySelector("#rule-slot-name")?.value === "받은 규칙");
  assert.match(await text(page, "rules-record"), /새 칸으로 불러왔어요/);
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "받은 규칙");
  await page.click('.dialog-tabs [data-value="피스"]');
  assert.match(await page.locator("#rule-rotation .select-value").textContent(), /킥 없음/);
  await page.click('.dialog-tabs [data-value="공유"]');
  await page.locator("#rule-share-paste").fill("엉터리");
  await page.click("#rule-share-load");
  assert.match(await text(page, "rules-record"), /읽을 수 없는/);
  await page.click("#rules-close");
  // 첫 화면: 내 규칙 두 개, 원래 규칙(Modern 값)은 그대로
  await choose(page, "rule-slot", "0");
  await page.click("#edit-rules");
  await page.click('.dialog-tabs [data-value="피스"]');
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "내 규칙 1");
  assert.match(await page.locator("#rule-rotation .select-value").textContent(), /SRS/, "덮어쓰지 않았다");
  await page.click("#rules-close");
  await context.close();

  // 새 브라우저(저장소 비어 있음)에서 링크로 연다
  const fresh = await browser.newContext({ locale: "ko-KR", viewport: { width: 1280, height: 900 } });
  const p2 = await fresh.newPage();
  const errs2 = [];
  p2.on("pageerror", e => errs2.push(e.message));
  await p2.goto(`${url}#rules=${code.slice(4)}`);
  await p2.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await p2.locator('[data-rules="custom"]').getAttribute("aria-pressed"), "false");
  await p2.locator("#ask-ok").waitFor();
  await p2.keyboard.press("Escape");
  await p2.locator("#ask-ok").waitFor({ state: "hidden" });
  assert.equal(await p2.locator('[data-rules="custom"]').getAttribute("aria-pressed"), "false");
  await p2.goto(`${url}#rules=${code.slice(4)}`);
  await p2.click("#ask-ok");
  await p2.waitForFunction(
    () => document.querySelector('[data-rules="custom"]')?.getAttribute("aria-pressed") === "true"
  );
  assert.match(await p2.locator("#menu-notice").textContent(), /내 규칙에 새로 넣었어요/);
  assert.equal(new URL(p2.url()).hash, "", "주소의 해시는 지운다");
  assert.equal(await p2.locator("#rule-slot .select-value").textContent(), "받은 규칙");
  await p2.click("#edit-rules");
  assert.match(await p2.locator("#rule-rotation .select-value").textContent(), /킥 없음/);
  assert.deepEqual([...errors, ...errs2], []);
  await fresh.close();
});

test("내 규칙 미리보기·복제·시험 플레이: 긴 이름으로 복제하고 저장된 판을 유지하며 편집으로 돌아간다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
  });
  await startMode(page, "sprint40");
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await page.locator("#resume-save-status").waitFor();
  const storage = await page.evaluate(() => {
    const key = "tetrisharp:run:suspended";
    return [key, localStorage.getItem(key)];
  });
  assert.ok(storage[1], "이어 할 판이 있다");
  await page.reload();
  await page.click('[data-rules="custom"]');
  assert.match(await text(page, "rule-desc"), /모던 기본값과 같아요/);
  await page.click("#edit-rules");
  await page.locator("#rule-slot-name").fill("123456789012345678901234");
  await page.click("#rule-slot-duplicate");
  assert.match(await page.locator("#rule-slot-name").inputValue(), /복사본$/);
  await page.locator("#rule-allow180").uncheck();
  await page.click("#rules-close");
  await page.waitForFunction(() => document.querySelector("#rule-desc")?.textContent.includes("180도 회전 허용 끄기"));
  await page.click("#edit-rules");
  await page.locator("#rule-allow180").focus();
  await page.click("#rule-trial");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.match(await text(page, "session-title"), /규칙 시험 플레이/);
  assert.equal(await page.locator('[data-touch="R180"]').isDisabled(), true);
  assert.equal(await page.locator("#ask").isVisible(), false);
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.locator("#rule-allow180").waitFor();
  assert.equal(await page.locator("#rule-allow180").evaluate(el => document.activeElement === el), true);
  assert.equal(await page.locator("#rule-allow180").isChecked(), false);
  await page.click("#rule-trial");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (let i = 0; i < 40 && (await page.evaluate(() => document.body.dataset.screen)) === "play"; i++)
    await page.keyboard.press("Space", { delay: 40 });
  await page.locator("#rule-allow180").waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storage[0]), storage[1]);
  await page.click("#rules-close");
  await page.waitForFunction(() => document.querySelector("#rule-slot .select-value")?.textContent.endsWith("복사본"));
  await choose(page, "rule-slot", "0");
  await page.waitForFunction(() => document.querySelector("#rule-desc")?.textContent.includes("모던 기본값과 같아요"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("내 규칙: 첫 화면에서 고르고 공유 탭을 열며, 편집기에서 새 규칙·이름·지우기를 한다", async () => {
  const { context, page, errors } = await openPage();
  // Custom이 아닐 때는 내 규칙 줄 자리에 같은 높이로 Custom 안내 한 줄(빈칸 없이, 탭을 바꿔도 아래가 움직이지 않게)
  const rowHeight = () => page.locator("#rule-slot-row").evaluate(el => el.getBoundingClientRect().height);
  assert.match(await page.locator("#rule-slot-row").textContent(), /맞춤을 고르면/);
  const offHeight = await rowHeight();
  await page.click('[data-rules="custom"]');
  assert.equal(await page.locator("#rule-slot").isVisible(), true);
  assert.equal(await rowHeight(), offHeight, "줄 높이가 같다");
  await page.click("#rule-slot-share");
  assert.equal(await page.locator("#rule-share-code").isVisible(), true, "공유 탭으로 열린다");
  await page.click("#rule-slot-add");
  await page.locator("#rule-slot-name").fill("대회용");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "대회용");
  await page.click("#rules-close");
  // 대화상자의 close 이벤트(첫 화면 다시 그리기)는 닫은 다음 차례에 온다
  await page.waitForFunction(() => document.querySelector("#rule-slot .select-value")?.textContent === "대회용");
  await page.click("#edit-rules");
  await page.click("#rule-slot-remove");
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "대회용", "한 번 누르면 아직 그대로");
  await page.click("#rule-slot-remove");
  assert.equal(await page.locator("#rule-slot-name").inputValue(), "내 규칙 1");
  assert.equal(await page.locator("#rule-slot-remove").isDisabled(), true, "마지막 하나는 지울 수 없다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("규칙 편집: 프리셋으로 채우면 지금 내 규칙을 덮어쓰지만, 되돌리기로 바로 전으로 돌아간다", async () => {
  const { context, page, errors } = await openPage();
  await page.click('[data-rules="custom"]');
  await page.click("#edit-rules");
  assert.equal(await page.locator("#rule-undo").isDisabled(), true, "처음에는 되돌릴 것이 없다");
  await page.locator("#rule-hardDrop").uncheck();
  await page.click('[data-preset="arcade"]');
  assert.equal(await page.locator("#rule-rotation .select-value").textContent(), "ARS");
  assert.match(await page.locator("#rules-record").textContent(), /되돌리기/);
  await page.click("#rule-undo");
  assert.equal(await page.locator("#rule-rotation .select-value").textContent(), "SRS");
  assert.equal(await page.locator("#rule-hardDrop").isChecked(), false, "프리셋 전에 고친 값까지 돌아온다");
  assert.equal(await page.locator("#rule-undo").isDisabled(), true, "한 번만");
  // 프리셋 뒤에 다른 값을 고치면 되돌리기는 꺼진다(고친 것이 사라지지 않게)
  await page.click('[data-preset="retro"]');
  await page.locator("#rule-ghost").check();
  assert.equal(await page.locator("#rule-undo").isDisabled(), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("규칙 원정: 단계 잠금, 보너스 클리어, 다음 단계, 같은 규칙으로 이어서 하기", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
      if (!localStorage.getItem("tetrisharp:expedition:progress")) {
        const cleared = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`expedition-${i + 1}`, "clear"]));
        localStorage.setItem("tetrisharp:expedition:progress", JSON.stringify(cleared));
      }
    },
    undefined,
    { frameClock: true, viewport: { width: 390, height: 844 }, hasTouch: true }
  );
  const row = stage => page.locator(`[data-expedition-stage="expedition-${stage}"]`);
  const next = page.locator('[data-action="next-puzzle"]');
  const advance = () => page.evaluate(() => window.advanceFrame());
  const play = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await advance();
    }
  };
  try {
    await clickHomeMode(page, "expedition");
    assert.equal(await page.locator("#expedition [data-expedition-stage]").count(), 12);
    assert.equal(await row(5).isEnabled(), true);
    assert.equal(await row(6).isDisabled(), true);
    await row(5).click();
    await advance();
    await play("ArrowUp", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "Space");
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await text(page, "results-main"), "추가 목표 달성");
    assert.equal(await next.isVisible(), true);

    await page.setViewportSize({ width: 958, height: 951 });
    const menu = page.locator('#results [data-action="menu"]');
    assert.equal(await menu.locator(".btn-label").textContent(), "목록으로");
    const layout = await menu.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button.querySelector(".btn-label"));
      const label = range.getBoundingClientRect();
      const shortcut = button.querySelector(".keycap").getBoundingClientRect();
      return {
        labelLines: range.getClientRects().length,
        labelRight: label.right,
        shortcutLeft: shortcut.left,
        shortcutWidth: shortcut.width,
      };
    });
    assert.equal(layout.labelLines, 1);
    assert.ok(layout.shortcutWidth > 0 && layout.labelRight <= layout.shortcutLeft, JSON.stringify(layout));
    await page.setViewportSize({ width: 390, height: 844 });

    await next.click();
    await advance();
    await play("ArrowUp", "ArrowRight");
    const checkpoint = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:run:suspended")).fingerprint);
    await page.locator('[data-touch="PAUSE"]').tap();
    const saved = await checkpoint();
    await page.reload();
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    assert.equal(await checkpoint(), saved);

    await play("ArrowRight", "ArrowRight", "ArrowRight", "Space");
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await text(page, "results-main"), "추가 목표 달성");
    await page.keyboard.press("Escape");
    await page.locator("#expedition[open]").waitFor();
    assert.match(await row(6).textContent(), /추가 목표 달성/);
    assert.equal(await row(7).isEnabled(), true);
    assert.equal(await row(8).isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("규칙 원정: 작은 터치 화면에서 긴 목표와 보드·조작이 함께 보인다", async () => {
  for (const [width, height, locale] of [
    [360, 740, "ko-KR"],
    [390, 844, "en-US"],
    [844, 390, "en-US"],
    [1280, 800, "ko-KR"],
  ]) {
    const { context, page } = await openPage(
      () => {
        localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
        const cleared = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`expedition-${i + 1}`, "bonus"]));
        localStorage.setItem("tetrisharp:expedition:progress", JSON.stringify(cleared));
      },
      undefined,
      { viewport: { width, height }, locale, hasTouch: width < 1000 }
    );
    try {
      await clickHomeMode(page, "expedition");
      assert.deepEqual(await page.evaluate(auditInPage), [], `${width}×${height} ${locale} 원정 목록`);
      await page.click('[data-expedition-stage="expedition-12"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      assert.deepEqual(await page.evaluate(auditInPage), [], `${width}×${height} ${locale} 원정 게임`);
    } finally {
      await context.close();
    }
  }
});
