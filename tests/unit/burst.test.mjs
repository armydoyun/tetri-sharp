// 몰아 지우기: 게이지와 발동, 멈춘 중력, 바닥에 모이는 줄과 한꺼번에 지우기, 막혔을 때, 결정론·리플레이 왕복.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN, createGame } from "../../js/core/engine.js";
import { dropBottom, get, set, sinkLines, createBoard } from "../../js/core/board.js";
import { GARBAGE } from "../../js/core/pieces.js";
import { MARATHON, MODES, RECORD_MODES, BURST, findMode } from "../../js/modes/index.js";
import { BURST_FRAMES, BURST_GAUGE, burstPoints } from "../../js/modes/burst.js";
import { sceneToPuzzle } from "../../js/modes/puzzle-edit.js";
import { MODERN, PRESETS } from "../../js/rules/presets.js";
import { createRecorder, createPlayer, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { analyzeReplay } from "../../js/replay/analyze.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import {
  createRunJournal,
  readSuspendedRun,
  replayRunJournal,
  runFingerprint,
} from "../../js/storage/suspended-run.js";
import { HANDLING, SEED, inputsOf, startGame } from "../helpers/challenge-play.mjs";
import { planBurst } from "../helpers/burst-play.mjs";

const press = bit => ({ held: bit, pressed: bit });
const idle = (game, n) => {
  const events = [];
  for (let i = 0; i < n; i++) events.push(...game.step());
  return events;
};
const start = (rules = MODERN) => {
  const game = startGame(BURST, 1, rules);
  game.step();
  return game;
};
/** 게이지를 채우고 발동 버튼을 누른다 */
const activate = game => {
  game.state.burst.gauge = BURST_GAUGE;
  return game.step(press(BTN.BURST));
};
/** 판 바닥에서 rows번째 줄(0 = 맨 아래)을 I 피스가 세로로 채울 한 칸(x = 0)만 비운다 */
const fillRow = (game, rows) => {
  const { board } = game.state;
  for (let x = 1; x < board.width; x++) set(board, x, board.height - 1 - rows, GARBAGE);
};
const rowText = (board, fromBottom) =>
  Array.from({ length: board.width }, (_, x) => (get(board, x, board.height - 1 - fromBottom) ? "#" : ".")).join("");
/** 지금 피스를 I로 바꿔 왼쪽 벽에 세워 하드 드롭(아랫줄부터 4칸) */
const dropI = game => {
  Object.assign(game.state.active, { type: "I", rot: 1, x: -2, y: 18 });
  return game.step(press(BTN.HARD));
};

test("다른 모드의 점수 기록 모드이고, 목표·중력·레벨은 마라톤과 같다", () => {
  assert.ok(MODES.includes(BURST));
  assert.ok(RECORD_MODES.includes(BURST));
  assert.equal(findMode("burst"), BURST);
  assert.equal(BURST.goal, MARATHON.goal);
  assert.equal(BURST.gravityFor, BURST.gravityFor);
  for (const lines of [0, 10, 95, 150]) {
    const state = { stats: { lines }, level: 0, score: 1 };
    state.level = BURST.levelFor(state);
    assert.equal(state.level, MARATHON.levelFor(state));
    assert.equal(BURST.gravityFor(state), MARATHON.gravityFor(state));
    assert.deepEqual(BURST.check(state), MARATHON.check(state));
  }
  assert.deepEqual(BURST.record, MARATHON.record);
});

test("판의 줄 옮기기: 꽉 찬 줄은 모은 줄 위로 내려가고 그 사이가 올라간다. 바닥 줄을 없애면 모두 내려온다", () => {
  const b = createBoard(3, 5);
  const fill = (y, cells) => cells.forEach((v, x) => set(b, x, y, v));
  fill(1, [1, 0, 0]);
  fill(2, [2, 2, 2]);
  fill(3, [0, 3, 0]);
  fill(4, [4, 4, 4]);
  // 맨 아랫줄은 이미 모은 줄
  assert.deepEqual(sinkLines(b, 1), [2]);
  assert.deepEqual([...b.cells], [0, 0, 0, 1, 0, 0, 0, 3, 0, 2, 2, 2, 4, 4, 4]);
  assert.deepEqual(sinkLines(b, 2), []);
  dropBottom(b, 2);
  assert.deepEqual([...b.cells], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 3, 0]);
});

