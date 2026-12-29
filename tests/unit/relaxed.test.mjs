// 느긋한 무한과 퍼펙트 클리어 연속: 끝나는(안 끝나는) 경계, 판 저장·되살리기의 결정론, 저장 크기, 백업, 검사.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../../js/core/engine.js";
import { set } from "../../js/core/board.js";
import { GARBAGE } from "../../js/core/pieces.js";
import { ARCADE, MODERN, RETRO } from "../../js/rules/presets.js";
import { MODES, PC_STREAK, RECORD_MODES, RELAXED, findMode } from "../../js/modes/index.js";
import { runFingerprint } from "../../js/storage/suspended-run.js";
import { RELAXED_BOARD_KEY, createRelaxedBoards, sanitizeRelaxedBoard } from "../../js/storage/relaxed-board.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createRecorder, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { PC_MOVES, SEED, play, startGame } from "../helpers/challenge-play.mjs";

const drop = game => {
  const events = game.step({ held: BTN.HARD, pressed: BTN.HARD });
  return [...events, ...game.step()];
};

/** 아랫줄부터 rows줄을 채운다(빈칸 x=hole) */
const fill = (game, rows, hole = 9) => {
  const { board } = game.state;
  for (let y = board.height - rows; y < board.height; y++)
    for (let x = 0; x < board.width; x++) set(board, x, y, x === hole ? 0 : GARBAGE);
};
const filled = board => board.cells.filter(v => v).length;

test("두 모드는 다른 모드에 있고, 느긋한 무한은 기록표가 없다", () => {
  for (const mode of [PC_STREAK, RELAXED]) {
    assert.ok(MODES.includes(mode));
    assert.equal(findMode(mode.id), mode);
  }
  assert.ok(RECORD_MODES.includes(PC_STREAK));
  assert.ok(!RECORD_MODES.includes(RELAXED));
  assert.equal(RELAXED.isRecordable(startGame(RELAXED, 1).state), false);
  assert.equal(RELAXED.gravityFor, undefined, "속도는 규칙의 값으로 고정");
});

for (const rules of [MODERN, RETRO, ARCADE]) {
  test(`느긋한 무한(${rules.name}): 막히면 판만 비우고 계속한다`, () => {
    const game = startGame(RELAXED, 5, rules);
    game.step();
    let resets = 0;
    for (let i = 0; i < 300; i++) resets += drop(game).filter(e => e.type === "boardReset").length;
    for (let i = 0; i < 200000 && resets < 2; i++) resets += game.step().filter(e => e.type === "boardReset").length;
    assert.ok(resets >= 2);
    assert.equal(game.state.over, null);
    assert.equal(game.state.persist.resets, resets);
    assert.ok(game.state.stats.pieces > 20, "피스 수는 이어진다");
  });
}

test("느긋한 무한: Block Out 경계 — 생성 자리가 막힌 그때만 비운다", () => {
  const game = startGame(RELAXED, 3);
  game.step();
  // 생성 자리 바로 아래까지 채워도 새 피스가 들어가면 비우지 않는다
  fill(game, 18, 0);
  assert.equal(game.state.persist.resets, 0);
  fill(game, 22, 0);
  const events = [];
  for (let i = 0; i < 3 && !game.state.persist.resets; i++) events.push(...drop(game));
  assert.equal(game.state.persist.resets, 1);
  assert.equal(game.state.over, null);
  assert.ok(events.some(e => e.type === "boardReset"));
  assert.ok(game.state.active, "비운 판에 다음 피스가 나온다");
  assert.ok(filled(game.state.board) <= 4);
});

test("느긋한 무한: 저장 → 되살리기 뒤에도 같은 입력이면 같은 판", () => {
  for (const rules of [MODERN, RETRO, ARCADE]) {
    const inputs = i => {
      const button = [BTN.LEFT, BTN.HARD, BTN.CW, BTN.HOLD, BTN.RIGHT, BTN.SOFT][(i * 7) % 6];
      return i % 3 ? { held: 0, pressed: 0 } : { held: button, pressed: button };
    };
    const original = startGame(RELAXED, 99, rules);
    for (let i = 0; i < 900; i++) original.step(inputs(i));
    const copy = startGame(RELAXED, 99, rules);
    copy.restore(JSON.parse(JSON.stringify(original.snapshot())));
    assert.equal(runFingerprint(copy), runFingerprint(original));
    for (let i = 900; i < 3000; i++) {
      original.step(inputs(i));
      copy.step(inputs(i));
    }
    assert.equal(runFingerprint(copy), runFingerprint(original));
    assert.deepEqual(copy.snapshot(), original.snapshot());
  }
});

test("느긋한 무한: 저장 크기는 판 길이와 상관없이 작다", () => {
  const store = createStore(memoryBackend());
  const boards = createRelaxedBoards(store);
  const game = startGame(RELAXED, 7);
  const size = () => {
    assert.ok(boards.save({ id: "a", seed: 7, rules: MODERN, snapshot: game.snapshot() }));
    return JSON.stringify(store.get(RELAXED_BOARD_KEY)).length;
  };
  for (let i = 0; i < 200; i++) drop(game);
  const early = size();
  for (let i = 0; i < 6000; i++) drop(game);
  assert.ok(size() < early + 200);
  assert.ok(size() < 2500);
  assert.equal(boards.load().snapshot.stats.pieces, game.state.stats.pieces);
  boards.discard();
  assert.equal(boards.load(), null);
});

