// 퍼즐 풀기와 퍼즐 팩
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { keysFor, solvePuzzle } from "../helpers/puzzle-solve.mjs";
import { PUZZLES } from "../../js/modes/puzzles.js";
import { DEFAULT_RULES, encodePuzzle, PUZZLE_CELLS } from "../../js/modes/custom-puzzle.js";
import {
  url,
  browser,
  openPage,
  text,
  openList,
  pickTemplate,
  runKeys,
  openPuzzle,
  tapHome,
} from "../helpers/app-harness.mjs";

test("퍼즐: 단계를 풀면 성공·다음 단계로 이어지고, 첫 화면에 진행도가 남는다. 틀리면 실패", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem(
      "tetrisharp:settings",
      JSON.stringify({ access: { countdown: "off" }, visual: { theme: "film", effects: "full" } })
    );
    window.clearedPaints = 0;
    const clip = CanvasRenderingContext2D.prototype.clip;
    CanvasRenderingContext2D.prototype.clip = function (...args) {
      if (this.canvas.id === "board") window.clearedPaints++;
      return clip.apply(this, args);
    };
  });
  assert.equal(await text(page, "puzzle-progress"), `0 / ${PUZZLES.length}`);
  await openList(page, "#open-puzzles");
  assert.equal(await page.locator(".puzzle-tile").count(), PUZZLES.length);
  await page.click('[data-puzzle="1"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.reload();
  await page.click("#continue-run");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (const key of keysFor(solvePuzzle(PUZZLES[0]))) {
    await page.keyboard.press(key);
    await page.waitForTimeout(20);
  }
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  assert.equal(await text(page, "results-title"), "성공!");
  await page.waitForFunction(() => window.clearedPaints > 0);
  assert.equal(await page.locator('[data-action="next-puzzle"]').isVisible(), true);
  await page.click('[data-action="next-puzzle"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.match(await text(page, "session-title"), /퍼즐 2/);
  // 아무렇게나 떨어뜨리면 실패, 다음 단계 버튼은 없다
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  assert.equal(await text(page, "results-title"), "실패");
  assert.equal(await page.locator('[data-action="next-puzzle"]').isVisible(), false);
  await page.keyboard.press("Escape");
  assert.equal(await text(page, "puzzle-progress"), `1 / ${PUZZLES.length}`);
  assert.deepEqual(errors, []);
  await context.close();
});

