// 시간차
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { timeShiftInputs, timeShiftSolutions } from "../helpers/time-shift-solutions.mjs";
import { dir, openPage, text, clickHome, tapHome } from "../helpers/app-harness.mjs";

test("시간차: 기록을 되감고 첫 합주를 완성한 뒤 두 범위로 재도전한다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const advance = () => page.evaluate(() => window.advanceFrame());
  const press = async key => {
    await page.keyboard.press(key);
    await advance();
  };
  const next = page.locator('#results [data-action="next-puzzle"]');
  const retry = page.locator('#results [data-action="retry"]');
  try {
    await clickHome(page, '[data-mode="time-shift-1"]');
    await page.click('[data-time-shift-stage="time-shift-1"]');
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "첫 번째 플레이");
    // 첫 합주(2수): O를 한 칸 왼쪽, 다음 O를 한 칸 오른쪽에 기록한다
    await press("ArrowLeft");
    await press("Space");
    await advance();
    await press("ArrowRight");
    await press("Space");
    await advance();
    assert.equal(await text(page, "results-title"), "2수를 기록했어요");
    // 판정은 풀이 Worker에서 끝나면 채워진다
    await page.waitForFunction(
      () => document.getElementById("race-result")?.textContent === "이 기록으로 목표를 이룰 수 있어요.",
      null,
      { polling: 25 }
    );
    assert.match(await next.getAttribute("class"), /btn-primary/);
    assert.match(await next.textContent(), /되감기/);
    await next.click();
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "두 번째 플레이");
    await page.click("#pause-game");
    assert.equal(await text(page, "pause-time-shift-reset"), "처음부터");
    assert.match(await page.locator('#pause [data-action="retry"]').textContent(), /2차 재도전/);
    await page.reload();
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    const solve = async () => {
      for (let i = 0; i < 3; i++) await press("ArrowLeft");
      await press("Space");
      await advance();
      for (let i = 0; i < 3; i++) await press("ArrowRight");
      assert.doesNotMatch(await text(page, "mode-objective"), /지금 놓으면 목표를 달성해요/);
      await press("ArrowRight");
      assert.equal(await text(page, "time-shift-preview-status"), "지금 놓으면 목표를 달성해요.");
      await press("Space");
      assert.equal(await text(page, "results-main"), "현재와 과거 블록이 함께 한 줄을 지웠어요!");
    };
    await solve();
    await retry.click();
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "두 번째 플레이");
    await solve();
    assert.match(await next.textContent(), /다음 단계/);
    await page.click("#time-shift-reset");
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "첫 번째 플레이");
    assert.equal(await text(page, "hud-lines"), "0 / 2");
    // 두 번째 플레이 도중에 첫 배치가 틀렸다고 깨달으면 일시정지에서 바로 첫 번째 플레이로 돌아간다
    await press("ArrowLeft");
    await press("Space");
    await advance();
    await press("ArrowRight");
    await press("Space");
    await advance();
    await next.click();
    await advance();
    await press("Space");
    await advance();
    assert.equal(await text(page, "hud-lines"), "1 / 2");
    await press("KeyP");
    await page.click("#pause-time-shift-reset");
    assert.equal(await text(page, "confirm-title"), "첫 번째 플레이부터 다시 기록할까요?");
    await page.click('#confirm [data-confirm="ok"]');
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "첫 번째 플레이");
    assert.equal(await text(page, "hud-lines"), "0 / 2");
    await press("KeyP");
    assert.equal(await page.locator("#pause-time-shift-reset").count(), 0);
    assert.match(await page.locator('#pause [data-action="retry"]').textContent(), /다시 기록/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("시간차: 모바일 세로·가로에서 터치로 풀고 보드와 안내를 한 화면에 본다", async () => {
  for (const { viewport, locale, first, second, solved } of [
    {
      viewport: { width: 360, height: 740 },
      locale: "en-US",
      first: "First pass",
      second: "Second pass",
      solved: "Solved!",
    },
    {
      viewport: { width: 844, height: 390 },
      locale: "ko-KR",
      first: "첫 번째 플레이",
      second: "두 번째 플레이",
      solved: "성공!",
    },
  ]) {
    const { context, page } = await openPage(null, undefined, { viewport, locale, hasTouch: true, frameClock: true });
    const advance = () => page.evaluate(() => window.advanceFrame());
    const tap = async action => {
      await page.tap(`[data-touch="${action}"]`);
      await advance();
    };
    try {
      await tapHome(page, '[data-mode="time-shift-1"]');
      await page.tap('[data-time-shift-stage="time-shift-1"]');
      await advance();
      assert.equal(await text(page, "hud-lines-label"), first);
      assert.deepEqual(await page.evaluate(auditInPage), []);
      await tap("LEFT");
      await tap("HARD");
      await advance();
      await tap("RIGHT");
      await tap("HARD");
      await advance();
      await page.locator('#results [data-action="next-puzzle"]').tap();
      await advance();
      assert.equal(await text(page, "hud-lines-label"), second);
      assert.deepEqual(await page.evaluate(auditInPage), []);
      const board = await page.locator("#board").boundingBox();
      for (let move = 0; move < 3; move++) await tap("LEFT");
      await tap("HARD");
      await advance();
      assert.deepEqual(await page.locator("#board").boundingBox(), board);
      for (let move = 0; move < 4; move++) await tap("RIGHT");
      assert.match(await text(page, "time-shift-preview-status"), /solve the stage|목표를 달성/);
      assert.deepEqual(await page.locator("#board").boundingBox(), board);
      await tap("HARD");
      assert.equal(await text(page, "results-title"), solved);
      assert.deepEqual(await page.evaluate(auditInPage), []);
      await page.locator('#results [data-action="next-puzzle"]').tap();
      await advance();
      assert.equal(await text(page, "hud-lines-label"), first);
      // 터치: 두 번째 플레이 도중 일시정지 → 처음부터 → 확인으로 첫 번째 플레이에 돌아간다
      await tap("HARD");
      await advance();
      await tap("HARD");
      await advance();
      await page.locator('#results [data-action="next-puzzle"]').tap();
      await advance();
      assert.equal(await text(page, "hud-lines-label"), second);
      await page.tap('[data-touch="PAUSE"]');
      assert.deepEqual(await page.evaluate(auditInPage), []);
      await page.locator("#pause-time-shift-reset").tap();
      await page.locator('#confirm [data-confirm="ok"]').tap();
      await advance();
      assert.equal(await text(page, "hud-lines-label"), first);
    } finally {
      await context.close();
    }
  }
});

test("시간차: 다섯 단계를 완주하고 이어하기와 백업으로 같은 진행을 되살린다", async () => {
  const { context, page, errors, blocked } = await openPage(null, undefined, { frameClock: true, locale: "en-US" });
  const advance = () => page.evaluate(() => window.advanceFrame());
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:run:suspended")));
  const keys = { left: "ArrowLeft", right: "ArrowRight", cw: "ArrowUp", ccw: "KeyZ", rotate: "KeyA", drop: "Space" };
  const placeAt = async move => {
    for (const input of timeShiftInputs(move)) {
      await page.keyboard.press(keys[input]);
      await advance();
    }
    await advance();
  };
  const active = phase => page.waitForFunction(value => document.body.dataset.screen === value, phase, { polling: 25 });
  const restore = async phase => {
    await page.reload();
    await page.click("#continue-run");
    await active(phase);
    await advance();
  };
  const menuRow = '[data-mode="time-shift-1"]';
  const next = page.locator('#results [data-action="next-puzzle"]');
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await clickHome(page, menuRow);
    await page.click('[data-time-shift-stage="time-shift-1"]');
    for (const [index, solution] of timeShiftSolutions.entries()) {
      await advance();
      assert.equal(await text(page, "hud-lines-label"), "First pass");
      const turns = solution.record.length;
      for (let turn = 0; turn < turns; turn++) {
        await placeAt(solution.record[turn]);
        if (index === 0 && turn === 0) {
          // PR #101 형식에는 버전 필드가 없었다.
          await page.click("#pause-game");
          await page.evaluate(() => {
            const key = "tetrisharp:run:suspended";
            const entry = JSON.parse(localStorage.getItem(key));
            delete entry.timeShiftVersion;
            localStorage.setItem(key, JSON.stringify(entry));
          });
          await restore("play");
          assert.equal(await text(page, "hud-lines"), "1 / 2");
        }
      }
      assert.equal(await text(page, "results-title"), `${turns} moves recorded`);
      if (index === 0) {
        assert.equal((await saved()).timeShiftBoundary, "rewind");
        await restore("results");
      }
      await page.keyboard.press("KeyN");
      if (index === 0) {
        const rewound = await saved();
        assert.equal(rewound.steps, 0);
        assert.equal(rewound.timeShiftBoundary, undefined);
        assert.equal(rewound.timeShiftPast.length, turns);
        assert.equal(
          await page.locator("#board").evaluate(board => board.getAnimations().some(a => a.id === "time-shift-rewind")),
          false
        );
        await restore("play");
      } else await advance();
      assert.equal(await text(page, "hud-lines-label"), "Second pass");
      assert.equal(await text(page, "hud-lines"), `0 / ${turns}`);
      for (const [turn, move] of solution.play.entries()) {
        await placeAt(move);
        if (index === timeShiftSolutions.length - 1 && turn === 2) {
          await page.click("#pause-game");
          const before = await saved();
          await restore("play");
          assert.equal(await text(page, "hud-lines"), "3 / 6");
          assert.equal((await saved()).fingerprint, before.fingerprint);
        }
      }
      // 공식 단계를 모두 풀면 마지막 결과는 완주로 알린다
      assert.equal(
        await text(page, "results-title"),
        index < timeShiftSolutions.length - 1 ? "Solved!" : "Time Shift complete!"
      );
      if (index < timeShiftSolutions.length - 1) {
        assert.match(await next.textContent(), /Next stage/);
        await page.keyboard.press("KeyN");
      }
    }
    assert.equal(await next.isVisible(), false);
    assert.match(await text(page, "results-main"), /sixth past piece/);
    await page.click('#results [data-action="menu"]');
    await page.locator("#time-shift-stages[open]").waitFor();
    assert.equal(
      await page.locator("#time-shift-stages [data-time-shift-stage]:not(:disabled)").count(),
      timeShiftSolutions.length
    );
    assert.deepEqual(await page.evaluate(auditInPage), []);
    await page.keyboard.press("Escape");
    assert.equal(
      await text(page, "time-shift-progress"),
      `${timeShiftSolutions.length} / ${timeShiftSolutions.length}`
    );

    await page.click("#open-settings");
    await page.click('#settings .dialog-tabs [data-value="data"]');
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-backup")]);
    const file = path.join(dir, "time-shift-backup.json");
    await download.saveAs(file);
    assert.equal(
      JSON.parse(fs.readFileSync(file, "utf8")).data["time-shift:progress"].length,
      timeShiftSolutions.length
    );

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.setInputFiles("#backup-file", file);
    await page.click("#ask-ok");
    // 앱 프레임은 수동으로 진행하지만 확인창 닫기와 백업 복원은 비동기로 끝난다.
    await page.waitForFunction(
      () => document.getElementById("menu-notice")?.textContent.includes("Backup loaded"),
      null,
      { polling: 25 }
    );
    assert.equal(
      await text(page, "time-shift-progress"),
      `${timeShiftSolutions.length} / ${timeShiftSolutions.length}`
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
  } finally {
    await context.close();
  }
});

test("시간차: 게임패드로 놓고 되감아 다음 단계로 간다", async () => {
  const { context, page } = await openPage(
    () => {
      window.padButtons = [];
      Object.defineProperty(navigator, "getGamepads", {
        value: () => [{ buttons: Array.from({ length: 17 }, (_, i) => window.padButtons.includes(i)), axes: [] }],
      });
    },
    undefined,
    { frameClock: true }
  );
  const advance = () => page.evaluate(() => window.advanceFrame());
  const tap = async button => {
    await page.evaluate(i => {
      window.padButtons = [i];
      window.advanceFrame();
      window.padButtons = [];
      window.advanceFrame();
    }, button);
  };
  try {
    await clickHome(page, '[data-mode="time-shift-1"]');
    await page.click('[data-time-shift-stage="time-shift-1"]');
    await advance();
    // 블록이 나올 때까지 한 프레임 기다린다(떨어뜨린 뒤에도 같다. 그 사이 입력은 받지 않는다)
    await advance();
    await tap(14);
    await tap(12);
    await advance();
    await tap(15);
    await tap(12);
    assert.equal(await text(page, "results-title"), "2수를 기록했어요");
    await tap(0);
    await tap(0);
    assert.equal(await text(page, "hud-lines-label"), "두 번째 플레이");
    // 되감기를 누른 A(반시계 회전 버튼)가 새 판의 첫 블록을 돌리지 않는다
    await advance();
    for (let i = 0; i < 3; i++) await tap(14);
    await tap(12);
    await advance();
    for (let i = 0; i < 4; i++) await tap(15);
    await tap(12);
    assert.equal(await text(page, "results-title"), "성공!");
    await tap(0);
    await tap(0);
    assert.match(await text(page, "session-title"), /먼저 지워야 열리는 길/);
  } finally {
    await context.close();
  }
});

test("시간차: 저장된 단계 버전이 다르면 이유를 표시한다", async () => {
  const { context, page } = await openPage();
  try {
    await clickHome(page, '[data-mode="time-shift-1"]');
    await page.click('[data-time-shift-stage="time-shift-1"]');
    await page.click("#pause-game");
    await page.evaluate(() => {
      const key = "tetrisharp:run:suspended";
      const saved = JSON.parse(localStorage.getItem(key));
      saved.id += "-incompatible";
      saved.timeShiftVersion++;
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await page.reload();
    assert.equal(await page.locator("#continue-run").isVisible(), false);
    assert.match(await text(page, "menu-notice"), /현재 버전과 맞지 않아요/);
  } finally {
    await context.close();
  }
});

test("시간차 실패 결과: 상태가 크게 보이고 재도전 버튼과 단축키는 한 줄에 들어간다", async () => {
  for (const { viewport, locale, hasTouch } of [
    { viewport: { width: 958, height: 951 }, locale: "ko-KR", hasTouch: false },
    { viewport: { width: 460, height: 575 }, locale: "ko-KR", hasTouch: false },
    { viewport: { width: 360, height: 640 }, locale: "en-US", hasTouch: false },
    { viewport: { width: 667, height: 375 }, locale: "en-US", hasTouch: true },
  ]) {
    const { context, page } = await openPage(null, undefined, { frameClock: true, viewport, locale, hasTouch });
    const drops = async () => {
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press("Space");
        await page.evaluate(() => {
          window.advanceFrame();
          window.advanceFrame();
        });
      }
    };
    try {
      await clickHome(page, '[data-mode="time-shift-1"]');
      await page.click('[data-time-shift-stage="time-shift-1"]');
      await drops();
      // 제자리에 떨어뜨리기만 한 기록은 되감기 전에 풀 수 없다고 알리고 다시 기록을 주 버튼으로 올린다(풀이 Worker)
      await page.waitForFunction(
        pattern => new RegExp(pattern).test(document.getElementById("race-result")?.textContent ?? ""),
        locale === "ko-KR" ? "이 기록으로는 목표를 이룰 수 없어요" : "can't solve the stage",
        { polling: 25 }
      );
      assert.match(await page.locator('#results [data-action="retry"]').getAttribute("class"), /btn-primary/);
      assert.doesNotMatch(
        await page.locator('#results [data-action="next-puzzle"]').getAttribute("class"),
        /btn-primary/
      );
      await page.click('#results [data-action="next-puzzle"]');
      await drops();
      const ko = locale === "ko-KR";
      assert.match(await text(page, "results-title"), ko ? /^실패$/ : /^Fail/);
      assert.match(
        await text(page, "results-main"),
        ko ? /2턴.*같은 줄에 모으지 못했어요/ : /2 turns.*from both passes/
      );
      const size = id => page.locator(`#${id}`).evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      assert.ok((await size("results-title")) >= 1.5 * (await size("results-main")));
      assert.equal(
        await page.locator('#results [data-action="retry"] .btn-label').textContent(),
        ko ? "2차 재도전" : "Retry pass 2"
      );

      const buttons = page.locator('#results [data-action="retry"], #time-shift-reset, #results [data-action="menu"]');
      for (const button of await buttons.all()) {
        const layout = await button.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el.querySelector(".btn-label"));
          const text = range.getBoundingClientRect();
          const bounds = el.getBoundingClientRect();
          const key = el.querySelector(".keycap")?.getBoundingClientRect();
          return {
            lines: range.getClientRects().length,
            fits: text.left >= bounds.left && text.right <= bounds.right,
            clear: !key?.width || text.right <= key.left,
          };
        });
        assert.deepEqual(layout, { lines: 1, fits: true, clear: true });
      }
      assert.deepEqual(await page.evaluate(auditInPage), []);
    } finally {
      await context.close();
    }
  }
});

