// 판 조작: 키보드·게임패드·터치·제스처, 다시 시작
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePuzzle, PUZZLE_CELLS } from "../../js/modes/custom-puzzle.js";
import {
  url,
  browser,
  openPage,
  text,
  visible,
  openList,
  startMode,
  rects,
  clickHome,
} from "../helpers/app-harness.mjs";

test("메뉴 → Sprint 40L: 하드 드롭·홀드·일시정지·재시작", async () => {
  const { context, page, errors } = await openPage();
  assert.equal(await visible(page, "menu"), true, "처음에는 모드 선택 화면");
  await startMode(page, "sprint40");
  assert.equal(await text(page, "hud-lines-label"), "남은 줄");
  assert.equal(await text(page, "hud-lines"), "40");

  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
  }
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "3", null, {
    timeout: 3000,
  });

  await page.keyboard.press("KeyC");
  await page.waitForTimeout(100);
  assert.equal(await text(page, "hud-pieces"), "3", "홀드는 피스를 고정하지 않는다");

  await page.keyboard.press("Escape");
  assert.equal(await visible(page, "pause"), true, "일시정지 화면");
  const frozen = await text(page, "hud-time");
  await page.waitForTimeout(200);
  assert.equal(await text(page, "hud-time"), frozen, "일시정지 중에는 시간이 멈춘다");
  await page.keyboard.press("Escape");
  assert.equal(await visible(page, "pause"), false);

  // R은 바로 지우지 않고 묻는다. 기본 포커스는 "계속하기"라 Space를 눌러도 다시 시작하지 않는다.
  await page.keyboard.press("KeyR");
  assert.equal(await visible(page, "confirm"), true, "다시 시작할지 묻는다");
  assert.equal(await text(page, "hud-pieces"), "3", "아직 그대로");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-confirm")), "cancel");
  await page.keyboard.press("Escape");
  assert.equal(await visible(page, "confirm"), false);
  assert.equal(await visible(page, "pause"), false, "진행 중 시작한 확인을 취소하면 바로 이어서 한다");
  await page.keyboard.press("Escape");

  // 일시정지 중 R → 묻고, R을 한 번 더 누르면 다시 시작
  await page.keyboard.press("KeyR");
  assert.equal(await visible(page, "confirm"), true);
  await page.keyboard.press("KeyR");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "0", null, {
    timeout: 3000,
  });
  assert.equal(await visible(page, "countdown"), true, "다시 카운트다운");
  assert.deepEqual(errors, []);
  await context.close();
});

test("로고: 게임 중이면 물은 뒤 첫 화면으로, 결과 화면에서는 바로 첫 화면으로", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "endless");
  await page.keyboard.press("Space");
  await page.click("#go-home");
  assert.equal(await visible(page, "confirm"), true);
  assert.equal(await text(page, "confirm-title"), "첫 화면으로 갈까요?");
  await page.click('[data-confirm="cancel"]');
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play", "취소하면 판이 남아 있다");
  await page.click("#go-home");
  await page.click('[data-confirm="ok"]');
  assert.equal(await visible(page, "menu"), true);

  // 끝난 판: 묻지 않는다. 결과 화면의 R도 바로 다시 시작
  await startMode(page, "endless");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  await page.keyboard.press("KeyR");
  assert.equal(await visible(page, "confirm"), false, "결과 화면에서는 묻지 않는다");
  await page.waitForFunction(
    () => document.body.dataset.screen === "countdown" || document.body.dataset.screen === "play"
  );
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]');
  await startMode(page, "endless");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  await page.click("#go-home");
  assert.equal(await visible(page, "menu"), true, "결과 화면에서 로고를 누르면 바로 첫 화면");
  assert.deepEqual(errors, []);
  await context.close();
});

