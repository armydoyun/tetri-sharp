// 터치 제스처(js/input/gestures.js): 가짜 보드 요소에 포인터 이벤트를 흘려 넣어 어떤 버튼이 눌리는지 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../../js/core/engine.js";
import { createGestures } from "../../js/input/gestures.js";

const CELL = 18; // iPhone 13 세로에서 보드 한 칸 폭쯤

const setup = () => {
  const listeners = {};
  const root = {
    addEventListener: (type, fn) => (listeners[type] = fn),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 360 }),
    classList: { toggle: () => {} },
  };
  const g = createGestures({ root: /** @type {any} */ (root), cellSize: () => CELL });
  g.setEnabled(true);
  const fire = (type, x, y, t, pointerId = 1) =>
    listeners[type]({
      type,
      pointerId,
      pointerType: "touch",
      clientX: x,
      clientY: y,
      timeStamp: t,
      preventDefault() {},
    });
  /** 이번 제스처로 눌린 버튼을 모두 모은다(소프트 드롭처럼 누르고 있는 것도) */
  const swipe = points => {
    let pressed = 0;
    let held = 0;
    const [[x0, y0, t0], ...rest] = points;
    fire("pointerdown", x0, y0, t0);
    for (const [x, y, t] of rest.slice(0, -1)) {
      fire("pointermove", x, y, t);
      held |= g.held;
      for (let p = g.takePressed(); p; p = g.takePressed()) pressed |= p;
    }
    const [x, y, t] = rest.at(-1);
    fire("pointermove", x, y, t);
    fire("pointerup", x, y, t + 1);
    for (let p = g.takePressed(); p; p = g.takePressed()) pressed |= p;
    return { pressed, held };
  };
  return { swipe, fire, g };
};

test("엄지로 내려 쓸며 옆으로 30px 흘러도 하드 드롭만 한다(좌우 이동 없음)", () => {
  const { swipe } = setup();
  // 100px를 80ms에 내려가며 손가락이 오른쪽으로 30px 호를 그린다
  const { pressed } = swipe([
    [100, 100, 0],
    [104, 125, 20],
    [112, 150, 40],
    [121, 175, 60],
    [130, 200, 80],
  ]);
  assert.equal(pressed & (BTN.LEFT | BTN.RIGHT), 0, "옆으로 움직이지 않는다");
  assert.ok(pressed & BTN.HARD, "하드 드롭");
});

test("위로 쓸며 옆으로 흘러도 홀드만 한다", () => {
  const { swipe } = setup();
  const { pressed } = swipe([
    [100, 300, 0],
    [95, 270, 40],
    [88, 240, 80],
    [80, 220, 120],
  ]);
  assert.equal(pressed & (BTN.LEFT | BTN.RIGHT), 0);
  assert.ok(pressed & BTN.HOLD);
});

test("가로로 밀면 지금처럼 한 칸 폭마다 한 칸 움직이고, 세로로 조금 흔들려도 드롭·홀드는 없다", () => {
  const { swipe } = setup();
  const { pressed, held } = swipe([
    [50, 200, 0],
    [70, 204, 40],
    [90, 209, 80],
    [110, 212, 120],
  ]);
  assert.ok(pressed & BTN.RIGHT);
  assert.equal(pressed & (BTN.HARD | BTN.HOLD), 0);
  assert.equal(held & BTN.SOFT, 0);
});

test("가로 이동 칸 수: 3칸 반을 밀면 3번 누른다", () => {
  const counts = [];
  // takePressed()는 같은 버튼이 여러 번이면 차례로 꺼낸다 → 직접 센다
  const listeners = {};
  const root = {
    addEventListener: (type, fn) => (listeners[type] = fn),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 360 }),
    classList: { toggle: () => {} },
  };
  const g = createGestures({ root: /** @type {any} */ (root), cellSize: () => CELL });
  g.setEnabled(true);
  const ev = (type, x, t) => ({
    type,
    pointerId: 1,
    pointerType: "touch",
    clientX: x,
    clientY: 200,
    timeStamp: t,
    preventDefault() {},
  });
  listeners.pointerdown(ev("pointerdown", 20, 0));
  for (const [x, t] of [
    [40, 30],
    [60, 60],
    [83, 90],
  ])
    listeners.pointermove(ev("pointermove", x, t));
  listeners.pointerup(ev("pointerup", 83, 100));
  for (let p = g.takePressed(); p; p = g.takePressed()) counts.push(p);
  assert.equal(counts.filter(p => p & BTN.RIGHT).length, 3);
});

