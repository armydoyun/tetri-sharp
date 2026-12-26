// 기본 모드(달리기·기록 모드, 연습·원정 포함)의 결과 줄.
import { RANK_STEPS, rankOf } from "../../modes/ranks.js";
import { splitDelta } from "../../modes/splits.js";
import { formatScore, formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";
import { formatSplitComparison, piecesPerSecond } from "./common.js";

export const standardResult = {
  rows({ mode, rules, state, tooShort, best, outcome, splits, resultPbSplits }) {
    const rows = [
      [t("시간"), formatTime(state.frame)],
      [t("점수"), formatScore(state.score)],
      [t("레벨"), String(state.level)],
      [t("줄"), String(state.stats.lines)],
      [t("피스"), String(state.stats.pieces)],
      [t("초당 피스"), piecesPerSecond(state, tooShort)],
      [t("최고 기록"), best ? mode.formatRecord(best) : "—"],
    ];
    // 순위 줄은 늘 둔다(없으면 —) → 결과 화면 높이가 판마다 같다.
    rows.push([t("순위"), outcome && outcome.rank < 10 ? t("{n}위", { n: outcome.rank + 1 }) : "—"]);
    // 랭크가 있는 모드: 기록으로 남는 판이면 이 판의 랭크(다음 랭크 기준은 기록 화면에서)
    if (RANK_STEPS[mode.id]) {
      const run = { frames: state.frame, score: state.score, lines: state.stats.lines, level: state.level };
      rows.push([t("랭크"), (mode.isRecordable(state) && rankOf(mode, run, rules)) || "—"]);
    }
    if (mode.splits) {
      const delta = splitDelta(splits, resultPbSplits);
      if (delta !== null) rows.push([t("최고 기록 대비"), formatSplitComparison(delta)]);
      if (state.over === "clear") rows.splice(0, 1);
    }
    return rows;
  },
};