test("막히면 결과 화면이 뜨고, Space 연타로 건너뛰지 않으며, Esc로 메뉴", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "endless");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  assert.equal(await text(page, "results-title"), "게임 오버");
  const pieces = await text(page, "hud-pieces");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  assert.equal(await visible(page, "results"), true, "Space로는 다시 시작하지 않는다");
  assert.equal(await text(page, "hud-pieces"), pieces);
  await page.keyboard.press("Escape");
  assert.equal(await visible(page, "menu"), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("Ultra: 남은 시간이 줄어들고 하드 드롭으로 점수가 오른다, 다른 모드에서 시작할 수 있다", async () => {
  const { context, page, errors } = await openPage();
  // 규칙 원정은 퍼즐·연습 탭, 오늘의 도전은 플레이 탭의 "오늘"로 옮겼다
  assert.equal(await page.locator("#more-mode-list .menu-row").count(), 11);
  await startMode(page, "ultra");
  assert.equal(await text(page, "hud-time-label"), "남은 시간");
  await page.waitForTimeout(300);
  assert.ok((await text(page, "hud-time")) < "2:00.00", "카운트다운이 아니라 남은 시간이 줄어든다");
  assert.equal(await text(page, "hud-score"), "0");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => Number(document.getElementById("hud-score")?.textContent) > 0, null, {
    timeout: 3000,
  });
  assert.equal(await text(page, "hud-level"), "1");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Dig: 쓰레기 10줄로 시작, 키 안내는 규칙에 따라 하드 드롭·홀드를 숨긴다", async () => {
  const { context, page, errors } = await openPage();
  assert.match(await text(page, "key-help"), /하드 드롭/);
  await page.click('[data-rules="retro"]');
  const help = await text(page, "key-help");
  assert.doesNotMatch(help, /하드 드롭/);
  assert.doesNotMatch(help, /홀드/);
  await page.click('[data-rules="modern"]');
  await startMode(page, "dig");
  assert.equal(await text(page, "hud-lines-label"), "남은 쓰레기");
  assert.equal(await text(page, "hud-lines"), "10");
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임패드: A로 메뉴 선택, 십자키 위로 하드 드롭, Start로 일시정지", async () => {
  // 가짜 패드: window.__pad.pressed에 버튼 번호를 넣으면 눌린 것으로 보인다.
  const { context, page, errors } = await openPage(() => {
    window.__pad = { pressed: new Set() };
    const make = () => ({
      id: "test pad",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const on = window.__pad.pressed.has(i);
        return { pressed: on, touched: on, value: on ? 1 : 0 };
      }),
    });
    Object.defineProperty(navigator, "getGamepads", { value: () => [make()] });
  });
  const tap = async button => {
    await page.evaluate(b => window.__pad.pressed.add(b), button);
    await page.waitForTimeout(80);
    await page.evaluate(b => window.__pad.pressed.delete(b), button);
    await page.waitForTimeout(80);
  };
  assert.equal(await page.locator('#key-help [aria-label="게임패드"]').count(), 1, "연결되면 패드 안내가 보인다");
  for (let i = 0; i < 5; i++) await tap(13); // Sprint → 분량 → Endless → 시작 레벨 → CPU 대전 → 다른 모드
  assert.equal(await page.locator(":focus").getAttribute("id"), "more-modes-toggle");
  await tap(0);
  assert.equal(await page.locator('#more-mode-list [data-mode="marathon"]').isVisible(), true);
  await tap(13);
  assert.equal(await page.locator(":focus").getAttribute("data-mode"), "marathon");
  await tap(12);
  await tap(0);
  assert.equal(await page.locator('#more-mode-list [data-mode="marathon"]').isVisible(), false);
  for (let i = 0; i < 4; i++) await tap(12); // 분량 선택
  assert.equal(await page.locator(":focus").getAttribute("id"), "amount-sprint");
  // 목록을 열고 아래로 옮겨 고른 뒤, 다시 열어 40줄로 되돌린다
  for (const [step, id] of [
    [13, "sprint100"],
    [12, "sprint40"],
  ]) {
    await tap(0);
    assert.equal(await page.locator("#amount-sprint-list").count(), 1);
    await tap(step);
    await tap(0);
    assert.equal(await page.locator("#amount-sprint-list").count(), 0);
    assert.equal(await page.locator('button[data-family="sprint"]').getAttribute("data-mode"), id);
    assert.equal(await page.locator(":focus").getAttribute("id"), "amount-sprint");
  }
  await tap(12); // 다시 Sprint
  await tap(0); // A: 선택
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, {
    timeout: 3000,
  });
  assert.equal(await text(page, "hud-lines-label"), "남은 줄", "Sprint가 시작됐다");
  await tap(12);
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, {
    timeout: 3000,
  });
  await tap(9);
  assert.equal(await visible(page, "pause"), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임패드 버튼 바꾸기: 설정에서 칸을 누르고 패드 버튼을 누르면 그 버튼으로 동작한다", async () => {
  const { context, page, errors } = await openPage(() => {
    window.__pad = { pressed: new Set() };
    const make = () => ({
      id: "test pad",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const on = window.__pad.pressed.has(i);
        return { pressed: on, touched: on, value: on ? 1 : 0 };
      }),
    });
    Object.defineProperty(navigator, "getGamepads", { value: () => [make()] });
  });
  const tap = async button => {
    await page.evaluate(b => window.__pad.pressed.add(b), button);
    await page.waitForTimeout(80);
    await page.evaluate(b => window.__pad.pressed.delete(b), button);
    await page.waitForTimeout(80);
  };
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="pad"]');
  // 하드 드롭 첫 칸을 RB(5)로
  await page.click('.key-slot[data-kind="pad"][data-action="HARD"][data-slot="0"]');
  await tap(5);
  assert.equal(await page.locator('.key-slot[data-kind="pad"][data-action="HARD"][data-slot="0"]').textContent(), "RB");
  assert.match(await text(page, "settings-notice"), /홀드/, "홀드에서 옮겼다고 알린다");
  await page.click("#settings-close");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await startMode(page, "sprint40");
  await tap(5);
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, {
    timeout: 3000,
  });
  assert.deepEqual(errors, []);
  await context.close();
});