test("게이지는 지운 줄로 8까지 차고, 가득 찼을 때만 발동한다", () => {
  const game = start();
  fillRow(game, 0);
  fillRow(game, 1);
  dropI(game);
  assert.equal(game.state.stats.lines, 2);
  assert.equal(game.state.burst.gauge, 2);
  game.state.burst.gauge = BURST_GAUGE - 1;
  assert.ok(!game.step(press(BTN.BURST)).some(e => e.type === "burstStart"));
  assert.equal(game.state.burst.left, 0);
  game.step();
  game.state.burst.gauge = BURST_GAUGE - 1;
  for (const y of [0, 1, 2, 3]) fillRow(game, y);
  dropI(game);
  assert.equal(game.state.burst.gauge, BURST_GAUGE, "넘치지 않는다");
  game.step();
  assert.ok(game.step(press(BTN.BURST)).some(e => e.type === "burstStart"));
  assert.equal(game.state.burst.gauge, 0);
  assert.equal(game.state.burst.left, BURST_FRAMES - 1, "발동한 프레임도 센다");
  assert.ok(!game.step({}).some(e => e.type === "burstStart"));
  game.step(press(BTN.BURST));
  assert.equal(game.state.burst.left, BURST_FRAMES - 3, "발동 중에 다시 눌러도 그대로");
});

test("발동 버튼이 없는 모드는 그 입력을 무시한다", () => {
  const a = startGame(MARATHON, 5);
  const b = startGame(MARATHON, 5);
  for (let i = 0; i < 100; i++) {
    a.step();
    b.step(i % 10 === 0 ? press(BTN.BURST) : {});
  }
  assert.deepEqual(b.snapshot(), a.snapshot());
});

test("발동 중 10초는 중력이 멈춘다. 소프트 드롭·하드 드롭·고정 지연은 평소대로고, 끝나면 다시 내려온다", () => {
  const game = start();
  activate(game);
  const y = game.state.active.y;
  idle(game, 300);
  assert.equal(game.state.active.y, y, "저절로 내려오지 않는다");

  // 소프트 드롭: 발동하지 않은 판과 같은 빠르기
  const normal = start();
  for (let i = 0; i < 12; i++) {
    normal.step({ held: BTN.SOFT });
    game.step({ held: BTN.SOFT });
  }
  assert.equal(game.state.active.y - y, normal.state.active.y - y);
  assert.ok(game.state.active.y > y);

  // 바닥에 닿으면 고정 지연 뒤에 고정된다
  while (game.ghostY() > game.state.active.y) game.step({ held: BTN.SOFT });
  const pieces = game.state.stats.pieces;
  idle(game, MODERN.lock.delay + 1);
  assert.equal(game.state.stats.pieces, pieces + 1);

  const left = game.state.burst.left;
  const events = idle(game, left);
  assert.deepEqual(
    events.filter(e => e.type === "burstEnd").map(e => e.lines),
    [0]
  );
  const at = game.state.active.y;
  idle(game, 120);
  assert.ok(game.state.active.y > at, "중력이 돌아온다");
});

test("고정 중력(맞춤 규칙)과 20G도 발동 중에는 멈춘다", () => {
  const rules = { ...MODERN, id: "test", gravityMode: /** @type {const} */ ("fixed"), gravity: 20 };
  const game = start(rules);
  const floor = game.state.active.y;
  assert.equal(floor, game.ghostY(), "20G: 나오자마자 바닥");
  activate(game);
  game.step(press(BTN.HARD));
  idle(game, 2);
  assert.ok(game.ghostY() > game.state.active.y, "발동 중에 나온 피스는 위에 있다");
});

