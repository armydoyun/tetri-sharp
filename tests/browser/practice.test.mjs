// 연습·훈련·입문 코스
import { test } from "node:test";
import assert from "node:assert/strict";
import { openPage, text, openList, startMode, clickHome } from "../helpers/app-harness.mjs";

test("연습: 메뉴에서 고르면 시작하고, 놓을 때마다 성공/시도를 센다", async () => {
  const { context, page, errors } = await openPage();
  await openList(page, "#open-practice");
  assert.equal(await page.locator("#practice .menu-row").count(), 12);
  assert.equal(await page.locator('[data-drill="double"]').isVisible(), true);
  await page.click('[data-drill="tsd"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, {
    timeout: 3000,
  });
  assert.equal(await text(page, "hud-lines-label"), "성공");
  assert.equal(await text(page, "hud-lines"), "0 / 0");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.getElementById("hud-lines")?.textContent === "0 / 1", null, {
    timeout: 3000,
  });
  assert.deepEqual(errors, []);
  await context.close();
});

test("파내기 훈련: 단계 선택, 두 가지 힌트, 같은 판 재시작 후 힌트 없이 클리어", async () => {
  const { context, page, errors } = await openPage(null, undefined, { frameClock: true });
  const press = code =>
    page.evaluate(key => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: key, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { code: key, cancelable: true }));
      window.advanceFrame();
    }, code);
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await openList(page, "#open-practice");
    await page.click('[data-drill="downstack"]');
    const stages = page.locator("[data-downstack]");
    assert.equal(await stages.count(), 6);
    for (const width of [390, 624, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(
        await stages.evaluateAll(rows =>
          rows.every(row => {
            const title = row.querySelector(".menu-text");
            const chevron = row.querySelector(".icon");
            const bounds = title.getBoundingClientRect();
            return bounds.width > row.clientWidth * 0.65 && bounds.right <= chevron.getBoundingClientRect().left;
          })
        ),
        `제목이 행의 가용 너비를 쓴다 · ${width}px`
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('[data-downstack="downstack-1"]');
    await page.evaluate(() => window.advanceFrame());
    const hint = page.locator("#downstack-hint");
    assert.equal(await text(page, "hud-lines"), "2");
    await hint.click();
    assert.match(await text(page, "downstack-status"), /열린 칸/);
    await hint.click();
    assert.match(await text(page, "downstack-status"), /피스를 놓을 수 있는/);
    await press("ArrowLeft");
    await press("Space");
    assert.equal(await text(page, "results-title"), "실패");
    assert.equal(await text(page, "results-main"), "쓰레기 줄이 남았어요");

    await page.click('#results [data-action="retry"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "downstack-status"), "");
    await hint.click();
    await page.click("#downstack-retry");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "downstack-status"), "");
    assert.equal(await text(page, "hud-lines"), "2");
    await press("Space");
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await text(page, "results-main"), "쓰레기 줄을 모두 지웠어요!");
    await page.click('#results [data-action="next-puzzle"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-lines"), "4");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("입문 코스 완료 표시와 수동 Sprint 시도 기록을 볼 수 있다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const play = codes =>
    page.evaluate(keys => {
      for (const code of keys) {
        window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
        window.advanceFrame();
      }
    }, codes);
  try {
    await page.click("#open-help");
    await page.getByRole("button", { name: "기본 조작 연습" }).click();
    for (const [index, code] of ["ArrowLeft", "ArrowUp", "KeyC", "Space"].entries()) {
      await play([code]);
      assert.equal(await text(page, "results-title"), "성공!");
      if (index < 3) await page.click('#results [data-action="next-puzzle"]');
    }
    await page.click('#results [data-action="menu"]');
    await openList(page, "#open-practice");
    await page.click('[data-drill="intro"]');
    assert.equal(
      await page
        .locator("[data-practice-stage] small")
        .allTextContents()
        .then(a => a.filter(t => t === "완료").length),
      4
    );
    await page.click("#practice-close");
    await page.evaluate(() =>
      localStorage.setItem(
        "tetrisharp:sprint:history",
        JSON.stringify({
          "sprint40|modern": [
            { frames: 3600, cleared: true },
            { frames: 4800, cleared: true },
          ],
        })
      )
    );
    await startMode(page, "sprint40");
    await play(Array(30).fill("Space"));
    await page.click('#results [data-action="menu"]');
    await clickHome(page, "#open-records");
    await page.click("#sprint-history summary");
    assert.equal(await page.locator("#sprint-history .sprint-dnf").count(), 1);
    assert.equal(await page.locator(".sprint-history-chart li").count(), 3);
    assert.match(await text(page, "sprint-history"), /중앙값 1:10\.00/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("CPU 대전 입문: 즉시 재시도하고 공격·상쇄·전송 수를 비교한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      window.foldingBars = 0;
      const fill = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
        if (this.canvas.id === "board" && this.globalAlpha === 0.83 && width < height / 3) window.foldingBars++;
        return fill.call(this, x, y, width, height);
      };
    },
    undefined,
    { frameClock: true }
  );
  const play = codes =>
    page.evaluate(keys => {
      for (const code of keys) {
        window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
        window.advanceFrame();
      }
    }, codes);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await openList(page, "#open-practice");
    await page.click('[data-drill="battle-training"]');
    assert.equal(await page.locator("[data-practice-stage]").count(), 3);
    await page.click('[data-practice-stage="battle-lesson-1"]');
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
    await play(["ArrowUp", "ArrowLeft", "Space"]);
    assert.equal(await text(page, "race-result"), "공격 4줄 · 상쇄 0줄 · 상대에게 4줄");

    await page.click('#results [data-action="next-puzzle"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-lines"), "4");
    await play(["Space"]);
    assert.equal(await text(page, "results-title"), "실패");
    assert.equal(await page.evaluate(() => window.foldingBars), 0, "그대로 받은 가비지는 접히지 않는다");
    assert.match(await text(page, "results-stats"), /받은 쓰레기4/);
    await page.click('#results [data-action="retry"]');
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
    await play(["ArrowUp", ...Array(4).fill("ArrowLeft"), "Space"]);
    assert.equal(await text(page, "race-result"), "공격 4줄 · 상쇄 4줄 · 상대에게 0줄");
    assert.equal(await page.evaluate(() => window.foldingBars), 4, "상쇄한 네 줄만 접힌다");

    await page.click('#results [data-action="next-puzzle"]');
    await play(["ArrowUp", ...Array(3).fill("ArrowRight"), "Space"]);
    assert.equal(await text(page, "race-result"), "공격 4줄 · 상쇄 2줄 · 상대에게 2줄");
    assert.equal(await page.locator('#results [data-action="next-puzzle"]').isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("빌드 연습: 빈칸·배치 힌트, 초기화와 힌트 없는 4줄 완주", async () => {
  const { context, page, errors } = await openPage(null, undefined, { frameClock: true });
  const play = codes =>
    page.evaluate(keys => {
      for (const code of keys) {
        window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
        window.advanceFrame();
      }
    }, codes);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await openList(page, "#open-practice");
    await page.click('[data-drill="build-training"]');
    assert.equal(await page.locator("[data-practice-stage]").count(), 2);
    await page.click('[data-practice-stage="build-lesson-1"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-lines"), "10");
    await page.click("#downstack-hint");
    assert.match(await text(page, "downstack-status"), /점선 열/);
    await page.click("#downstack-hint");
    assert.match(await text(page, "downstack-status"), /놓을 수 있는 자리/);
    await play([...Array(4).fill("ArrowLeft"), "Space"]);
    assert.equal(await text(page, "hud-lines"), "9");
    await page.click("#downstack-retry");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-lines"), "10");
    assert.equal(await text(page, "downstack-status"), "");

    await play([4, 2, 4, 2].flatMap(count => [...Array(count).fill("ArrowLeft"), "Space"]));
    await play(Array.from({ length: 4 }, () => ["ArrowRight", "Space"]).flat());
    await play([3, 4].flatMap(count => ["ArrowUp", ...Array(count).fill("ArrowRight"), "Space"]));
    assert.equal(await text(page, "results-title"), "성공!");
    const progress = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:practice:progress")));
    assert.equal(progress["build-lesson-1"], "no-hints");
    await page.click('#results [data-action="next-puzzle"]');
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-lines"), "3");
    assert.match(await text(page, "session-title"), /T스핀 더블 자리/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("피네스 훈련: 같은 문제를 더 적은 입력으로 다시 풀고 다음 목표로 이동한다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem(
      "tetrisharp:settings",
      JSON.stringify({
        access: { countdown: "off" },
        keymap: { LEFT: ["KeyF"], RIGHT: ["KeyJ"], HARD: ["Space"] },
      })
    );
  });
  try {
    await openList(page, "#open-practice");
    await page.click('[data-drill="finesse-lesson"]');
    await page.click('[data-practice-stage="finesse-lesson-1"]');
    const play = () => page.waitForFunction(() => document.body.dataset.screen === "play");
    const drop = async () => {
      await page.keyboard.press("Space");
      await page.waitForFunction(() => document.body.dataset.screen === "results");
    };
    const tap = async key => {
      await page.keyboard.press(key);
      await page.waitForTimeout(35);
    };
    await play();
    await page.waitForTimeout(50);
    assert.match(await text(page, "session-title"), /1 \/ 10/);
    await drop();
    await page.click('[data-action="next-puzzle"]');
    await play();
    await page.waitForTimeout(50);
    await drop();
    assert.equal(await text(page, "results-title"), "실패");
    assert.equal(await text(page, "results-main"), "목표와 다른 칸에 놓았어요");
    assert.equal(await page.locator('[data-action="next-puzzle"]').isVisible(), false);
    assert.match(await text(page, "results-stats"), /F, Space/);
    await page.click('#results [data-action="retry"]');
    await play();
    await page.waitForTimeout(50);
    for (const key of ["KeyF", "KeyJ", "KeyF"]) await tap(key);
    await drop();
    assert.match(await text(page, "results-stats"), /내 입력 3회 · 최소 1회/);
    await page.click('#results [data-action="retry"]');
    await play();
    await page.waitForTimeout(50);
    assert.match(await text(page, "session-title"), /2 \/ 10/);
    await tap("KeyF");
    await drop();
    assert.match(await text(page, "results-stats"), /내 입력 1회 · 최소 1회/);
    assert.equal(await page.locator('[data-action="next-puzzle"]').isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("연습 목록으로: 연습 중 일시정지의 '목록으로'는 그 연습 줄에 포커스를 둔 목록을 연다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await openList(page, "#open-practice");
  await page.click('[data-drill="pc"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator('#pause [data-action="menu"] .btn-label').textContent(), "목록으로");
  await page.click('#pause [data-action="menu"]');
  // 진행 중인 판이면 묻는다
  await page.waitForFunction(() => document.getElementById("confirm-title")?.textContent === "연습 목록으로 갈까요?");
  await page.click('[data-confirm="ok"]');
  await page.waitForFunction(() => document.getElementById("practice")?.open);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-drill")), "pc");
  assert.deepEqual(errors, []);
  await context.close();
});

test("휴대폰 세로의 자유 연습은 설명·정보 칸·되돌리기까지 한 화면에 들어간다", async () => {
  for (const [locale, font, touch] of [
    ["ko-KR", null, true],
    ["en-US", "DejaVu Sans", true],
    ["en-US", null, false],
  ])
    for (const [width, height] of [
      [360, 640],
      [390, 844],
    ]) {
      const { context, page, errors } = await openPage(
        () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
        undefined,
        { locale, viewport: { width, height }, hasTouch: touch, isMobile: touch }
      );
      if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
      await openList(page, "#open-practice");
      await page.click('[data-drill="finesse"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      const where = `${locale} ${font ?? "기본 글꼴"} ${touch ? "터치" : "키보드"} ${width}×${height}`;
      const layout = () =>
        page.evaluate(() => ({
          page: document.documentElement.scrollHeight,
          screen: innerHeight,
          board: document.getElementById("board").getBoundingClientRect().height,
        }));
      await page.waitForFunction(() => document.documentElement.scrollHeight <= innerHeight, null, { timeout: 3000 });
      const before = await layout();
      // 판을 두어도(수치가 바뀌어도) 보드는 그대로다
      await page.keyboard.press("Space");
      await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1");
      assert.deepEqual(await layout(), before, where);
      assert.ok(before.board > height * 0.4, `${where}: 보드 ${before.board}px`);
      assert.deepEqual(errors, []);
      await context.close();
    }
});