test("천천히 아래로 끌면 소프트 드롭을 누르고 있고, 옆으로 흘러도 칸 이동은 없다", () => {
  const { swipe } = setup();
  const { pressed, held } = swipe([
    [100, 100, 0],
    [103, 130, 200],
    [110, 160, 400],
    [118, 190, 600],
  ]);
  assert.ok(held & BTN.SOFT);
  assert.equal(pressed & (BTN.LEFT | BTN.RIGHT | BTN.HARD), 0, "느리면 하드 드롭도 아니다");
});

test("짧게 두드리면 오른쪽 절반은 시계, 왼쪽 절반은 반시계 회전", () => {
  const { swipe } = setup();
  assert.equal(
    swipe([
      [150, 100, 0],
      [152, 101, 50],
    ]).pressed,
    BTN.CW
  );
  assert.equal(
    swipe([
      [30, 100, 0],
      [31, 102, 50],
    ]).pressed,
    BTN.CCW
  );
});

test("두 손가락을 함께 탭하면 떼는 순서에 관계없이 180도 입력을 한 번만 보낸다", () => {
  const { fire, g } = setup();
  for (const first of [1, 2]) {
    const x = id => 30 + id * 50;
    fire("pointerdown", x(1), 100, 0, 1);
    fire("pointerdown", x(2), 100, 20, 2);
    fire("pointerup", x(first), 102, 60, first);
    assert.equal(g.takePressed(), 0);
    const last = 3 - first;
    fire("pointerup", x(last), 104, 80, last);
    assert.equal(g.takePressed(), BTN.R180);
    assert.equal(g.takePressed(), 0);
    assert.equal(g.held, 0);
  }
});

test("두 손가락이 움직이거나 오래 누르거나 취소되면 회전·이동·드롭을 하지 않는다", () => {
  for (const interruption of ["move", "release-move", "long", "cancel", "lost-capture", "third"]) {
    const { fire, g, swipe } = setup();
    fire("pointerdown", 40, 100, 0, 1);
    fire("pointerdown", 140, 100, 20, 2);
    if (interruption === "move") fire("pointermove", 40, 160, 30, 1);
    if (interruption === "third") {
      fire("pointerdown", 80, 100, 30, 3);
      fire("pointerup", 80, 100, 40, 3);
    }
    const release = { cancel: "pointercancel", "lost-capture": "lostpointercapture" };
    fire(release[interruption] ?? "pointerup", 40, 100, 50, 1);
    fire("pointerup", 140, interruption === "release-move" ? 150 : 100, interruption === "long" ? 300 : 70, 2);
    assert.equal(g.takePressed(), 0, interruption);
    assert.equal(g.held, 0, interruption);
    assert.equal(
      swipe([
        [150, 100, 400],
        [150, 100, 450],
      ]).pressed,
      BTN.CW
    );
  }
});

test("소프트 드롭 중에 다른 손가락을 얹어도 먼저 하던 조작을 유지한다", () => {
  const { fire, g } = setup();
  fire("pointerdown", 40, 100, 0, 1);
  fire("pointermove", 40, 145, 50, 1);
  fire("pointerdown", 140, 100, 75, 2);
  fire("pointerup", 140, 100, 125, 2);
  assert.equal(g.held, BTN.SOFT);
  assert.equal(g.takePressed(), 0);
  fire("pointerup", 40, 145, 200, 1);
  assert.equal(g.held, 0);
  assert.equal(g.takePressed(), 0);
});

test("두 손가락을 함께 위로 쓸면 발동 입력을 한 번만 보낸다", () => {
  for (const first of [1, 2]) {
    const { fire, g } = setup();
    const x = id => 30 + id * 50;
    fire("pointerdown", x(1), 200, 0, 1);
    fire("pointerdown", x(2), 200, 20, 2);
    for (const id of [1, 2]) fire("pointermove", x(id), 150, 200, id);
    fire("pointerup", x(first), 130, 400, first);
    assert.equal(g.takePressed(), 0);
    fire("pointerup", x(3 - first), 130, 420, 3 - first);
    assert.equal(g.takePressed(), BTN.BURST);
    assert.equal(g.takePressed(), 0);
    assert.equal(g.held, 0);
  }
});