test("느긋한 무한: 이상한 저장 값은 버리고, 백업에 담아 되돌린다", () => {
  const game = startGame(RELAXED, 7);
  for (let i = 0; i < 10; i++) drop(game);
  const good = { v: 1, id: "a", seed: 7, rules: MODERN, snapshot: game.snapshot() };
  assert.ok(sanitizeRelaxedBoard(good));
  const bad = [
    null,
    { ...good, v: 2 },
    { ...good, seed: -1 },
    { ...good, snapshot: { ...good.snapshot, cells: "1" } },
    { ...good, snapshot: { ...good.snapshot, draws: 1e12 } },
    { ...good, snapshot: { ...good.snapshot, queue: ["X"] } },
    { ...good, snapshot: { ...good.snapshot, active: { type: "I" } } },
    { ...good, snapshot: { ...good.snapshot, persist: undefined } },
  ];
  for (const value of bad) assert.equal(sanitizeRelaxedBoard(value), null);

  const from = createStore(memoryBackend());
  createRelaxedBoards(from).save(good);
  const parsed = parseBackup(JSON.parse(JSON.stringify(createBackup(from))), findMode);
  const to = createStore(memoryBackend());
  assert.ok(restoreBackup(to, parsed));
  assert.deepEqual(createRelaxedBoards(to).load().snapshot, good.snapshot);
});

// ---- 퍼펙트 클리어 연속 ----

const arrange = (game, type, lines) => {
  const { board } = game.state;
  lines.forEach((line, i) => {
    const y = board.height - lines.length + i;
    [...line].forEach((ch, x) => set(board, x, y, ch === "#" ? GARBAGE : 0));
  });
  game.state.active.type = type;
};
/** O를 왼쪽 벽까지 밀어 떨어뜨린다 */
const dropLeft = game => {
  for (let i = 0; i < 5; i++) {
    game.step({ held: BTN.LEFT, pressed: BTN.LEFT });
    game.step();
  }
  drop(game);
};

test("PC 연속: 빈 판에서 시작해 입력만으로 PC, 다음 PC를 위해 높이가 다시 4줄", () => {
  const game = startGame(PC_STREAK, SEED);
  assert.equal(filled(game.state.board), 0);
  game.step();
  play(game, PC_MOVES);
  assert.equal(game.state.over, null);
  assert.equal(game.state.challenge.count, 1);
  assert.equal(game.state.limitRows, 4);
  assert.equal(filled(game.state.board), 0);
  assert.equal(PC_STREAK.hudLines(game.state).value, "1");
});

test("PC 연속: 4줄까지는 이어지고 5번째 줄에 블록이 남으면 끝", () => {
  const game = startGame(PC_STREAK, 2);
  game.step();
  arrange(game, "O", ["##........", "##........"]);
  dropLeft(game);
  assert.equal(game.state.over, null, "높이 4");
  game.state.active.type = "O";
  dropLeft(game);
  assert.equal(game.state.over, "pcBreak", "높이 6");
});

test("PC 연속: 줄을 지우면 남은 높이가 그만큼 준다", () => {
  const game = startGame(PC_STREAK, 2);
  game.step();
  // O가 맨 아랫줄을 채워 지우면, 남는 높이는 3줄
  arrange(game, "O", ["..########"]);
  dropLeft(game);
  assert.equal(game.state.stats.lines, 1);
  assert.equal(game.state.limitRows, 3);
  assert.equal(game.state.over, null);
  arrange(game, "O", ["##........", "##........"]);
  dropLeft(game);
  assert.equal(game.state.over, "pcBreak", "남은 3줄을 넘는다(높이 4)");
});

test("PC 연속: 2줄 PC도 센다", () => {
  const game = startGame(PC_STREAK, 2);
  game.step();
  arrange(game, "O", ["..########", "..########"]);
  dropLeft(game);
  assert.equal(game.state.challenge.count, 1);
  assert.equal(game.state.limitRows, 4);
});

test("PC 연속: 기록은 PC 수, 리플레이가 같은 결과를 낸다", () => {
  const game = startGame(PC_STREAK, SEED);
  const recorder = createRecorder({ seed: SEED, mode: PC_STREAK, rules: MODERN, handling: game.handling });
  const record = input => recorder.input(input.held, input.pressed);
  record({ held: 0, pressed: 0 });
  game.step();
  play(game, PC_MOVES, record);
  while (!game.state.over) {
    for (const input of [
      { held: BTN.HARD, pressed: BTN.HARD },
      { held: 0, pressed: 0 },
    ]) {
      if (game.state.over) break;
      record(input);
      game.step(input);
    }
  }
  assert.equal(game.state.over, "pcBreak");
  assert.deepEqual(PC_STREAK.entryFields(game.state), { pc: 1 });
  const replay = sanitizeReplay(JSON.parse(JSON.stringify(recorder.finish(game.state))), findMode);
  assert.ok(verifyReplay(replay, findMode).ok);
});