test("모바일 퍼즐 풀이: 긴 편집판에서 열어도 보드를 보면서 스크롤 없이 단계 이동", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    viewport: { width: 320, height: 568 },
    hasTouch: true,
  });
  try {
    await openList(page, "#open-puzzles");
    await page.click("#puzzle-create");
    const worker = page.waitForEvent("worker");
    const stage = PUZZLES.find(p => p.kind === "pc" && p.pieces.length === 3);
    await pickTemplate(page, `stage-${stage.number}`);
    assert.ok((await worker).url().startsWith("blob:"));
    await page.click('#puzzle-height [data-value="20"]');
    await page.click("label.puzzle-editor-switch");
    const scroll = () => page.locator("#puzzles .dialog-body").evaluate(el => el.scrollTop);
    const before = await scroll();
    const board = page.locator(".puzzle-editor-board");
    const nav = page.locator(".puzzle-editor-preview-nav");
    const box = await board.boundingBox();
    const controls = await nav.boundingBox();
    const body = await page.locator("#puzzles .dialog-body").boundingBox();
    assert.ok(controls.y >= body.y - 1 && box.y + box.height <= body.y + body.height + 1);
    await page.click("#puzzle-solution-next");
    assert.equal(await text(page, "puzzle-solution-step"), "2 / 3");
    await page.click("#puzzle-solution-next");
    assert.equal(await text(page, "puzzle-solution-step"), "3 / 3");
    await page.click("#puzzle-solution-prev");
    assert.equal(await text(page, "puzzle-solution-step"), "2 / 3");
    assert.equal(await scroll(), before);
    const cdp = await context.newCDPSession(page);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 11 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok(await board.evaluate(el => el.classList.contains("is-viewing")));
    await page.click("#puzzle-solution-exit");
    assert.equal(await board.getAttribute("data-rows"), "20");
    assert.ok(await board.evaluate(el => el.contains(document.activeElement)));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("퍼즐 4줄 만들기: 우물을 남기고 앞 피스를 채운 뒤 I로 4줄을 지우면 성공", async () => {
  // 프레임 단위로 누른다: 실제 시간으로 누르면 바쁜 기계에서 키가 길게 눌린 것으로 잡혀(자동 이동) 가끔 엇나갔다
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const first = PUZZLES.find(p => p.kind === "quad");
  await openList(page, "#open-puzzles");
  assert.match(await page.locator("#puzzles").textContent(), /4줄 만들기/);
  await page.click(`[data-puzzle="${first.number}"]`);
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.evaluate(() => window.advanceFrame());
  await runKeys(
    page,
    keysFor(solvePuzzle(first)).map(key => [key, 1])
  );
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  assert.equal(await text(page, "results-title"), "성공!");
  assert.deepEqual(errors, []);
  await context.close();
});

test("본편 퍼즐 목표: 줄 누적을 이어서 복원하고 T스핀 더블은 한 번에 판정한다", async () => {
  const { context, page, errors } = await openPage(
    () =>
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, handling: { sdf: 41 }, visual: { effects: "off" } })
      ),
    undefined,
    { frameClock: true }
  );
  try {
    const start = async (rows, pieces, goal) => {
      const cells = new Uint8Array(PUZZLE_CELLS);
      const terrain = [...rows.join("")].map(cell => Number(cell));
      cells.set(terrain, cells.length - terrain.length);
      await page.goto(`${url}#puzzle=${encodePuzzle({ cells, pieces, goal })}`);
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      await page.evaluate(() => window.advanceFrame());
    };
    const goal = page.locator("#puzzle-goal-hud");
    const layout = async () => {
      const card = await goal.boundingBox();
      const board = await page.locator("#board").boundingBox();
      return { card, board };
    };
    const value = () => goal.locator(".goal-value").textContent();
    const status = () => goal.locator(".goal-status").textContent();
    const filled = () => goal.locator('.goal-mark[data-filled="true"]').count();

    await start(["1110000111", "1110000111"], "II", { kind: "lines", lines: 2 });
    assert.equal(await value(), "0 / 2");
    assert.equal(await filled(), 0);
    const initial = await layout();
    await runKeys(page, [["Space", 1]]);
    assert.equal(await value(), "1 / 2");
    assert.equal(await status(), "진행 중");
    assert.equal(await filled(), 1);
    assert.deepEqual(await layout(), initial);

    await page.click("#pause-game");
    await page.reload();
    assert.ok(await goal.isHidden());
    await page.click("#continue-run");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await value(), "1 / 2");
    await runKeys(page, [["Space", 1]]);
    assert.equal(await value(), "2 / 2");
    assert.equal(await status(), "목표 달성");
    assert.equal(await filled(), 2);
    assert.equal(await goal.evaluate(root => root.getAnimations({ subtree: true }).length), 0);

    await page.click('#results [data-action="retry"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await value(), "0 / 2");
    assert.equal(await status(), "시작 전");

    await page.click("#pause-game");
    await page.click('#pause [data-action="menu"]');
    await page.click('[data-confirm="ok"]');
    await start(["1100001111", "1111000111", "1111101111"], "T", { kind: "tsd" });
    assert.equal(await filled(), 0);
    await runKeys(page, [
      ["ArrowRight", 1],
      ["KeyZ", 1],
      ["ArrowDown", 1],
      ["KeyZ", 1],
    ]);
    assert.equal(await filled(), 0);
    await runKeys(page, [["Space", 1]]);
    assert.equal(await status(), "목표 달성");
    assert.equal(await filled(), 6);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("실패 복기에서 마지막 수를 다시 놓아도 퍼즐 완료는 따로 남긴다", async () => {
  const { page, context, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  try {
    const cells = new Uint8Array(PUZZLE_CELLS);
    cells.set(Array.from("11100001111110000111", Number), PUZZLE_CELLS - 20);
    const code = encodePuzzle({ cells, pieces: "II", goal: { kind: "lines", lines: 2 } });
    await page.goto(`${url}#puzzle=${code}`);
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.evaluate(() => window.advanceFrame());
    await runKeys(page, [
      ["Space", 1],
      ["F24", 10],
      ["ArrowLeft", 1],
      ["Space", 1],
    ]);
    assert.equal(await text(page, "results-title"), "실패");
    await page.click("#results-watch");
    const review = page.locator("#puzzle-review");
    assert.equal(await review.getByRole("img").count(), 2);
    assert.ok(await review.getByText("2줄 목표 중 1줄을 지웠어요.").isVisible());
    await review.getByRole("button", { name: "이 수부터 연습" }).click();
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "puzzle-goal-hud .goal-value"), "1 / 2");
    assert.match(await text(page, "session-title"), /마지막 수 연습/);
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:run:suspended") ?? "null"), "null");
    await runKeys(page, [["Space", 1]]);
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await text(page, "results-main"), "마지막 수 연습");
    await page.click('#results [data-action="menu"]');
    await page.locator("#puzzles[open]").waitFor();
    assert.match(await page.locator("[data-received-play]").textContent(), /아직/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("본편 상황 연출: 높은 판과 벽 차기를 표시하고 판을 낮추면 위험선을 걷는다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, visual: { effects: "full" } })
      );
      window.situation = { danger: 0, kick: 0 };
      const moveTo = CanvasRenderingContext2D.prototype.moveTo;
      const translate = CanvasRenderingContext2D.prototype.translate;
      CanvasRenderingContext2D.prototype.moveTo = function (x, y) {
        if (this.canvas.id === "board" && y === 2 + 0.87) window.situation.danger++;
        return moveTo.call(this, x, y);
      };
      CanvasRenderingContext2D.prototype.translate = function (x, y) {
        if (this.canvas.id === "board" && x === 5 && this.getTransform().a > 1) window.situation.kick++;
        return translate.call(this, x, y);
      };
    },
    undefined,
    { frameClock: true }
  );
  try {
    const cells = new Uint8Array(PUZZLE_CELLS);
    cells[28] = 1;
    for (let i = cells.length - 40; i < cells.length; i++) cells[i] = Number(i % 10 !== 5);
    const code = encodePuzzle({ cells, pieces: "TI", goal: { kind: "lines", lines: 4 } });
    assert.ok(code);
    await page.goto(`${url}#puzzle=${code}`);
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await runKeys(page, [["F24", 16]]);
    assert.ok((await page.evaluate(() => window.situation.danger)) > 0);
    await runKeys(page, [["ArrowUp", 1], ...Array.from({ length: 4 }, () => ["ArrowLeft", 1]), ["KeyZ", 1]]);
    assert.ok((await page.evaluate(() => window.situation.kick)) > 0);
    await runKeys(page, [
      ["Space", 1],
      ["F24", 10],
      ["ArrowUp", 1],
      ["Space", 1],
      ["F24", 24],
    ]);
    assert.equal(await text(page, "results-title"), "성공!");
    const end = await page.evaluate(() => window.situation.danger);
    await runKeys(page, [["F24", 10]]);
    assert.equal(await page.evaluate(() => window.situation.danger), end);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("본편 연출: 홀드로 꺼낸 T로 두 줄을 지우고 다음 I로 콤보와 퍼펙트 클리어를 완성한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, visual: { effects: "full" } })
      );
      window.seenAccents = {};
      const canvas = CanvasRenderingContext2D.prototype;
      const fill = canvas.fillRect;
      const arc = canvas.arc;
      const rect = canvas.rect;
      const text = canvas.fillText;
      canvas.fillRect = function (x, y, w, h) {
        if (this.canvas.id === "board" && y === 2.92) window.seenAccents[x < 1 ? "hold" : "next"] = true;
        return fill.call(this, x, y, w, h);
      };
      canvas.arc = function (...args) {
        if (this.canvas.id === "board" && args[5] === true) window.seenAccents.spin = true;
        return arc.apply(this, args);
      };
      canvas.rect = function (x, y, w, h) {
        if (this.canvas.id === "board" && w > 9 && w < 10 && h > 19 && h < 20) window.seenAccents.perfect = true;
        return rect.call(this, x, y, w, h);
      };
      canvas.fillText = function (...args) {
        if (this.canvas.id === "board" && args[0] === "콤보") window.seenAccents.combo = true;
        return text.apply(this, args);
      };
    },
    undefined,
    { frameClock: true }
  );
  try {
    const cells = new Uint8Array(PUZZLE_CELLS);
    cells.set(
      [..."11....22771112...27711888.8877"].map(value => Number(value !== ".")),
      cells.length - 30
    );
    const code = encodePuzzle({
      cells,
      pieces: "ZIOS",
      holdStart: "T",
      rules: { ...DEFAULT_RULES, hold: { enabled: true } },
    });
    assert.ok(code);
    await page.goto(`${url}#puzzle=${code}`);
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.evaluate(() => window.advanceFrame());
    await runKeys(page, [
      ["KeyC", 1],
      ["ArrowRight", 1],
      ["KeyZ", 1],
      ["ArrowDown", 70],
      ["KeyZ", 1],
      ["Space", 1],
      ["F24", 20],
      ["ArrowLeft", 1],
      ["Space", 1],
      ["F24", 30],
    ]);
    assert.equal(await text(page, "results-title"), "성공!");
    assert.deepEqual(await page.evaluate(() => window.seenAccents), {
      next: true,
      hold: true,
      spin: true,
      combo: true,
      perfect: true,
    });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("퍼즐 콤보 이어 가기: 줄을 못 지운 피스가 나오면 남은 피스와 상관없이 바로 실패", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const first = PUZZLES.find(p => p.kind === "combo");
  assert.ok(first.pieces.length >= 3);
  await openPuzzle(page, first.number);
  assert.match(await text(page, "mode-objective"), /콤보/);
  // 가운데에 곧장 떨어뜨리면 우물 밖 벽 위에 얹혀 줄을 못 지운다 → 첫 피스에서 실패
  await runKeys(page, [["Space", 1]]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "실패");
  // 퍼즐 결과: "너무 일찍 끝난 판" 안내 없이, 점수·레벨 대신 쓴 피스·깬 단계(4차 평가 F37)
  assert.equal(await text(page, "race-result"), "");
  const stats = await text(page, "results-stats");
  assert.match(stats, /쓴 피스1 \/ \d/);
  assert.match(stats, /깬 단계0 \/ \d+/);
  assert.doesNotMatch(stats, /점수|레벨|순위/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 T-spin Mini: 곧장 떨어뜨리면 실패, 바닥까지 내린 뒤 마지막에 돌려 넣으면 Mini로 성공", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, visual: { effects: "full" } })
      );
      window.spinArcs = 0;
      const arc = CanvasRenderingContext2D.prototype.arc;
      CanvasRenderingContext2D.prototype.arc = function (...args) {
        if (this.canvas.id === "board" && args[5] === true) window.spinArcs++;
        return arc.apply(this, args);
      };
    },
    undefined,
    { frameClock: true }
  );
  // 첫 Mini 단계: 오른쪽 벽 아래 한 칸 빈 줄
  const first = PUZZLES.find(p => p.kind === "mini");
  await openPuzzle(page, first.number);
  assert.match(await text(page, "mode-objective"), /Mini/);
  await runKeys(page, [["Space", 1]]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "실패");
  assert.equal(await page.evaluate(() => window.spinArcs), 0);
  await page.click('#results [data-action="menu"]');
  await openPuzzle(page, first.number);
  // 오른쪽 네 칸 → 바닥까지 소프트 드롭 → 반시계로 돌려 넣고, 그대로 두면(고정 지연) 회전이 마지막 동작으로 남는다
  await runKeys(page, [
    ["ArrowRight", 1],
    ["ArrowRight", 1],
    ["ArrowRight", 1],
    ["ArrowRight", 1],
    ["ArrowDown", 70],
    ["KeyZ", 1],
    ["F24", 60],
  ]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "성공!");
  assert.ok((await page.evaluate(() => window.spinArcs)) > 0, "판정된 T스핀 자리에서 회전선이 그려진다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 돌려 넣기: 곧장 떨어뜨리면 틈에 안 들어가고, 바닥까지 내린 뒤 돌려 끼우면 성공", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  // 첫 돌려 넣기 단계: 눕힌 Z, 틈 오른쪽 아래 칸이 위 칸에 가려 곧장은 못 들어간다
  const first = PUZZLES.find(p => p.kind === "spin");
  assert.equal(first.pieces[0], "Z");
  await openPuzzle(page, first.number);
  assert.match(await text(page, "mode-objective"), /돌려 끼워/);
  await runKeys(page, [["Space", 1]]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "실패", "곧장 떨어뜨리면 실패");
  await page.click('#results [data-action="menu"]');
  await openPuzzle(page, first.number);
  // 바닥까지 소프트 드롭 → 반시계 → 오른쪽 → 반시계(벽 차기로 틈에 끼워진다) → 하드 드롭
  await runKeys(page, [
    ["ArrowDown", 70],
    ["KeyZ", 1],
    ["ArrowRight", 1],
    ["KeyZ", 1],
    ["Space", 1],
  ]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "성공!");
  assert.deepEqual(errors, []);
  await context.close();
});

