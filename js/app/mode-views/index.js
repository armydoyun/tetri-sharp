// 모드 종류에 따라 갈리는 결과 화면 조각(결과 줄, 먼저 보일 세 칸, 버튼 이름)을 고른다. DOM·저장소는 만지지 않는다.
import { t } from "../../i18n/index.js";
import { standardResult } from "./standard.js";
import { versusResult } from "./versus.js";
import { meleeResult } from "./melee.js";
import { puzzleResult } from "./puzzle.js";
import { timeShiftResult } from "./time-shift.js";
import { lessonResult } from "./lesson.js";
import { battleResult } from "./battle.js";

/**
 * @typedef {{
 *   rows: (run: any) => string[][],
 *   cells?: (run: any, rows: string[][]) => string[][],
 *   retryLabel?: (mode: any) => string,
 *   nextLabel?: (mode: any, rewind: boolean) => string,
 *   announce?: (title: string, rows: string[][]) => string,
 * }} ResultView  cells(세 칸)가 없으면 rows를 모두 먼저 보인다(피네스 연습). announce가 없으면 화면 읽기에는 제목·수치·설명을 읽는다
 */

const defaults = {
  cells: null,
  retryLabel: _mode => t("다시 하기"),
  nextLabel: (_mode, _rewind) => t("다음 단계"),
  announce: null,
};

/** @param {boolean} hasOpponent 대전 상대(CPU 판)가 있는가 @returns {ResultView} */
const kindOf = (mode, hasOpponent) => {
  if (mode.versus && hasOpponent) return versusResult;
  if (mode.melee && hasOpponent) return meleeResult;
  if (mode.lesson) return lessonResult;
  if (mode.timeShift) return timeShiftResult;
  if (mode.puzzle) return puzzleResult;
  if (mode.battleLesson) return battleResult;
  return standardResult;
};

export const resultViewOf = (mode, hasOpponent) => ({ ...defaults, ...kindOf(mode, hasOpponent) });
