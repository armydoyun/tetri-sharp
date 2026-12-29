// 사라지는 블록: 보이는 정도의 시간표, 줄 삭제를 따라 내려오는 고정 시각, 판·리플레이는 그대로라는 것, 기록.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../../js/core/engine.js";
import { get, set } from "../../js/core/board.js";
import { GARBAGE } from "../../js/core/pieces.js";
import { ENDLESS, MARATHON, MODES, VANISH, findMode } from "../../js/modes/index.js";
import { RANK_STEPS } from "../../js/modes/ranks.js";
import { VANISH_END, VANISH_HOLD, vanishAlpha } from "../../js/render/vanish.js";
import { createRecorder, verifyReplay } from "../../js/replay/replay.js";
import { createRecords } from "../../js/storage/records.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { SEED, startGame } from "../helpers/challenge-play.mjs";

const drop = (game, onInput) => {
  for (const input of [{ held: BTN.HARD, pressed: BTN.HARD }, {}]) {
    onInput?.(input);
    game.step(input);
  }
};

test("0.5초 또렷이 보이고 1초에 걸쳐 흐려져, 1.5초부터 안 보인다", () => {
  assert.equal(VANISH_HOLD, 30);
  assert.equal(VANISH_END, 90);
  assert.equal(vanishAlpha(0, false), 1);
  assert.equal(vanishAlpha(30, false), 1);
  assert.equal(vanishAlpha(60, false), 0.5);
  assert.ok(vanishAlpha(89, false) > 0);
  assert.equal(vanishAlpha(90, false), 0);
});

test("움직임을 줄인 설정: 흐려지는 과정 없이 1.5초에 사라진다", () => {
  for (const age of [0, 31, 60, 89]) assert.equal(vanishAlpha(age, true), 1, String(age));
  assert.equal(vanishAlpha(90, true), 0);
});

test("다른 모드 목록의 도전: 중력은 마라톤 곡선, 끝은 게임 오버뿐, 랭크 없음", () => {
  assert.ok(MODES.includes(VANISH));
  assert.equal(findMode("vanish"), VANISH);
  assert.equal(RANK_STEPS.vanish, undefined);
  for (const lines of [0, 9, 10, 55, 500]) {
    const state = { stats: { lines }, level: 0 };
    state.level = VANISH.levelFor(state);
    assert.equal(state.level, MARATHON.levelFor(state));
    assert.equal(VANISH.gravityFor(state), MARATHON.gravityFor(state));
  }
  assert.equal(VANISH.check({ stats: { lines: 9999 } }), null);
  assert.equal(ENDLESS.check({}), null);
});

test("고정한 칸에 그 프레임을 적고, 줄이 지워지면 판과 같이 내려온다", () => {
  const game = startGame(VANISH, 3);
  game.step();
  const { board, vanish } = game.state;
  const bottom = board.height - 1;
  // 맨 아랫줄은 네 칸만 비우고, 그 위에 시각을 알아볼 칸 하나를 둔다
  for (let x = 0; x < 6; x++) set(board, x, bottom, GARBAGE);
  set(board, 0, bottom - 1, GARBAGE);
  vanish.lockedAt[(bottom - 1) * 10] = 7;
  game.state.active.type = "I";
  for (let i = 0; i < 4; i++) {
    game.step({ held: BTN.RIGHT, pressed: BTN.RIGHT });
    game.step();
  }
  drop(game);
  assert.equal(game.state.stats.lines, 1);
  assert.ok(get(board, 0, bottom));
  assert.equal(vanish.lockedAt[bottom * 10], 7);
  assert.equal(vanish.lockedAt[(bottom - 1) * 10], 0);

  drop(game);
  const filled = [...board.cells.keys()].filter(i => board.cells[i] && i !== bottom * 10);
  assert.equal(filled.length, 4);
  for (const i of filled) assert.equal(vanish.lockedAt[i], game.state.frame - 1, "고정한 프레임");
});

test("그리기만의 효과: 판은 마라톤과 같고, 리플레이가 고정 시각까지 똑같이 되살린다", () => {
  const game = startGame(VANISH, SEED);
  const plain = startGame(ENDLESS, SEED);
  const recorder = createRecorder({ seed: SEED, mode: VANISH, rules: game.rules, handling: game.handling });
  for (let i = 0; i < 60 && !game.state.over; i++) {
    drop(game, input => recorder.input(input.held ?? 0, input.pressed ?? 0));
    drop(plain);
  }
  assert.equal(game.state.over, plain.state.over);
  assert.ok(game.state.over);
  assert.deepEqual(game.state.board.cells, plain.state.board.cells);
  let replayed;
  const verified = verifyReplay(recorder.finish(game.state), findMode, state => (replayed = state));
  assert.ok(verified.ok);
  assert.deepEqual(replayed.vanish.lockedAt, game.state.vanish.lockedAt);
});

test("기록은 지운 줄 수가 많을수록 위", () => {
  const records = createRecords(createStore(memoryBackend()));
  const entry = lines => ({ frames: 3000, lines, pieces: 30, date: "2026-12-29" });
  assert.equal(VANISH.isRecordable({ stats: { lines: 0 } }), false);
  records.add(VANISH, VANISH.rules, entry(3));
  records.add(VANISH, VANISH.rules, entry(12));
  assert.deepEqual(records.list(VANISH, VANISH.rules).map(VANISH.formatRecord), ["12줄", "3줄"]);
});