test("터치 버튼: 켜면 보드 아래에 보이고, 누르면 조작된다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 412, height: 860 }, hasTouch: true });
  await context.addInitScript(() => localStorage.setItem("tetrisharp:settings", JSON.stringify({ touch: "on" })));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await page.locator("#key-help").isVisible(), false, "키보드 안내는 숨긴다");
  await page.tap('[data-mode="sprint40"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, {
    timeout: 3000,
  });
  assert.equal(await page.locator("#touchpad").isVisible(), true);
  const pad = await rects(page, ["#touchpad", "#board"]);
  assert.ok(pad["#touchpad"][1] >= pad["#board"][1] + pad["#board"][3], "보드 아래");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
    "정보 칸·보드·터치 버튼이 한 화면에 들어간다"
  );
  await page.tap('[data-touch="HARD"]');
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, {
    timeout: 3000,
  });
  await page.tap('[data-touch="PAUSE"]');
  assert.equal(await visible(page, "pause"), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("터치 입력: 두 손가락과 버튼 밖 해제를 처리하고 낮은 가로 대전에서도 드롭한다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 390, height: 844 }, hasTouch: true });
  await context.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ touch: "on", access: { countdown: "off" } }))
  );
  const page = await context.newPage();
  try {
    await page.goto(url);
    await startMode(page, "sprint40");
    const left = page.locator('[data-touch="LEFT"]');
    await left.evaluate(button => {
      const send = (target, type, pointerId) =>
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: "touch", button: 0 }));
      send(button, "pointerdown", 101);
      send(button, "pointerdown", 102);
      send(document.body, "pointerup", 101);
    });
    assert.ok(await left.evaluate(button => button.classList.contains("is-down")));
    await page.evaluate(() =>
      document.body.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 102 }))
    );
    assert.equal(await left.evaluate(button => button.classList.contains("is-down")), false);
    await page.tap('[data-touch="PAUSE"]');
    assert.equal(await visible(page, "pause"), true);
    await page.click('#pause [data-action="menu"]');
    await page.click('[data-confirm="ok"]');

    await page.setViewportSize({ width: 667, height: 300 });
    await page.tap('[data-mode="versus"]');
    await page.tap('#versus [data-level="easy"]');
    const drop = page.locator('[data-touch="HARD"]');
    const box = await drop.boundingBox();
    assert.ok(box && box.height >= 44 && box.y >= 0 && box.y + box.height <= 300);
    await drop.tap();
    await page.waitForFunction(() => Number(document.getElementById("hud-pieces")?.textContent) > 0);
    await page.tap('[data-touch="PAUSE"]');
    assert.equal(await visible(page, "pause"), true);
    await page.click('#pause [data-action="resume"]');
    await drop.evaluate(button => {
      for (let i = 0; i < 40; i++) {
        for (const type of ["pointerdown", "pointerup"]) {
          button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 200, pointerType: "touch" }));
        }
      }
    });
    await page.locator("#results").waitFor({ timeout: 5000 });
    for (const action of ["retry", "menu"]) {
      const button = await page.locator(`#results [data-action="${action}"]`).boundingBox();
      assert.ok(button && button.y >= 0 && button.y + button.height <= 300);
    }
  } finally {
    await context.close();
  }
});