test("발동 중 가득 찬 줄은 지워지지 않고 바닥에 모였다가, 시간이 끝나면 한꺼번에 지워진다", () => {
  const game = start();
  activate(game);
  const { state } = game;
  // 아래에서 둘째·셋째 줄을 채우면 I가 두 줄을 완성한다. 맨 아랫줄은 덜 찬 채로 남는다
  set(state.board, 4, state.board.height - 1, GARBAGE);
  set(state.board, 0, state.board.height - 1, GARBAGE);
  fillRow(game, 1);
  fillRow(game, 2);
  const score = state.score;
  const events = dropI(game);
  const lock = events.find(e => e.type === "lock");
  assert.equal(lock.lines, 0);
  assert.equal(lock.stacked, 2);
  assert.equal(lock.kept, 2);
  assert.equal(state.stats.lines, 0, "아직 지운 줄이 아니다");
  assert.equal(state.combo, -1);
  assert.equal(state.burst.gauge, 0, "발동 중에는 게이지가 차지 않는다");
  assert.equal(rowText(state.board, 0), "##########");
  assert.equal(rowText(state.board, 1), "##########");
  assert.equal(rowText(state.board, 2), "#...#.....", "덜 찬 줄은 위로 올라간다");
  const dropped = state.score - score;
  assert.ok(dropped > 0 && dropped < 100, "하드 드롭 점수만");

  // 한 번 더: 이미 모은 줄 위에 쌓인다
  game.step();
  fillRow(game, 4);
  Object.assign(state.active, { type: "I", rot: 1, x: -2, y: 18 });
  game.step(press(BTN.HARD));
  assert.equal(state.burst.rows, 3);

  const before = state.score;
  const ended = idle(game, state.burst.left);
  const end = ended.find(e => e.type === "burstEnd");
  assert.equal(end.lines, 3);
  assert.equal(end.points, burstPoints(3, 1));
  assert.equal(state.score - before, end.points);
  assert.equal(state.stats.lines, 3);
  assert.equal(state.burst.rows, 0);
  assert.equal(state.burst.gauge, 0, "모은 줄은 게이지에 들어가지 않는다");
  assert.equal(rowText(state.board, 0), "#...#.....", "모은 줄만 없어진다");
});

test("점수: 한 줄은 싱글과 같고 모은 수가 많을수록 줄당 점수가 커지며, 레벨을 곱한다", () => {
  assert.equal(burstPoints(0, 5), 0);
  assert.equal(burstPoints(1, 1), 100);
  assert.equal(burstPoints(4, 1), 1000);
  assert.equal(burstPoints(8, 2), 7200);
  assert.equal(burstPoints(12, 1), 7800);
  for (let n = 2; n < 20; n++) assert.ok(burstPoints(n, 1) / n > burstPoints(n - 1, 1) / (n - 1));
});

test("모은 줄이 목표를 넘기면 지울 때 완주하고, 레벨은 지운 줄로 오른다", () => {
  const game = start();
  game.state.stats.lines = 148;
  game.state.level = BURST.levelFor(game.state);
  activate(game);
  fillRow(game, 0);
  fillRow(game, 1);
  dropI(game);
  assert.equal(game.state.over, null);
  const events = idle(game, game.state.burst.left);
  assert.equal(game.state.over, "clear");
  assert.equal(game.state.stats.lines, 150);
  assert.ok(events.some(e => e.type === "burstEnd"));
});

/** 스폰 자리가 막히도록 가운데 기둥을 쌓고(줄은 덜 차게) 하드 드롭한다 */
const blockSpawn = game => {
  const { board } = game.state;
  for (let y = 17; y < board.height - game.state.burst.rows; y++) for (let x = 3; x < 7; x++) set(board, x, y, GARBAGE);
  Object.assign(game.state.active, { type: "O", rot: 0, x: 0, y: 19 });
};

test("막히면 그 자리에서 모은 줄을 지우고, 나올 수 있게 되면 판이 이어진다", () => {
  const game = start();
  activate(game);
  for (const y of [0, 1, 2, 3]) fillRow(game, y);
  dropI(game);
  assert.equal(game.state.burst.rows, 4);
  game.step();
  blockSpawn(game);
  const events = game.step(press(BTN.HARD));
  assert.equal(events.find(e => e.type === "burstEnd").lines, 4);
  assert.equal(game.state.over, null);
  assert.ok(game.state.active);
  assert.equal(game.state.burst.left, 0);
  assert.equal(game.state.stats.lines, 4);
});

test("모은 줄이 없이 막히면 게임 오버", () => {
  const game = start();
  activate(game);
  blockSpawn(game);
  game.step(press(BTN.HARD));
  assert.equal(game.state.over, "blockOut");
});

test("발동이 끝나 판이 내려오면 겹치게 된 피스도 함께 내려온다", () => {
  const game = start();
  activate(game);
  fillRow(game, 0);
  fillRow(game, 1);
  dropI(game);
  game.step();
  const { state } = game;
  // 피스 바로 위에 지붕을 두면 판이 내려올 때 겹친다
  Object.assign(state.active, { type: "O", rot: 0, x: 0, y: 30 });
  for (const x of [0, 1, 2]) set(state.board, x, 29, GARBAGE);
  state.burst.left = 1;
  game.step();
  assert.equal(state.burst.left, 0);
  assert.equal(state.active.y, 32);
  assert.ok(game.activeCells().every(([x, y]) => !get(state.board, x, y)));
});

