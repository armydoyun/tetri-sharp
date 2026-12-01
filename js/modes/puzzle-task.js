import { isDailyPuzzleDate } from "./daily-calendar.js";
import { generateDay } from "./daily-puzzle-generation.js";
import { runSolverTask } from "./puzzle-solver.js";
import { findTimeShiftStage, timeShiftSolvable } from "./time-shift.js";

/**
 * @typedef {import("./puzzle-solver.js").SolverTask | { type: "daily", key: string }
 *   | { type: "timeShift", id: string, version: number, past: any[], limit: number }} PuzzleTask
 */

/** @param {PuzzleTask} task */
export const runPuzzleTask = task => {
  // 시간차: 기록한 과거 수로 두 번째 플레이를 풀 수 있는가(true · false · 모름 null)
  if (task.type === "timeShift") {
    const stage = findTimeShiftStage(task.id, task.version);
    return stage ? timeShiftSolvable(stage, task.past, task.limit) : null;
  }
  if (task.type !== "daily") return runSolverTask(task);
  if (!isDailyPuzzleDate(task.key)) return null;
  try {
    const { key, seed, family, code, pieces, cells, goal, level, planning, execution } = generateDay(task.key);
    return { key, seed, family, code, pieces, cells, goal, level, planning, execution };
  } catch {
    return null;
  }
};
