// 퍼즐(기본 단계·오늘의 퍼즐·받은 퍼즐·팩·시험 플레이)의 결과 줄.
// 점수·레벨·최고 기록·순위는 뜻이 없다 → 쓴 피스, 지운 줄, 깬 단계(4차 평가 F37)
import { PUZZLES } from "../../modes/puzzles.js";
import { formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";

export const puzzleResult = {
  /** 세 칸: 쓴 피스 · 줄 · 깬 단계(오늘의 퍼즐은 날짜) */
  cells: (_run, rows) => rows.slice(1),
  rows({ mode, state, puzzlesCleared }) {
    return [
      [t("시간"), formatTime(state.frame)],
      [t("쓴 피스"), `${state.stats.pieces} / ${mode.puzzle.pieces.length}`],
      [t("줄"), String(state.stats.lines)],
      mode.dailyPuzzle
        ? [t("날짜"), mode.dailyPuzzle.key]
        : [t("깬 단계"), mode.puzzle.number ? `${puzzlesCleared} / ${PUZZLES.length}` : "—"],
    ];
  },
};
