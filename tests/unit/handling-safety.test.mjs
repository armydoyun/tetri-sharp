// 조작 안전 옵션(G14): 실수 하드 드롭 막기 · 방향 바꿀 때 DAS 끊기 · 소프트 드롭 우선
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN, SAFE_LOCK_FRAMES, createGame } from "../../js/core/engine.js";
import { HEIGHT, WIDTH, set } from "../../js/core/board.js";
import { MODERN, RETRO } from "../../js/rules/presets.js";
import { MARATHON, findMode } from "../../js/modes/index.js";
import { createPlayer, createRecorder, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import { createRng } from "../../js/core/rng.js";
import { sanitizeSettings, toEngineHandling } from "../../js/storage/settings.js";

const BASE = { das: 8, arr: 2, sdf: 20 };
const make = (handling = {}, rules = {}) => {
  const game = createGame({ rules: { ...MODERN, gravity: 0, ...rules }, handling: { ...BASE, ...handling }, seed: 7 });
  game.step();
  return game;
};
const tick = (g, held = 0, pressed = 0) => g.step({ held, pressed });
const run = (g, n, held = 0) => {
  for (let i = 0; i < n; i++) tick(g, held);
};
const minX = g => Math.min(...g.activeCells().map(c => c[0]));
const maxX = g => Math.max(...g.activeCells().map(c => c[0]));
const maxY = g => Math.max(...g.activeCells().map(c => c[1]));

/** 바닥으로 내린 뒤 저절로 고정될 때까지 기다린다 */
const autoLock = g => {
  const { pieces } = g.state.stats;
  for (let i = 0; i < 600 && g.state.stats.pieces === pieces; i++) tick(g, BTN.SOFT);
  assert.equal(g.state.stats.pieces, pieces + 1);
};
/** 저절로 고정된 뒤 wait 프레임이 지나고 누른 하드 드롭이 먹는가 */
const dropsAfter = (handling, wait, rules) => {
  const g = make({ sdf: Infinity, ...handling }, rules);
  autoLock(g);
  run(g, wait);
  const { pieces } = g.state.stats;
  tick(g, 0, BTN.HARD);
  return g.state.stats.pieces === pieces + 1;
};

test("실수 하드 드롭 막기: 저절로 고정된 뒤 7프레임만 무시하고, 끄면 바로 먹는다", () => {
  assert.equal(SAFE_LOCK_FRAMES, 7);
  assert.equal(dropsAfter({}, 0), true, "처음 값은 끄기");
  assert.equal(dropsAfter({ safeLock: false }, 0), true);
  assert.equal(dropsAfter({ safeLock: true }, 0), false, "첫 프레임");
  assert.equal(dropsAfter({ safeLock: true }, SAFE_LOCK_FRAMES - 1), false, "마지막 막는 프레임");
  assert.equal(dropsAfter({ safeLock: true }, SAFE_LOCK_FRAMES), true, "그다음 프레임부터는 먹는다");
  // 고정 지연이 없는 규칙의 착지도 저절로 고정이다
  assert.equal(dropsAfter({ safeLock: true }, 0, { lock: { type: "none", delay: 0, maxResets: 1 } }), false);
});

test("실수 하드 드롭 막기: 직접 하드 드롭한 뒤에는 막지 않고, ARE는 세지 않으며, 막힌 입력은 나중에 실행되지 않는다", () => {
  const g = make({ safeLock: true });
  tick(g, 0, BTN.HARD);
  tick(g, 0, BTN.HARD);
  assert.equal(g.state.stats.pieces, 2, "연달아 하드 드롭할 수 있다");

  const are = make({ safeLock: true, sdf: Infinity }, { are: { spawn: 10, lineClear: 10 } });
  autoLock(are);
  run(are, 10);
  assert.ok(are.state.active, "ARE가 지나 새 피스가 나왔다");
  run(are, SAFE_LOCK_FRAMES - 1);
  tick(are, BTN.HARD, BTN.HARD);
  assert.equal(are.state.stats.pieces, 1, "새 피스가 나온 뒤 7프레임은 여전히 막는다");
  run(are, 20, BTN.HARD);
  assert.equal(are.state.stats.pieces, 1, "누른 채로 있어도 나중에 떨어지지 않는다");
});

/** 오른쪽 자동 이동을 건 뒤 왼쪽을 잠깐 눌렀다 뗀다. 돌아온 뒤의 상태를 본다 */
const flick = (handling, rightFrames) => {
  const g = make(handling);
  tick(g, BTN.RIGHT);
  run(g, rightFrames, BTN.RIGHT);
  run(g, 10, BTN.RIGHT | BTN.LEFT); // 왼쪽 벽까지 간다
  const before = minX(g);
  tick(g, BTN.RIGHT);
  return { g, moved: minX(g) - before };
};

test("방향 바꿀 때 DAS 끊기: 켜면(처음 값) 돌아온 방향이 다시 충전하고, 끄면 남은 충전으로 바로 벽까지", () => {
  for (const handling of [{ arr: 0 }, { arr: 0, dasCancel: true }]) {
    const { g, moved } = flick(handling, 8);
    assert.equal(moved, 1, "돌아온 프레임에 한 칸만");
    run(g, 7, BTN.RIGHT);
    assert.ok(maxX(g) < WIDTH - 1, "DAS 전에는 벽까지 가지 않는다");
    run(g, 1, BTN.RIGHT);
    assert.equal(maxX(g), WIDTH - 1);
  }
  const { g } = flick({ arr: 0, dasCancel: false }, 8);
  assert.equal(maxX(g), WIDTH - 1, "충전이 남아 곧장 벽까지");
});

test("DAS 끊기를 끄면: 덜 찬 충전은 이어서 채우고, 누르던 키를 떼면 버린다", () => {
  // 오른쪽을 5프레임 충전(8 필요)한 뒤 왼쪽 탭 → 돌아와 3프레임이면 찬다
  const { g, moved } = flick({ arr: 0, dasCancel: false }, 5);
  assert.equal(moved, 0, "덜 찼으면 돌아온 프레임에는 안 움직인다");
  run(g, 2, BTN.RIGHT);
  assert.ok(maxX(g) < WIDTH - 1);
  run(g, 1, BTN.RIGHT);
  assert.equal(maxX(g), WIDTH - 1);

  const dropped = make({ arr: 0, dasCancel: false });
  tick(dropped, BTN.RIGHT);
  run(dropped, 8, BTN.RIGHT);
  run(dropped, 10, BTN.RIGHT | BTN.LEFT);
  tick(dropped, BTN.LEFT);
  assert.equal(dropped.state.das.kept, undefined, "뗀 방향의 충전은 남지 않는다");
  tick(dropped, BTN.LEFT | BTN.RIGHT);
  tick(dropped, BTN.LEFT | BTN.RIGHT);
  assert.ok(maxX(dropped) < WIDTH - 1, "새로 누르면 처음부터");
});

test("DAS 끊기를 꺼도 DCD는 남겨 둔 충전에 걸린다", () => {
  const g = make({ arr: 0, dasCancel: false, dcd: 4 });
  tick(g, BTN.RIGHT);
  run(g, 8, BTN.RIGHT);
  tick(g, BTN.RIGHT | BTN.LEFT);
  tick(g, BTN.RIGHT | BTN.LEFT | BTN.CW, BTN.CW);
  tick(g, BTN.RIGHT);
  assert.ok(maxX(g) < WIDTH - 1);
  run(g, 4, BTN.RIGHT);
  assert.equal(maxX(g), WIDTH - 1);
});

/** 오른쪽 자동 이동을 미리 걸어 두고, 왼쪽 끝의 새 O 피스에서 소프트 드롭을 한 프레임 누른다 */
const slideDown = (g, y) => {
  tick(g, BTN.RIGHT);
  tick(g, BTN.RIGHT);
  g.state.active = { type: "O", rot: 0, x: 0, y, lastAction: null, kick: 0 };
  tick(g, BTN.RIGHT | BTN.SOFT);
  return g;
};

/** 오른쪽에 4칸 기둥을 두고, 오른쪽 자동 이동이 걸린 채 새 피스에서 소프트 드롭을 누른다 */
const overPillar = handling => {
  const g = make({ arr: 0, das: 0, sdf: Infinity, ...handling });
  for (let y = HEIGHT - 4; y < HEIGHT; y++) set(g.state.board, 7, y, 8);
  return slideDown(g, HEIGHT - 12);
};

test("소프트 드롭 우선: 끄면 옮긴 뒤 내려가고, 켜면 내려간 뒤 옮긴다", () => {
  for (const handling of [{}, { softFirst: false }]) {
    const g = overPillar(handling);
    assert.equal(maxX(g), WIDTH - 1, "기둥 위를 지나 벽까지");
  }
  const g = overPillar({ softFirst: true });
  assert.equal(maxX(g), 6, "바닥에서 옮겨 기둥에 막힌다");
  assert.equal(maxY(g), HEIGHT - 1);
});

test("소프트 드롭 우선: 즉시 드롭이면 옮기는 길의 틈으로 들어가고, 드롭을 안 누르면 그대로다", () => {
  const notch = handling => {
    const g = make({ arr: 0, das: 0, sdf: Infinity, ...handling });
    // 맨 아래 두 줄에서 x=6·7만 비운다
    for (let y = HEIGHT - 2; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) if (x !== 6 && x !== 7) set(g.state.board, x, y, 8);
    return slideDown(g, HEIGHT - 4);
  };
  assert.equal(maxY(notch({ softFirst: true })), HEIGHT - 1);
  assert.equal(minX(notch({ softFirst: true })), 6, "틈에 빠져 거기 머문다");
  assert.equal(maxX(notch({})), WIDTH - 1);

  const a = make({ softFirst: true, arr: 0, das: 0 });
  const b = make({ arr: 0, das: 0 });
  for (const g of [a, b]) run(g, 3, BTN.RIGHT);
  assert.deepEqual(a.activeCells(), b.activeCells());
});

test("조작감을 고정한 규칙은 안전 옵션을 처음 값으로 둔다", () => {
  const game = createGame({ rules: RETRO, handling: { ...BASE, safeLock: true, dasCancel: false, softFirst: true } });
  assert.equal(game.handling.safeLock, undefined);
  assert.equal(game.handling.dasCancel, undefined);
  assert.equal(game.handling.softFirst, undefined);
});

test("설정: 처음 값은 지금 동작이고, 저장한 값은 엔진까지 간다", () => {
  const d = sanitizeSettings(null).handling;
  assert.deepEqual([d.safeLock, d.dasCancel, d.softFirst], [false, true, false]);
  const on = sanitizeSettings({ handling: { safeLock: true, dasCancel: false, softFirst: true } }).handling;
  const engine = toEngineHandling(on);
  assert.deepEqual([engine.safeLock, engine.dasCancel, engine.softFirst], [true, false, true]);
  const bad = sanitizeSettings({ handling: { safeLock: "yes", dasCancel: 0, softFirst: 1 } }).handling;
  assert.deepEqual([bad.safeLock, bad.dasCancel, bad.softFirst], [false, true, false]);
});

/** 세 옵션이 모두 끼어들도록 소프트 드롭·좌우 겹쳐 누르기를 섞은 판. changeAt에서 옵션을 끈다 */
const record = ({ handling, changeAt = -1, seed = 77 }) => {
  const options = { seed, mode: MARATHON, rules: MODERN };
  const game = createGame({ ...options, handling });
  const rec = createRecorder({ ...options, handling: game.handling });
  const rng = createRng(seed + 1);
  const holds = [0, BTN.LEFT, BTN.RIGHT, BTN.LEFT | BTN.RIGHT, BTN.SOFT, BTN.SOFT | BTN.LEFT, BTN.SOFT | BTN.RIGHT];
  let held = 0;
  for (let i = 0; i < 4000 && !game.state.over; i++) {
    if (i === changeAt) {
      game.setHandling(BASE);
      rec.handlingChanged(game.handling);
    }
    if (rng.next() < 0.2) held = holds[rng.int(holds.length)];
    const pressed = rng.next() < 0.04 ? [BTN.CW, BTN.HARD, BTN.HOLD][rng.int(3)] : 0;
    rec.input(held, pressed);
    game.step({ held, pressed });
  }
  return { game, replay: JSON.parse(JSON.stringify(rec.finish(game.state))) };
};
const endOf = replay => {
  const player = createPlayer(replay, findMode);
  while (!player.done) player.step();
  return { cells: [...player.game.state.board.cells], score: player.game.state.score, frame: player.game.state.frame };
};
const liveEnd = g => ({ cells: [...g.state.board.cells], score: g.state.score, frame: g.state.frame });

test("리플레이·공유 코드는 그 판의 안전 옵션으로 똑같이 재현된다", async () => {
  const all = { ...BASE, das: 4, arr: 0, safeLock: true, dasCancel: false, softFirst: true };
  for (const [name, handling, changeAt] of [
    ["safeLock", { ...BASE, safeLock: true }, -1],
    ["dasCancel", { ...BASE, das: 4, arr: 0, dasCancel: false }, -1],
    ["softFirst", { ...BASE, softFirst: true, sdf: Infinity }, -1],
    ["모두 켬", all, -1],
    ["도중에 끔", all, 900],
  ]) {
    const { game, replay } = record({ handling, changeAt });
    const clean = sanitizeReplay(replay, findMode);
    assert.deepEqual(endOf(clean), liveEnd(game), name);
    assert.ok(verifyReplay(clean, findMode).ok, name);
    const shared = sanitizeReplay(await decodeReplayCode(await encodeReplayCode(clean)), findMode);
    assert.deepEqual(endOf(shared), liveEnd(game), `${name} 공유`);
    // 옵션을 빼면 다른 판이 된다 = 시험이 옵션을 실제로 지난다
    if (changeAt < 0) {
      const { das, arr, sdf } = clean.handling;
      const plain = { das, arr, sdf };
      assert.notDeepEqual(endOf({ ...clean, handling: plain }), liveEnd(game), `${name}: 옵션이 결과를 바꾼다`);
    }
  }
});

test("처음 값의 리플레이에는 옵션을 적지 않는다", () => {
  const { replay } = record({ handling: { ...BASE, safeLock: false, dasCancel: true, softFirst: false } });
  assert.deepEqual(Object.keys(replay.handling), ["das", "arr", "sdf"]);
});

test("저장한 판(snapshot)은 남은 막기 시간과 남겨 둔 충전까지 되살린다", () => {
  const handling = { safeLock: true, dasCancel: false, sdf: Infinity, arr: 0 };
  const a = make(handling);
  autoLock(a);
  tick(a, BTN.RIGHT);
  run(a, 3, BTN.RIGHT);
  tick(a, BTN.RIGHT | BTN.LEFT);
  assert.ok(a.state.safeLock > 0 && a.state.das.kept > 0);
  const b = make(handling);
  b.restore(JSON.parse(JSON.stringify(a.snapshot())));
  for (const g of [a, b]) {
    tick(g, BTN.RIGHT, BTN.HARD);
    run(g, 6, BTN.RIGHT);
    tick(g, 0, BTN.HARD);
  }
  assert.deepEqual([...a.state.board.cells], [...b.state.board.cells]);
  assert.equal(a.state.stats.pieces, b.state.stats.pieces);
});

test("SDF 즉시인 리플레이는 읽은 뒤 다시 공유해도 그대로다", async () => {
  const { game, replay } = record({ handling: { ...BASE, sdf: Infinity } });
  const once = sanitizeReplay(replay, findMode);
  const twice = sanitizeReplay(await decodeReplayCode(await encodeReplayCode(once)), findMode);
  assert.equal(twice.handling.sdf, Infinity);
  assert.deepEqual(endOf(twice), liveEnd(game));
});