test("시간차 한 수 체험은 공식 진행을 건드리지 않고 두 배치의 차이를 보여 준다", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    frameClock: true,
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  const advance = () => page.evaluate(() => window.advanceFrame());
  const tap = async action => {
    await page.tap(`[data-touch="${action}"]`);
    await advance();
  };
  try {
    await tapHome(page, '[data-mode="time-shift-1"]');
    assert.match(await page.locator("#time-shift-stages .dialog-body").textContent(), /한 수 체험/);
    assert.deepEqual(await page.evaluate(auditInPage), []);
    await page.tap("#time-shift-demo");
    await advance();
    assert.match(await text(page, "mode-objective"), /점선/);
    for (let i = 0; i < 4; i++) await tap("LEFT");
    await tap("HARD");
    assert.equal(await text(page, "results-title"), "실패");
    await page.locator('#results [data-action="retry"]').tap();
    await advance();
    await tap("LEFT");
    await tap("LEFT");
    await tap("HARD");
    assert.equal(await text(page, "results-title"), "성공!");
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:time-shift:progress")), null);
    await page.locator('#results [data-action="next-puzzle"]').tap();
    await advance();
    assert.equal(await text(page, "hud-lines-label"), "첫 번째 플레이");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("시간차 친구 도전은 링크와 코드로 열리고 진행 중인 판을 보존할 수 있다", async () => {
  const sender = await openPage(null, undefined, { frameClock: true });
  const friend = await openPage(null, undefined, { frameClock: true, locale: "en-US" });
  const advance = page => page.evaluate(() => window.advanceFrame());
  const press = async (page, key) => {
    await page.keyboard.press(key);
    await advance(page);
  };
  const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:run:suspended")));
  try {
    await clickHome(sender.page, '[data-mode="time-shift-1"]');
    await sender.page.click('[data-time-shift-stage="time-shift-1"]');
    await advance(sender.page);
    await press(sender.page, "ArrowLeft");
    await press(sender.page, "Space");
    await advance(sender.page);
    await press(sender.page, "ArrowRight");
    await press(sender.page, "Space");
    await advance(sender.page);
    await sender.page.setViewportSize({ width: 320, height: 568 });
    await sender.page.click('#results [data-action="export"]');
    assert.deepEqual(await sender.page.evaluate(auditInPage), []);
    const field = sender.page.locator("#time-shift-share-code");
    const code = await field.inputValue();
    assert.match(code, /^TS1-/);
    await sender.page.click("#time-shift-copy-link");
    const link = await field.inputValue();
    assert.equal(new URL(link).hash, `#time-shift=${code}`);
    await sender.page.click("#time-shift-close");
    assert.equal(await text(sender.page, "results-title"), "2수를 기록했어요");

    await clickHome(friend.page, '[data-mode="time-shift-1"]');
    await friend.page.click('[data-time-shift-stage="time-shift-1"]');
    await advance(friend.page);
    await friend.page.click("#pause-game");
    const original = await saved(friend.page);
    await friend.page.goto(link);
    await friend.page.click("#time-shift-accept");
    await friend.page.click("#ask-cancel");
    assert.equal((await saved(friend.page)).id, original.id);

    await friend.page.setViewportSize({ width: 320, height: 568 });
    await clickHome(friend.page, '[data-mode="time-shift-1"]');
    assert.deepEqual(await friend.page.evaluate(auditInPage), []);
    await friend.page.click("#time-shift-paste");
    assert.deepEqual(await friend.page.evaluate(auditInPage), []);
    const input = friend.page.locator("#time-shift-code");
    await input.fill("TS1-invalid");
    await input.press("Enter");
    assert.match(await friend.page.locator("#time-shift-stages .notice-slot").textContent(), /Could not read/);
    await input.fill(code);
    await input.press("Enter");
    assert.deepEqual(await friend.page.evaluate(auditInPage), []);
    await friend.page.click("#time-shift-accept");
    await friend.page.click("#ask-ok");
    await friend.page.waitForFunction(() => document.body.dataset.screen === "play", null, { polling: 25 });
    await advance(friend.page);
    assert.match(await text(friend.page, "session-title"), /Friend challenge/);
    assert.equal(await text(friend.page, "hud-lines-label"), "Second pass");
    await friend.page.click("#pause-game");
    assert.equal((await saved(friend.page)).timeShiftSource, "friend");
    await friend.page.reload();
    await friend.page.click("#continue-run");
    await friend.page.waitForFunction(() => document.body.dataset.screen === "play", null, { polling: 25 });
    await advance(friend.page);
    for (let i = 0; i < 3; i++) await press(friend.page, "ArrowLeft");
    await press(friend.page, "Space");
    await advance(friend.page);
    for (let i = 0; i < 4; i++) await press(friend.page, "ArrowRight");
    await press(friend.page, "Space");
    assert.equal(await text(friend.page, "results-title"), "Solved!");
    assert.equal(await friend.page.locator('#results [data-action="next-puzzle"]').isVisible(), false);
    assert.equal(await friend.page.evaluate(() => localStorage.getItem("tetrisharp:time-shift:progress")), null);
    assert.deepEqual([...sender.errors, ...friend.errors, ...sender.blocked, ...friend.blocked], []);
  } finally {
    await Promise.all([sender.context.close(), friend.context.close()]);
  }
});

test("시간차 코드 입력의 포커스 윤곽선이 대화상자의 스크롤 영역에 들어간다", async () => {
  const { context, page } = await openPage(null, undefined, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    await tapHome(page, '[data-mode="time-shift-1"]');
    await page.tap("#time-shift-paste");
    const input = page.locator("#time-shift-code");
    const checkOutline = () =>
      input.evaluate(el => {
        const scroll = el.closest(".dialog-body");
        const outer = scroll.getBoundingClientRect();
        const bounds = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const distance = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        const x = outer.left + scroll.clientLeft;
        const y = outer.top + scroll.clientTop;
        return {
          focused: document.activeElement === el,
          visible: style.outlineStyle === "solid" && parseFloat(style.outlineWidth) > 0,
          fits:
            bounds.top - distance >= y &&
            bounds.left - distance >= x &&
            bounds.bottom + distance <= y + scroll.clientHeight &&
            bounds.right + distance <= x + scroll.clientWidth,
        };
      });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    assert.deepEqual(await checkOutline(), { focused: true, visible: true, fits: true });

    // 화면 키보드가 차지하는 공간만큼 사용할 수 있는 화면을 줄인다.
    await page.setViewportSize({ width: 390, height: 360 });
    await page.keyboard.press("Tab");
    await input.tap();
    assert.deepEqual(await checkOutline(), { focused: true, visible: true, fits: true });
  } finally {
    await context.close();
  }
});
