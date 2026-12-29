// Master 구간 시간(G9)과 누적 통계(G19): 저장·비교·백업·결정론
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveResult } from "../../js/app/finish.js";
import { resultModel } from "../../js/app/result-model.js";
import { MASTER, SPRINT_40 } from "../../js/modes/index.js";
import { MODERN, PRESETS } from "../../js/rules/presets.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createRecords } from "../../js/storage/records.js";
import { createSectionBests, sanitizeSectionBests, SECTION_BESTS_KEY } from "../../js/storage/section-bests.js";
import { createPlayTotals, sanitizePlayTotals, PLAY_TOTALS_KEY } from "../../js/storage/play-totals.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { masterRun } from "../helpers/master-run.mjs";

const newStore = () => createStore(memoryBackend());
const ended = ({ over = "blockOut", frame = 9000, pieces = 150, lines = 40, level = 250, clears = {} } = {}) => ({
  over,
  frame,
  score: 0,
  level,
  stats: { pieces, lines },
  tally: { clears, perfect: 1 },
});

test("최고 구간은 구간마다 빠른 값만 남기고, 규칙별로 따로다", () => {
  const bests = createSectionBests(newStore());
  assert.deepEqual(bests.update(MASTER, MODERN, [3000, 7000]), []);
  assert.deepEqual(bests.list(MASTER, MODERN), [3000, 4000]);
  // 첫 구간은 느리고 둘째는 빠르다. 셋째는 처음
  assert.deepEqual(bests.update(MASTER, MODERN, [3500, 6000, 9000]), [3000, 4000]);
  assert.deepEqual(bests.list(MASTER, MODERN), [3000, 2500, 3000]);
  // 구간을 하나도 못 마친 판은 아무것도 바꾸지 않는다
  bests.update(MASTER, MODERN, []);
  assert.deepEqual(bests.list(MASTER, MODERN), [3000, 2500, 3000]);
  assert.deepEqual(bests.list(MASTER, PRESETS.retro), []);
});

test("저장 값 검사: 모르는 키·음수·글자는 버린다", () => {
  assert.deepEqual(sanitizeSectionBests({ "master|modern": [10, -1, "3"], "sprint40|modern": [1], "master|x": [1] }), {
    "master|modern": [10, null, null],
  });
  assert.deepEqual(sanitizePlayTotals({ games: 3, lines: -2, pieces: "9", extra: 1 }), {
    games: 3,
    frames: 0,
    pieces: 0,
    lines: 0,
    quads: 0,
    tspins: 0,
    perfect: 0,
  });
});

const finishWith = store => {
  const sectionBests = createSectionBests(store);
  const playTotals = createPlayTotals(store);
  const stores = {
    records: createRecords(store),
    sprintHistory: { add: () => {} },
    achievements: { evaluate: () => [] },
    achievementContext: () => ({}),
    replays: { saveLast: () => {}, saveRanked: () => {} },
    sectionBests,
    playTotals,
  };
  const finish = (state, { mode = MASTER, splits = [], counted = true } = {}) =>
    saveResult({ mode, rules: MODERN, state, splits, playerName: "", versus: null, recorder: null, counted }, stores);
  return { finish, sectionBests, playTotals };
};

test("끝난 판만 누적 통계에 한 번 더하고, 너무 일찍 끝난 판·세지 않는 판은 뺀다", () => {
  const { finish, playTotals } = finishWith(newStore());
  finish(ended({ clears: { "none-4": 2, "full-2": 3, "mini-1": 1, "full-0": 5 } }));
  finish(ended({ over: "clear", frame: 1000 }), { mode: SPRINT_40 });
  finish(ended({ frame: 300, pieces: 5, lines: 0 }));
  finish(ended(), { counted: false });
  assert.deepEqual(playTotals.read(), {
    games: 2,
    frames: 10000,
    pieces: 300,
    lines: 80,
    quads: 2,
    tspins: 4,
    perfect: 2,
  });
});

test("Master 결과: 구간 시간과 고치기 전 최고 구간의 차이를 보인다", () => {
  const { finish } = finishWith(newStore());
  finish(ended(), { splits: [3000, 7000] });
  const splits = [2940, 7060];
  const saved = finish(ended(), { splits });
  assert.deepEqual(saved.sectionBests, [3000, 4000]);
  const model = resultModel({
    ...saved,
    mode: MASTER,
    rules: MODERN,
    state: { ...ended(), tally: { clears: {}, perfect: 0, inputs: 0 } },
    splits,
    keymap: {},
    timeShiftCleared: [],
    finesseScene: () => null,
  });
  assert.deepEqual(
    model.splits.rows.map(r => [r.label, r.time, r.delta, r.newBest]),
    [
      ["0–100", "0:49.00", "-1.00초", true],
      ["100–200", "1:08.67", "+2.00초", false],
    ]
  );
  assert.match(model.moreSummary, /새 구간 기록 1개/);
  assert.equal(model.splits.raceBestHidden, true);
});

test("Master 첫 구간에 못 닿으면 빈 표 대신 안내한다", () => {
  const model = resultModel({
    mode: MASTER,
    rules: MODERN,
    state: ended({ level: 50 }),
    splits: [],
    sectionBests: [],
    freshAchievements: [],
    packSaved: true,
    timeShiftSaved: true,
    timeShiftCleared: [],
    keymap: {},
  });
  assert.equal(model.splits.tableHidden, true);
  assert.match(model.splits.note, /레벨 100부터/);
});

test("백업: 최고 구간과 누적 통계를 담고 되돌리며, 백업에 없으면 비운다", () => {
  const source = newStore();
  const { finish } = finishWith(source);
  finish(ended(), { splits: [3000] });
  const file = JSON.parse(JSON.stringify(createBackup(source, "2026-12-29T00:00:00.000Z")));
  const target = newStore();
  assert.equal(
    restoreBackup(
      target,
      parseBackup(file, () => MASTER)
    ),
    true
  );
  assert.deepEqual(createSectionBests(target).list(MASTER, MODERN), [3000]);
  assert.equal(createPlayTotals(target).read().games, 1);
  delete file.data[SECTION_BESTS_KEY];
  delete file.data[PLAY_TOTALS_KEY];
  restoreBackup(
    target,
    parseBackup(file, () => MASTER)
  );
  assert.deepEqual(createSectionBests(target).list(MASTER, MODERN), []);
  assert.equal(createPlayTotals(target).read().games, 0);
});

test("같은 입력은 같은 구간 시각을 만든다(결정론)", () => {
  const a = masterRun(210);
  const b = masterRun(210);
  assert.equal(a.reached.length, 2);
  assert.deepEqual(a.reached, b.reached);
});