test("편의: 카운트다운 '없음'이면 바로 시작하고, 연습에서는 되돌리기로 방금 놓은 피스를 취소한다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await openList(page, "#open-practice");
  await page.click('[data-drill="free"]');
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "play", "바로 시작");
  assert.equal(await visible(page, "undo-piece"), true, "연습에서는 되돌리기 버튼");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "2");
  await page.click("#undo-piece");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1");
  await page.keyboard.press("KeyU");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "0");
  assert.equal(await visible(page, "puzzle-goal-hud"), false, "자유 연습에는 퍼즐 목표가 없다");
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]');
  // 연습을 그만두면 연습 목록이 열린다 → 닫으면 첫 화면
  await page.waitForFunction(() => document.getElementById("practice")?.open);
  await page.keyboard.press("Escape");
  await clickHome(page, '[data-mode="endless"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await visible(page, "undo-piece"), false, "연습이 아니면 되돌리기 없음");
  assert.deepEqual(errors, []);
  await context.close();
});

test("다시 시작 키 '한 번에': 게임 중 R 한 번에 새 판(터치 버튼은 묻는다), 기록 판은 일시정지 중 보드를 가린다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off", restart: "instant" } }))
  );
  const boardHidden = () =>
    page.evaluate(() => getComputedStyle(document.getElementById("board")).visibility === "hidden");
  await page.click('[data-mode="sprint40"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "2");
  await page.keyboard.press("KeyR");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "0");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "play", "묻지 않고 바로 새 판");
  assert.equal(await visible(page, "confirm"), false);

  // 기록 판(Sprint): 일시정지 중에는 보드·다음 피스를 가리고, 계속하면 다시 보인다(5차 검수 G4)
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.body.dataset.screen === "paused");
  assert.equal(await boardHidden(), true, "일시정지 중 보드 가림");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.equal(await boardHidden(), false);

  // 터치 버튼의 다시 시작은 설정과 상관없이 묻는다
  await page.evaluate(() => document.body.classList.add("touch-on"));
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1");
  await page.dispatchEvent('[data-touch="RESTART"]', "pointerdown", { pointerId: 1, isPrimary: true });
  await page.waitForFunction(() => !document.getElementById("confirm").hidden);
  await page.keyboard.press("Escape");

  // 연습은 기록 판이 아니라 일시정지 중에도 보드가 보인다
  await page.keyboard.press("Escape");
  await page.click('#pause [data-action="menu"]');
  await page.click('[data-confirm="ok"]');
  await openList(page, "#open-practice");
  await page.click('[data-drill="free"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.body.dataset.screen === "paused");
  assert.equal(await boardHidden(), false, "연습은 보드를 가리지 않는다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("편의: 제스처 방식이면 보드 아래 버튼 대신 보드를 튕겨 하드 드롭한다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 390, height: 844 }, hasTouch: true });
  await context.addInitScript(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ touch: "on", touchMode: "gestures" }))
  );
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await startMode(page, "endless");
  assert.equal(await visible(page, "touchpad"), false, "버튼은 감춘다");
  // 아래로 빠르게 튕기기 → 하드 드롭
  await page.evaluate(() => {
    const wrap = document.querySelector(".board-wrap");
    const r = wrap.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const fire = (type, y, t) =>
      wrap.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: "touch",
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
          timeStamp: t,
        })
      );
    const y0 = r.top + 100;
    fire("pointerdown", y0);
    for (let i = 1; i <= 4; i++) fire("pointermove", y0 + i * 40);
    fire("pointerup", y0 + 200);
  });
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, { timeout: 2000 });
  await context.close();
});