test("휴대폰 제스처로 밀어 넣기: 옆으로 한 칸 → 끌어내려 소프트 드롭 → 멈춘 채 한 칸 반 옆으로 밀면 정확히 한 칸 들어가고, 튕겨 내리면 성공", async () => {
  const { context, page, errors } = await openPage(
    () =>
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ touch: "on", touchMode: "gestures", access: { countdown: "off" } })
      ),
    undefined,
    { frameClock: true, viewport: { width: 390, height: 844 }, hasTouch: true }
  );
  await openList(page, "#open-practice");
  await page.click('[data-drill="gesture-training"]');
  await page.click('[data-practice-stage="gesture-lesson-1"]');
  await page.evaluate(() => window.advanceFrame());
  await runKeys(page, [["KeyA", 1]]);
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play", "터치에서는 제스처로 연습한다");
  const { x, y, width } = await page.locator(".board-wrap").boundingBox();
  const session = await context.newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { id: 1, x: x + width * 0.25, y: y + 80 },
      { id: 2, x: x + width * 0.75, y: y + 80 },
    ],
  });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.evaluate(() => window.advanceFrame());
  assert.equal(await text(page, "results-title"), "성공!");
  await page.click('#results [data-action="next-puzzle"]');
  assert.equal(await text(page, "session-title"), "손가락을 떼지 않고 밀어 넣기");
  await page.evaluate(() => window.advanceFrame());
  await page.evaluate(() => {
    const wrap = /** @type {HTMLElement} */ (document.querySelector(".board-wrap"));
    const board = /** @type {HTMLElement} */ (document.getElementById("board"));
    const r = board.getBoundingClientRect();
    const cell = r.width / 10;
    let id = 30;
    const fire = (type, x, y) =>
      wrap.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: "touch",
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        })
      );
    const frames = n => {
      for (let i = 0; i < n; i++) window.advanceFrame();
    };
    const x0 = r.left + r.width / 2;
    const y0 = r.top + r.height / 3;
    // 1) 옆으로 한 칸 남짓 밀고 떼기 → 오른쪽 한 칸
    fire("pointerdown", x0, y0);
    fire("pointermove", x0 + cell * 0.6, y0);
    fire("pointermove", x0 + cell * 1.2, y0);
    fire("pointerup", x0 + cell * 1.2, y0);
    frames(2);
    // 2) 새 손가락으로 천천히 끌어내려 소프트 드롭(바닥까지), 멈춘 채 왼쪽으로 한 칸 반 → 한 칸만 밀어 넣는다
    id += 1;
    fire("pointerdown", x0, y0);
    for (let i = 1; i <= 4; i++) {
      fire("pointermove", x0 + i, y0 + cell * 0.6 * i);
      frames(3);
    }
    frames(70);
    const y1 = y0 + cell * 2.4;
    fire("pointermove", x0 + 4 - cell * 0.8, y1);
    fire("pointermove", x0 + 4 - cell * 1.6, y1);
    frames(2);
    // 3) 떼면 가로로 바뀌었으니 하드 드롭은 없다(처마 아래로 옮겨졌을 뿐, 중력이 없으니 그대로 떠 있다)
    fire("pointerup", x0 + 4 - cell * 1.6, y1);
    frames(2);
    // 4) 새 손가락으로 아래로 튕겨 하드 드롭 → 처마 아래 빈칸에 들어가 2줄
    id += 1;
    fire("pointerdown", x0, y0);
    for (let i = 1; i <= 4; i++) fire("pointermove", x0, y0 + cell * i);
    fire("pointerup", x0, y0 + cell * 5);
    frames(2);
  });
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "성공!");
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 밀어 넣기: 곧장 떨어뜨리면 처마에 걸리고, 소프트 드롭으로 내린 뒤 옆으로 밀어 넣으면 성공", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  // 첫 밀어 넣기 단계: I 하나, 처마가 빈칸 왼쪽 위를 덮는다
  const first = PUZZLES.find(p => p.kind === "tuck");
  await openPuzzle(page, first.number);
  assert.match(await text(page, "mode-objective"), /밀어 넣어/);
  await runKeys(page, [["Space", 1]]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "실패", "곧장 떨어뜨리면 처마에 걸린다");
  await page.click('#results [data-action="menu"]');
  await openPuzzle(page, first.number);
  // 오른쪽 한 칸 → 소프트 드롭으로 바닥까지(중력 없음: 3프레임에 한 칸) → 왼쪽으로 밀어 처마 아래 → 하드 드롭
  await runKeys(page, [
    ["ArrowRight", 1],
    ["ArrowDown", 70],
    ["ArrowLeft", 1],
    ["Space", 1],
  ]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "성공!");
  assert.deepEqual(errors, []);
  await context.close();
});

