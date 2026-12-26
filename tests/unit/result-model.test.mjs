// 결과 모델(js/app/result-model.js): 모드 종류마다 결과 줄의 순서와 "—" 조건, 주 버튼, 너무 일찍 끝난 판.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../../js/core/engine.js";
import { MODERN } from "../../js/rules/presets.js";
import { findMode } from "../../js/modes/index.js";
import { LEVELS, versusMode } from "../../js/modes/versus.js";
import { PUZZLES, puzzleMode } from "../../js/modes/puzzles.js";
import { TIME_SHIFT_STAGES, timeShiftMode } from "../../js/modes/time-shift.js";
import { FINESSE_LESSONS } from "../../js/modes/finesse-lessons.js";
import { BATTLE_LESSONS } from "../../js/modes/battle-lessons.js";
import { isShortGame, resultModel } from "../../js/app/result-model.js";

/** 끝난 판 하나: 실제 게임 상태에 결과 값만 덮어쓴다 */
const finished = (mode, { over = "blockOut", frames = 3600, lines = 12, pieces = 40, score = 5000 } = {}) => {
  const state = createGame({ rules: mode.rules ?? MODERN, mode, seed: 1 }).state;
  Object.assign(state, { over, frame: frames, score });
  Object.assign(state.stats, { lines, pieces });
  return state;
};

const model = (mode, state, extra = {}) =>
  resultModel({
    mode,
    rules: mode.rules ?? MODERN,
    state,
    outcome: null,
    best: null,
    tooShort: isShortGame(mode, state),
    lastReplay: {},
    freshAchievements: [],
    packSaved: true,
    timeShiftSaved: true,
    splits: [],
    resultPbSplits: undefined,
    versus: null,
    reviewPractice: false,
    failedPuzzleMove: null,
    firstSprint: false,
    countsAchievements: true,
    hasNextStage: false,
    shareChallenge: false,
    pack: null,
    timeShiftCleared: [],
    puzzlesCleared: 0,
    keymap: {},
    canRaceBest: false,
    finesseScene: () => null,
    ...extra,
  });

const names = m => m.stats.map(row => row[0]);
const value = (m, name) => m.stats.find(row => row[0] === name)?.[1];
/** 주 버튼으로 보이는 것: 다음 단계가 보이면 그것, 아니면 다시 하기 */
const primaries = m => [m.next.visible && m.next.primary, m.retry.primary].filter(Boolean).length;

test("기본 모드: 줄 순서가 같고 기록이 없으면 —, 구간이 없는 모드는 구간 기록이 없다", () => {
  const mode = findMode("marathon");
  const m = model(mode, finished(mode));
  assert.deepEqual(names(m), ["시간", "점수", "레벨", "줄", "피스", "초당 피스", "최고 기록", "순위", "랭크"]);
  assert.equal(value(m, "최고 기록"), "—");
  assert.equal(value(m, "순위"), "—");
  assert.equal(m.splits, null);
  assert.equal(m.modeLine, "마라톤 · 모던");
  assert.equal(primaries(m), 1);
  assert.equal(value(model(mode, finished(mode), { outcome: { rank: 9 } }), "순위"), "10위");
  assert.equal(value(model(mode, finished(mode), { outcome: { rank: 10 } }), "순위"), "—");
});

test("Sprint: 깨면 시간 줄을 빼고, 구간을 비교할 수 있으면 최고 기록 대비를 더한다", () => {
  const mode = findMode("sprint40");
  const state = finished(mode, { over: "clear", lines: 40 });
  const m = model(mode, state, { splits: [600, 1300, 1900, 2400], resultPbSplits: [600, 1200, 1800, 2400] });
  assert.ok(!names(m).includes("시간"));
  assert.equal(names(m).at(-1), "최고 기록 대비");
  assert.equal(m.splits.rows.length, 4);
  assert.equal(m.splits.rows[1].slowest, true);
  assert.equal(m.splits.practice.label, "추천 연습 · 10–20줄");
  assert.equal(m.splits.raceBestDisabled, true);
  const none = model(mode, finished(mode, { lines: 3 }));
  assert.equal(none.splits.tableHidden, true);
  assert.equal(none.splits.summary, "같은 순서로 다시 하기");
  assert.ok(names(none).includes("시간"));
});

test("너무 일찍 끝난 판: 초당 피스는 —, 공유를 끄고, 추천 연습을 권하지 않는다", () => {
  const mode = findMode("sprint40");
  const state = finished(mode, { frames: 60, lines: 0, pieces: 12 });
  assert.equal(isShortGame(mode, state), true);
  const m = model(mode, state, { finesseScene: () => assert.fail("분석하지 않는다") });
  assert.equal(value(m, "초당 피스"), "—");
  assert.equal(m.share.disabled, true);
  assert.equal(m.splits.practice, null);
  assert.match(m.note, /너무 일찍 끝난 판/);
  assert.equal(model(mode, finished(mode)).share.disabled, false);
});

test("Survival: 이전 최고와 비교하고, 같은 조건 재도전 단추는 리플레이가 있을 때만 보인다", () => {
  const mode = findMode("survival");
  const state = finished(mode, { frames: 2400 });
  const m = model(mode, state, { outcome: { rank: 0, isBest: true, previousBest: { frames: 1200 } } });
  assert.equal(m.note, "0:30 구간 달성 · 이전 최고보다 20.00초 더 버팀");
  assert.equal(m.newBest, true);
  assert.equal(m.survivalRetrySeed.visible, true);
  assert.equal(m.survivalRescue.visible, true);
  const none = model(mode, state, { lastReplay: null });
  assert.equal(none.survivalRetrySeed.visible, false);
  assert.equal(none.watch.disabled, true);
});

