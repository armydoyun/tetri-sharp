// 끝난 판의 저장 효과(js/app/finish.js): 너무 일찍 끝난 판은 기록표에 넣지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveResult } from "../../js/app/finish.js";
import { SPRINT_40, SURVIVAL, ULTRA } from "../../js/modes/index.js";
import { dailyMode } from "../../js/modes/daily.js";
import { MODERN } from "../../js/rules/presets.js";
import { createRecords } from "../../js/storage/records.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";

const ignore = () => {};
const setup = () => {
  const records = createRecords(createStore(memoryBackend()));
  const stores = {
    records,
    sprintHistory: { add: ignore },
    achievements: { evaluate: () => [] },
    achievementContext: () => ({}),
    replays: { saveLast: ignore, saveRanked: ignore },
  };
  const finish = (mode, state) =>
    saveResult(
      {
        mode,
        rules: MODERN,
        state,
        splits: [],
        playerName: "",
        reviewPractice: false,
        guided: false,
        usedHint: false,
        versus: null,
        recorder: null,
      },
      stores
    );
  return { records, finish };
};

const ended = ({ over = "blockOut", frame = 600, pieces = 6, lines = 0, score = 40, level = 1 }) => ({
  over,
  frame,
  score,
  level,
  stats: { pieces, lines },
});

test("너무 일찍 끝난 판은 기록표에 넣지 않고 새 기록도 아니다", () => {
  for (const [mode, state] of [
    [ULTRA, ended({})],
    [SURVIVAL, ended({})],
    [dailyMode("2026-12-29"), ended({})],
  ]) {
    const { records, finish } = setup();
    assert.ok(mode.isRecordable(state), `${mode.id}: 모드 조건만으로는 기록할 판이다`);
    const saved = finish(mode, state);
    assert.equal(saved.tooShort, true, mode.id);
    assert.equal(saved.outcome, null, mode.id);
    assert.equal(saved.best, null, mode.id);
    assert.deepEqual(records.list(mode, MODERN), [], mode.id);
  }
});

test("너무 일찍 끝난 판의 결과에는 이전 최고 기록이 그대로 보인다", () => {
  const { records, finish } = setup();
  finish(ULTRA, ended({ over: "timeUp", frame: 7200, pieces: 200, lines: 60, score: 100 }));
  const before = records.list(ULTRA, MODERN);
  // 점수가 더 높아도 일찍 끝난 판(20초 안, 줄 0)이면 남기지 않는다
  const saved = finish(ULTRA, ended({ score: 5000 }));
  assert.equal(saved.outcome, null);
  assert.equal(saved.best.score, 100);
  assert.deepEqual(records.list(ULTRA, MODERN), before);
});

test("일찍 끝난 판이 아니면 기록한다: 20초를 넘긴 판, 빨리 깬 판", () => {
  for (const [mode, state] of [
    [ULTRA, ended({ frame: 20 * 60 })],
    [SPRINT_40, ended({ over: "clear", frame: 19 * 60, pieces: 100, lines: 40 })],
  ]) {
    const { records, finish } = setup();
    const saved = finish(mode, state);
    assert.equal(saved.outcome.isBest, true, mode.id);
    assert.equal(records.list(mode, MODERN).length, 1, mode.id);
  }
});