test("퍼즐 첫 수 보기와 목록으로: 힌트는 자리와 누를 순서를 보이고, 결과의 '목록으로'는 방금 한 단계에 포커스를 둔 목록을 연다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const spin = PUZZLES.find(p => p.kind === "spin");
  await openPuzzle(page, spin.number);
  assert.equal(await page.locator("#downstack-hint").isVisible(), true, "퍼즐에도 힌트 단추");
  assert.equal(await page.locator("#downstack-hint .btn-label").textContent(), "첫 수 보기");
  await page.click("#downstack-hint");
  // 첫 수는 화면 밖(Worker)에서 찾는다: 찾는 동안 문구가 먼저 보이고, 찾으면 바뀐다
  await page.waitForFunction(
    () => document.getElementById("downstack-status")?.textContent?.startsWith("첫 수 ·"),
    null,
    {
      polling: 50,
    }
  );
  assert.match(await text(page, "downstack-status"), /^첫 수 · .*반시계 회전/);
  assert.equal(await page.locator("#downstack-hint .btn-label").textContent(), "힌트 숨기기");
  await page.click("#downstack-hint");
  assert.equal(await text(page, "downstack-status"), "", "한 번 더 누르면 숨긴다");
  // 결과에서 "목록으로" → 목록이 열리고 방금 한 단계에 포커스
  await runKeys(page, [["Space", 1]]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await page.locator('#results [data-action="menu"] .btn-label').textContent(), "목록으로");
  await page.click('#results [data-action="menu"]');
  // 목록은 클릭 처리가 끝난 뒤에 열린다. 이 판은 그리기 프레임을 멈춰 두었으니 시간 간격으로 기다린다
  await page.waitForFunction(() => document.getElementById("puzzles")?.open, null, { polling: 50 });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-puzzle")), String(spin.number));
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "menu", "목록을 닫으면 첫 화면");
  assert.deepEqual(errors, []);
  await context.close();
});

