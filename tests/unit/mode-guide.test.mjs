import test from "node:test";
import assert from "node:assert/strict";
import { GUIDE_GROUPS, guideEntries, guideIdOf } from "../../js/ui/mode-guide-text.js";
import { MODES } from "../../js/modes/index.js";
import { dailyBase, dailyMode } from "../../js/modes/daily.js";
import { dailyPuzzleMode } from "../../js/modes/daily-puzzle.js";
import { encodePuzzle, PUZZLE_CELLS } from "../../js/modes/custom-puzzle.js";
import { customPuzzleMode } from "../../js/modes/custom-puzzle-mode.js";
import { encodePack, packStageMode } from "../../js/modes/puzzle-pack.js";
import { PUZZLES, puzzleMode } from "../../js/modes/puzzles.js";
import { LEVELS, STYLES, versusMode } from "../../js/modes/versus.js";
import { COUNTS, meleeMode } from "../../js/modes/melee.js";
import { EXPEDITION_STAGES } from "../../js/modes/expedition.js";
import { TIME_SHIFT_STAGES, timeShiftDemo, timeShiftMode } from "../../js/modes/time-shift.js";
import { DRILLS, practiceMode } from "../../js/modes/practice.js";
import { INTRO_LESSONS } from "../../js/modes/intro-lessons.js";
import { GESTURE_LESSONS } from "../../js/modes/gesture-lessons.js";
import { BATTLE_LESSONS } from "../../js/modes/battle-lessons.js";
import { BUILD_LESSONS } from "../../js/modes/build-lessons.js";
import { DOWNSTACK_LESSONS } from "../../js/modes/downstack.js";
import { FINESSE_LESSONS } from "../../js/modes/finesse-lessons.js";

const board = new Uint8Array(PUZZLE_CELLS);
board[board.length - 1] = 1;
const codes = ["I", "O"].map(pieces => encodePuzzle({ cells: board, pieces }));

/** 이 게임에서 시작할 수 있는 모든 판의 모드. 새 종류를 더하면 여기에도 적는다 */
const everyMode = () => [
  ...MODES,
  ...["2026-12-01", "2026-12-02", "2026-12-03"].map(dailyMode),
  ...LEVELS.flatMap(level => STYLES.map(style => versusMode(level, style.id))),
  ...LEVELS.flatMap(level => COUNTS.map(count => meleeMode(level, count))),
  ...PUZZLES.map(puzzleMode),
  customPuzzleMode({ cells: board, pieces: "I" }),
  packStageMode(encodePack({ title: "팩", puzzles: codes }), 0),
  dailyPuzzleMode(encodePuzzle({ cells: board, pieces: "I", title: "2026-12-01" }), {
    key: "2026-12-01",
    family: "fill",
  }),
  ...EXPEDITION_STAGES,
  ...TIME_SHIFT_STAGES.map(stage => timeShiftMode(null, stage)),
  timeShiftDemo(),
  ...DRILLS.map(practiceMode),
  ...INTRO_LESSONS,
  ...GESTURE_LESSONS,
  ...BATTLE_LESSONS,
  ...BUILD_LESSONS,
  ...DOWNSTACK_LESSONS,
  ...FINESSE_LESSONS,
  // 규칙 편집의 시험 플레이
  { id: "rules-trial", practice: true },
];

test("모든 모드에 모드 안내 항목이 있고, 모든 항목은 어떤 모드의 설명이다", () => {
  const ids = guideEntries().map(entry => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  const used = new Set();
  for (const [index, mode] of everyMode().entries()) {
    assert.ok(mode, `모드를 만들지 못했어요: ${index}번째`);
    const id = guideIdOf(mode);
    assert.ok(id && ids.includes(id), `${mode.id} 모드의 안내 항목이 없어요`);
    used.add(id);
  }
  assert.deepEqual(
    ids.filter(id => !used.has(id)),
    []
  );
});

test("안내에 없는 새 모드는 항목이 없다고 알린다", () => {
  assert.equal(guideIdOf({ id: "brand-new" }), null);
});

test("모드마다 분량 묶음·오늘의 도전·시험 플레이가 맞는 항목으로 간다", () => {
  const of = id => guideIdOf(MODES.find(mode => mode.id === id));
  for (const mode of MODES.filter(m => m.family)) assert.equal(guideIdOf(mode), mode.family);
  assert.equal(of("relaxed"), "relaxed");
  assert.equal(guideIdOf(dailyMode("2026-12-01")), "daily");
  assert.equal(guideIdOf({ id: "rules-trial", practice: true }), "endless");
  assert.ok(dailyBase("2026-12-01"));
});

test("항목마다 묶음·목표·끝나는 조건이 있고 빈 칸은 뺀다", () => {
  const groups = new Set(GUIDE_GROUPS.map(([id]) => id));
  for (const entry of guideEntries()) {
    assert.ok(groups.has(entry.group), entry.id);
    for (const key of ["title", "goal", "end"]) assert.ok(entry[key], `${entry.id}.${key}`);
    if ("record" in entry) assert.ok(entry.record, `${entry.id}.record`);
    if ("rules" in entry) assert.ok(entry.rules.length > 0, `${entry.id}.rules`);
    assert.doesNotMatch(JSON.stringify(entry), /undefined|NaN|Infinity|\{\w+\}/, entry.id);
  }
});

test("글의 수치는 모드 코드의 값이다", () => {
  const text = id => JSON.stringify(guideEntries().find(entry => entry.id === id));
  for (const part of ["8줄을 지우면", "10초 동안", "4줄 1,000점", "8줄 3,600점", "12줄 7,800점", "150줄"])
    assert.ok(text("burst").includes(part), part);
  for (const part of ["150줄을 지우며", "10줄마다", "15예요"]) assert.ok(text("marathon").includes(part), part);
  assert.ok(text("ultra").includes("2분 동안"));
  assert.ok(text("sprint").includes("20·40·100줄"));
  assert.ok(text("dig").includes("5·10·18·100줄"));
  assert.ok(text("master").includes("999"));
});