test("휴대폰 제스처: 두 손가락 탭으로 T를 180도 회전해 판을 비운다", async () => {
  const { page, context, errors } = await openPage(
    () =>
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ touch: "on", touchMode: "gestures", access: { countdown: "off" } })
      ),
    undefined,
    { frameClock: true, viewport: { width: 390, height: 844 }, hasTouch: true }
  );
  try {
    await page.click("#open-help");
    await page.locator("#help").getByText("두 손가락으로 함께 두드리기", { exact: true }).waitFor();
    await page.click("#help-close");

    // T가 보는 방향을 뒤집어야 두 줄의 구멍에 맞는다.
    const cells = new Uint8Array(PUZZLE_CELLS);
    cells.set(Array.from("11100011111111011111", Number), PUZZLE_CELLS - 20);
    const code = encodePuzzle({ cells, pieces: "T", goal: { kind: "pc" } });
    await page.goto(`${url}#puzzle=${code}`);
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await visible(page, "touchpad"), false);

    const { x, y, width } = await page.locator(".board-wrap").boundingBox();
    const session = await context.newCDPSession(page);
    const touch = (type, touchPoints, timestamp) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints, timestamp });
    const left = { id: 1, x: x + width * 0.25, y: y + 70 };
    const right = { id: 2, x: x + width * 0.75, y: y + 70 };
    const now = Date.now() / 1000;
    await touch("touchStart", [left, right], now);
    await touch("touchEnd", [], now + 0.06);
    await page.evaluate(() => window.advanceFrame());

    await touch("touchStart", [left], now + 0.12);
    for (let i = 1; i <= 4; i++) await touch("touchMove", [{ ...left, y: left.y + i * 36 }], now + 0.12 + i * 0.015);
    await touch("touchEnd", [], now + 0.19);
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "results-title"), "성공!");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("피스 몇 개 만에 막힌 판: PPS는 —, 공유는 끄고 이유를 보이며, 마지막 판도 덮어쓰지 않는다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await startMode(page, "endless");
  // 세워서 한가운데에만 떨어뜨리면 금방 막힌다
  for (let i = 0; i < 20 && !(await visible(page, "results")); i++) {
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
  }
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  // 블록 순서는 무작위라 막히기까지 피스 수는 판마다 조금 다르다. 짧은 판 기준(20초 안, 줄 0개)에 드는지만 본다
  assert.equal(await text(page, "hud-lines"), "0", "세워서 떨어뜨리기만 하면 줄을 못 지우고 금방 막힌다");
  assert.match(await text(page, "results-extra"), /초당 피스—/);
  assert.equal(await page.locator('#results [data-action="export"]').isDisabled(), true);
  assert.match(await text(page, "race-result"), /너무 일찍 끝난 판/);
  assert.equal(await page.locator('#results [data-action="retry"]').isDisabled(), false, "다시 하기는 그대로");
  assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:replay:last")), null);
  assert.deepEqual(errors, []);
  await context.close();
});

test("너무 일찍 끝난 판은 정보 칸의 초당 피스도 —이고, 다음 판에서는 다시 숫자가 나온다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await startMode(page, "sprint40");
  for (let i = 0; i < 40 && !(await visible(page, "results")); i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.match(await text(page, "results-stats"), /초당 피스—/);
  await page.waitForFunction(() => document.getElementById("hud-pps")?.textContent === "—", null, { timeout: 3000 });

  await page.click('#results [data-action="retry"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, { timeout: 3000 });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => Number(document.getElementById("hud-pps")?.textContent) > 0, null, {
    timeout: 3000,
  });
  assert.deepEqual(errors, []);
  await context.close();
});

test("하드 드롭 연타로 1~2초 만에 막힌 Sprint: 피스가 10개를 넘어도 짧은 판으로 보고 추천 연습도 띄우지 않는다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await startMode(page, "sprint40");
  for (let i = 0; i < 40 && !(await visible(page, "results")); i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.ok(Number(await text(page, "hud-pieces")) >= 10, "피스는 10개 넘게 놓였다");
  assert.match(await text(page, "results-stats"), /초당 피스—/);
  assert.equal(await page.locator('#results [data-action="export"]').isDisabled(), true);
  assert.equal(await page.locator("#results-practice-scene").isVisible(), false, "추천 연습 없음");
  assert.deepEqual(errors, []);
  await context.close();
});