test("단축키: H는 첫 수 보기, 결과에서 N은 다음 단계", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const first = PUZZLES.find(p => p.kind === "tuck");
  await openPuzzle(page, first.number);
  assert.equal(await page.locator("#downstack-hint kbd[data-key]").textContent(), "H", "단추에 단축키 표시");
  await page.keyboard.press("KeyH");
  // 첫 수는 화면 밖(Worker)에서 찾는다. 이 판은 그리기 프레임을 멈춰 두었으니 시간 간격으로 기다린다
  await page.waitForFunction(
    () => document.getElementById("downstack-status")?.textContent?.startsWith("첫 수 ·"),
    null,
    {
      polling: 50,
    }
  );
  await page.keyboard.press("KeyH");
  assert.equal(await text(page, "downstack-status"), "");
  // 밀어 넣어 성공 → 결과에서 N = 다음 단계
  await runKeys(page, [
    ["ArrowRight", 1],
    ["ArrowDown", 70],
    ["ArrowLeft", 1],
    ["Space", 1],
  ]);
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-title"), "성공!");
  assert.equal(await page.locator('#results [data-action="next-puzzle"] kbd[data-key]').textContent(), "N");
  await page.keyboard.press("KeyN");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.match(await text(page, "session-title"), new RegExp(`퍼즐 ${first.number + 1} `));
  assert.deepEqual(errors, []);
  await context.close();
});