test("퍼즐로 가져갈 때 모은 꽉 찬 줄은 빼고 담는다", () => {
  const game = start();
  activate(game);
  set(game.state.board, 4, game.state.board.height - 1, GARBAGE);
  fillRow(game, 1);
  dropI(game);
  const { cells } = sceneToPuzzle(game.state);
  const bottom = [...cells.slice(19 * 10)].map(v => (v ? "#" : ".")).join("");
  assert.equal(bottom, "#...#.....");
});

/** 실제 입력으로 게이지를 채우고 발동해 줄을 모은 판의 프레임별 입력 */
const recorded = () => {
  const { charge, stack } = planBurst();
  return [
    {},
    ...inputsOf(charge),
    ...inputsOf([[BTN.BURST, 1]]),
    ...inputsOf(stack),
    ...Array.from({ length: BURST_FRAMES }, () => ({})),
  ];
};

test("같은 입력이면 같은 판: 리플레이·공유 코드·이어서 하기가 같은 결과를 낸다", async () => {
  const inputs = recorded();
  const game = createGame({ rules: PRESETS.modern, seed: SEED, mode: BURST, handling: HANDLING });
  const recorder = createRecorder({ seed: SEED, mode: BURST, rules: PRESETS.modern, handling: game.handling });
  const journal = createRunJournal({ id: "x", mode: "burst", seed: SEED, rules: PRESETS.modern, handling: {} });
  const events = [];
  let checkpoint = null;
  // 끝까지 둔 판이 되도록, 발동이 끝난 뒤에는 막힐 때까지 그 자리에 떨어뜨린다
  for (let i = 0; !game.state.over && i < 5000; i++) {
    const { held = 0, pressed = 0 } = inputs[i] ?? (i % 2 ? {} : press(BTN.HARD));
    recorder.input(held, pressed);
    journal.input(held, pressed);
    events.push(...game.step({ held, pressed }));
    // 발동 중, 줄을 모은 상태의 저장 지점
    if (!checkpoint && game.state.burst.rows >= 2)
      checkpoint = { steps: journal.entry.steps, fingerprint: runFingerprint(game), burst: { ...game.state.burst } };
  }
  const end = events.find(e => e.type === "burstEnd");
  assert.ok(end.lines >= 2, `모아서 지운 줄: ${end.lines}`);
  assert.ok(game.state.score > end.points);

  const replay = sanitizeReplay(recorder.finish(game.state), findMode);
  assert.ok(
    replay.inputs.some(([, , pressed]) => pressed & BTN.BURST),
    "발동이 입력으로 남는다"
  );
  assert.ok(game.state.over, "끝난 판");
  assert.equal(verifyReplay(replay, findMode).ok, true);
  const shared = sanitizeReplay(await decodeReplayCode(await encodeReplayCode(replay)), findMode);
  assert.deepEqual(verifyReplay(shared, findMode).actual, verifyReplay(replay, findMode).actual);
  const player = createPlayer(shared, findMode);
  while (!player.done) player.step();
  assert.equal(runFingerprint(player.game), runFingerprint(game));
  assert.ok(analyzeReplay(replay, findMode).markers.some(m => m.kind === "highlight" && /몰아 지우기/.test(m.label)));

  // 이어서 하기: 저장 지점까지의 기록을 다시 돌리면 같은 게이지·남은 시간·모은 줄
  assert.ok(checkpoint, "줄을 모은 저장 지점");
  const saved = {
    ...journal.entry,
    steps: checkpoint.steps,
    inputs: journal.entry.inputs.filter(([step]) => step < checkpoint.steps),
    frame: 0,
    lines: 0,
    fingerprint: checkpoint.fingerprint,
  };
  assert.ok(readSuspendedRun(saved), "발동 입력이 있는 기록도 읽는다");
  const resumed = createGame({ rules: PRESETS.modern, seed: SEED, mode: BURST, handling: HANDLING });
  await replayRunJournal(saved, {
    applyInput: (held, pressed) => resumed.step({ held, pressed }),
    applyAction: () => {},
  });
  assert.deepEqual(resumed.state.burst, checkpoint.burst);
  assert.equal(runFingerprint(resumed), checkpoint.fingerprint);
});