test("두 손가락 중 하나만 위로 쓸거나, 비스듬하거나, 너무 느리면 발동하지 않는다", () => {
  for (const [name, dx, up, t] of [
    ["one", 0, [70, 0], 200],
    ["diagonal", 90, [70, 70], 200],
    ["short", 0, [20, 20], 200],
    ["slow", 0, [70, 70], 1200],
  ]) {
    const { fire, g } = setup();
    fire("pointerdown", 40, 200, 0, 1);
    fire("pointerdown", 140, 200, 20, 2);
    fire("pointerup", 40 + dx, 200 - up[0], t, 1);
    fire("pointerup", 140 + dx, 200 - up[1], t + 10, 2);
    assert.equal(g.takePressed(), 0, String(name));
  }
});

test("제스처를 끄면 떼는 중이던 두 손가락 탭이 지워진다", () => {
  const { fire, g } = setup();
  fire("pointerdown", 40, 100, 0, 1);
  fire("pointerdown", 140, 100, 20, 2);
  fire("pointerup", 40, 100, 40, 1);
  g.setEnabled(false);
  g.setEnabled(true);
  fire("pointerup", 140, 100, 60, 2);
  assert.equal(g.takePressed(), 0);
  assert.equal(g.held, 0);
});

test("밀어 넣기: 천천히 내려 소프트 드롭한 뒤 더 내려가지 않고 옆으로 밀면 가로로 움직이고 하드 드롭은 없다", () => {
  const { swipe } = setup();
  const { pressed, held } = swipe([
    [60, 100, 0],
    [62, 140, 200],
    [64, 180, 400],
    [64, 185, 600], // 바닥에 닿아 멈춤
    [90, 186, 700],
    [110, 186, 800],
    [130, 186, 900],
  ]);
  assert.ok(held & BTN.SOFT, "내리는 동안 소프트 드롭");
  assert.ok(pressed & BTN.RIGHT, "멈춘 뒤 옆으로 밀면 이동");
  assert.equal(pressed & BTN.HARD, 0);
});

test("밀어 넣기는 한 칸 반 밀면 정확히 한 칸, 더 밀면 한 칸 폭마다 한 칸 더(두 칸 가 버리지 않는다)", () => {
  const listeners = {};
  const root = {
    addEventListener: (type, fn) => (listeners[type] = fn),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 360 }),
    classList: { toggle: () => {} },
  };
  const g = createGestures({ root: /** @type {any} */ (root), cellSize: () => CELL });
  g.setEnabled(true);
  const fire = (type, x, y, t) =>
    listeners[type]({
      type,
      pointerId: 1,
      pointerType: "touch",
      clientX: x,
      clientY: y,
      timeStamp: t,
      preventDefault() {},
    });
  const lefts = () => {
    let n = 0;
    for (let p = g.takePressed(); p; p = g.takePressed()) if (p & BTN.LEFT) n += 1;
    return n;
  };
  fire("pointerdown", 100, 100, 0);
  fire("pointermove", 100, 140, 200);
  fire("pointermove", 100, 180, 400);
  assert.equal(lefts(), 0);
  fire("pointermove", 100 - CELL * 1.2, 182, 600);
  assert.equal(lefts(), 0, "한 칸 남짓은 아직 세로");
  fire("pointermove", 100 - CELL * 1.6, 182, 700);
  assert.equal(lefts(), 1, "한 칸 반을 넘으면 한 칸");
  fire("pointermove", 100 - CELL * 2.4, 182, 800);
  assert.equal(lefts(), 0, "그 자리에서 한 칸 폭이 안 되면 그대로");
  fire("pointermove", 100 - CELL * 2.7, 182, 900);
  assert.equal(lefts(), 1, "한 칸 폭을 더 밀면 한 칸 더");
  fire("pointerup", 100 - CELL * 2.7, 182, 950);
  assert.equal(g.takePressed() & BTN.HARD, 0, "하드 드롭은 없다");
});