test("결과에서 Esc는 퍼즐 목록: 같은 Esc 입력이 방금 연 목록을 닫지 않는다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  const first = PUZZLES.find(p => p.kind === "tuck");
  await openList(page, "#open-puzzles");
  await page.click(`[data-puzzle="${first.number}"]`);
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  await page.waitForTimeout(200);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.getElementById("puzzles")?.open);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById("puzzles")?.open), true, "열린 채로 남는다");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-puzzle")), String(first.number));
  assert.deepEqual(errors, []);
  await context.close();
});

test("낮은 가로 휴대폰: 퍼즐 보드와 조작을 함께 보고 리플레이 도구를 열어도 타임라인이 보인다", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 568, height: 320 },
    isMobile: true,
    hasTouch: true,
  });
  await context.addInitScript(({ replay, record }) => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    localStorage.setItem("tetrisharp:replay:last", JSON.stringify(replay));
    localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [record] }));
  }, fixture);
  try {
    const page = await context.newPage();
    await page.goto(url);
    const inside = selector =>
      page.locator(selector).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
      });
    await page.tap("#open-daily-puzzle");
    await page.tap("#daily-puzzle-play");
    await page.waitForSelector('body[data-screen="play"]');
    for (const selector of ["#board", '#touchpad [data-touch="HARD"]', '#touchpad [data-touch="CW"]']) {
      assert.ok(await inside(selector), selector);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), 320);
    await page.tap('#touchpad [data-touch="CW"]');
    await page.goto(url);
    await tapHome(page, "#watch-last");
    await page.tap('[data-replay="toggle"]');
    const timeline = page.locator("#replay-progress");
    const before = await timeline.boundingBox();
    assert.equal(await page.locator('[data-replay="share"]').isVisible(), false);
    await page.tap("#replay-more");
    assert.ok(await inside('[data-replay="share"]'));
    assert.ok(await inside('[data-replay="race"]'));
    assert.deepEqual(await timeline.boundingBox(), before);
  } finally {
    await context.close();
  }
});