test("CPU 대전: 주고받은 줄과 전적, 전적이 없으면 —", () => {
  const mode = versusMode(LEVELS[0]);
  const state = finished(mode, { over: "win" });
  const cpu = { state: { garbage: { sent: 3 } } };
  const m = model(mode, state, { versus: { cpu }, versusRecord: { win: 2, loss: 1 }, lastReplay: {} });
  assert.deepEqual(names(m), [
    "시간",
    "줄",
    "피스",
    "초당 피스",
    "보낸 줄",
    "막은 쓰레기",
    "받은 쓰레기",
    "CPU가 보낸 줄",
    "전적",
  ]);
  assert.equal(value(m, "CPU가 보낸 줄"), "3");
  assert.equal(value(m, "전적"), "2승 1패");
  assert.equal(value(model(mode, state, { versus: { cpu } }), "전적"), "—");
  assert.equal(m.share.disabled, true);
});

test("퍼즐: 쓴 피스·줄·깬 단계, 깨면 다음 단계가 주 버튼이고 마지막 단계면 다시 하기만", () => {
  const mode = puzzleMode(PUZZLES[0]);
  const state = finished(mode, { over: "clear", lines: 2, pieces: 1 });
  const m = model(mode, state, { puzzlesCleared: 3 });
  assert.deepEqual(names(m), ["시간", "쓴 피스", "줄", "깬 단계"]);
  assert.equal(value(m, "깬 단계"), `3 / ${PUZZLES.length}`);
  assert.equal(m.next.visible, true);
  assert.equal(m.retry.primary, false);
  assert.equal(primaries(m), 1);
  const last = puzzleMode(PUZZLES.at(-1));
  const end = model(last, finished(last, { over: "clear" }));
  assert.equal(end.next.visible, false);
  assert.equal(end.retry.primary, true);
  assert.equal(model(mode, state, { reviewPractice: true }).next.visible, false);
  assert.equal(model(mode, state, { reviewPractice: true }).detail, "마지막 수 연습");
});

test("시간차: 되감기 전에는 다시 기록, 두 번째 플레이 뒤에는 2차 재도전과 처음부터", () => {
  const first = timeShiftMode(null, TIME_SHIFT_STAGES[0]);
  const state = finished(first, { over: "rewind", lines: 0, pieces: 2 });
  state.timeShift.echoLines = 0;
  const m = model(first, state, { shareChallenge: true });
  assert.deepEqual(names(m), ["첫 번째 플레이", "현재 블록이 지운 줄", "과거 블록이 지운 줄", "완료 단계"]);
  assert.equal(value(m, "과거 블록이 지운 줄"), "—");
  assert.equal(m.rewind, true);
  assert.equal(m.next.label, "되감기");
  assert.equal(m.retry.label, "다시 기록");
  assert.equal(m.watch.visible, false);
  assert.equal(m.timeShiftReset, null);
  assert.equal(m.share.ariaLabel, "시간차 도전 공유");

  const last = TIME_SHIFT_STAGES.at(-1);
  const second = timeShiftMode([], last);
  const clear = finished(second, { over: "clear", lines: 1, pieces: 2 });
  clear.timeShift.echoLines = 1;
  const done = model(second, clear, { timeShiftCleared: TIME_SHIFT_STAGES.map(s => s.id) });
  assert.equal(done.title, "시간차 완주!");
  assert.equal(done.retry.label, "2차 재도전");
  assert.equal(done.timeShiftReset.stage, last);
});

test("피네스 연습: 입력 두 줄과 화면 읽기 문구", () => {
  const mode = FINESSE_LESSONS[1];
  const m = model(mode, finished(mode, { over: "clear" }), { finesseInputs: 1 });
  assert.deepEqual(names(m), ["이동·회전", "추천 입력"]);
  assert.equal(value(m, "이동·회전"), `내 입력 1회 · 최소 ${mode.lesson.path.length}회`);
  assert.ok(m.announce.startsWith("성공!. 내 입력 1회"));
});

test("전투 레슨: 받은 쓰레기 한 줄과 공격 문구", () => {
  const mode = BATTLE_LESSONS[0];
  const state = finished(mode, { over: "clear" });
  Object.assign(state.garbage, { received: 0, blocked: 0, sent: 4 });
  const m = model(mode, state);
  assert.deepEqual(m.stats, [["받은 쓰레기", "0"]]);
  assert.equal(m.note, "공격 4줄 · 상쇄 0줄 · 상대에게 4줄");
});

test("덧붙임: 팩 저장 실패, 맞춤 규칙 업적 안내, 달리기를 못 끝낸 문구", () => {
  const mode = puzzleMode(PUZZLES[0]);
  const state = finished(mode, { over: "clear" });
  assert.equal(model(mode, state, { packSaved: false }).note, "퍼즐 팩을 저장하지 못했어요.");
  const sprint = findMode("sprint40");
  const custom = { ...MODERN, id: "custom-1234", name: "Custom" };
  assert.equal(model(sprint, finished(sprint), { rules: custom }).achievements, "맞춤 규칙 판은 플레이 업적만 쌓여요");
  const raced = model(sprint, finished(sprint), { race: { best: { frames: 3000 }, friend: "친구" } });
  assert.match(raced.note, /^끝까지 가지 못했어요 · 친구 기록/);
});
