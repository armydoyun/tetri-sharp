import { isDailyPuzzleDate } from "./daily-calendar.js";
import { generateDaySteps } from "./daily-puzzle-generation.js";
import { runSolverTask } from "./puzzle-solver.js";
import { findTimeShiftStage, timeShiftSolvable } from "./time-shift.js";

/**
 * @typedef {import("./puzzle-solver.js").SolverTask | { type: "daily", key: string }
 *   | { type: "timeShift", id: string, version: number, past: any[], limit: number }} PuzzleTask
 */

/** 오늘의 퍼즐 한 건을 조금씩 만든다(끝까지 돌린 값이 결과, 만들 수 없으면 null). @param {string} dateKey */
export function* dailyPuzzleSteps(dateKey) {
  if (!isDailyPuzzleDate(dateKey)) return null;
  try {
    const day = yield* generateDaySteps(dateKey);
    const { key, seed, family, code, pieces, cells, goal, level, planning, execution } = day;
    return { key, seed, family, code, pieces, cells, goal, level, planning, execution };
  } catch {
    return null;
  }
}

/** @param {PuzzleTask} task */
export const runPuzzleTask = task => {
  // 시간차: 기록한 과거 수로 두 번째 플레이를 풀 수 있는가(true · false · 모름 null)
  if (task.type === "timeShift") {
    const stage = findTimeShiftStage(task.id, task.version);
    return stage ? timeShiftSolvable(stage, task.past, task.limit) : null;
  }
  if (task.type !== "daily") return runSolverTask(task);
  const steps = dailyPuzzleSteps(task.key);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
};