test("퍼즐 팩: 휴대폰에서 만들고 순서를 바꿔 공유한 뒤, 받은 사람이 이어서 풀 수 있다", async () => {
  const cells = new Uint8Array(PUZZLE_CELLS);
  cells.fill(1, cells.length - 10);
  cells.fill(0, cells.length - 7, cells.length - 3);
  const made = ["첫 판", "두 번째 판"].map((title, index) => ({
    id: `pack-fixture-${index}`,
    code: encodePuzzle({ cells, pieces: "I", title, base: "modern" }),
  }));
  const { context, page, errors } = await openPage(
    entries => {
      localStorage.setItem("tetrisharp:customPuzzles", JSON.stringify({ made: entries }));
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async link => {
            window.copiedPack = link;
          },
        },
      });
    },
    made,
    { viewport: { width: 390, height: 844 }, hasTouch: true }
  );
  const received = await browser.newContext({ locale: "ko-KR" });
  try {
    await tapHome(page, "#open-puzzle-packs");
    await page.tap("#pack-create");
    await page.locator("#pack-title").fill("친구와 도전");
    for (const item of made) {
      await page.locator("#pack-add-stage").scrollIntoViewIfNeeded();
      await page.tap("#pack-add-stage");
      await page.tap(`#pack-add-stage-list [data-value="${item.id}"]`);
    }
    await page.tap("#pack-up-pack-fixture-1");
    await page.tap("#pack-save");
    assert.match(await page.locator("#pack-stage-0").textContent(), /두 번째 판/);
    assert.deepEqual(await page.evaluate(auditInPage), []);
    await page.tap("#pack-share");
    const link = await page.evaluate(() => window.copiedPack);
    assert.match(link, /#pack=1\./);
    assert.deepEqual(errors, []);

    await received.addInitScript(() =>
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
    );
    const friend = await received.newPage();
    await friend.goto(link);
    await friend.locator("#pack-stage-0").click();
    await friend.waitForFunction(() => document.body.dataset.screen === "play");
    await friend.reload();
    await friend.locator("#continue-run").click();
    await friend.waitForFunction(() => document.body.dataset.screen === "play");
    for (const stage of [0, 1]) {
      await friend.waitForTimeout(100);
      await friend.keyboard.press("Space");
      await friend.locator('#results [data-action="menu"]').waitFor();
      assert.match(await friend.locator("#race-result").textContent(), new RegExp(`${stage + 1} / 2단계 완료`));
      const next = friend.locator('[data-action="next-puzzle"]');
      assert.equal(await next.isVisible(), stage === 0);
      if (stage === 0) await next.click();
    }
    await friend.locator('#results [data-action="menu"]').click();
    await friend.locator("#pack-progress").waitFor();
    assert.equal(await friend.locator("#pack-progress").textContent(), "2 / 2단계 완료");
    await friend.goto(link);
    await friend.locator("#pack-progress").waitFor();
    assert.equal(await friend.locator("#pack-progress").textContent(), "2 / 2단계 완료");
    await friend.goto(url + "#pack=invalid");
    await friend.waitForFunction(() => !location.hash);
    assert.match(await friend.locator("#menu-notice").textContent(), /퍼즐 팩을 읽을 수 없었어요/);
  } finally {
    await Promise.all([context.close(), received.close()]);
  }
});
