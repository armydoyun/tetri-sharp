// 기본 모드(달리기·기록 모드, 연습·원정 포함)의 결과 줄.
import { RANK_STEPS, rankOf } from "../../modes/ranks.js";
import { splitDelta } from "../../modes/splits.js";
import { dailyBase } from "../../modes/daily.js";
import { formatScore, formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";
import { formatSplitComparison, piecesPerSecond } from "./common.js";

/** 먼저 보이는 세 칸을 고르는 묶음. 없는 모드(연습·원정·레슨)는 줄·피스·시간 */
const FAMILY = {
  sprint20: "time",
  sprint40: "time",
  sprint100: "time",
  dig18: "time",
  dig100: "time",
  dig: "time",
  ultra: "ultra",
  marathon: "level",
  endless: "level",
  master: "level",
  survival: "level",
};
/** 큰 수치가 기록 기준을 그대로 보이는 칸(무한은 줄, 마스터는 레벨, 생존은 시간) */
const HEADLINE = { lines: "lines", level: "level", frames: "time" };

/** 최고 기록과의 차이(초): 구간 기록이 있으면 마지막 구간까지, 없으면(Dig 등) 이전 최고 시간과. 비교할 것이 없으면 null */
const bestDelta = ({ state, splits, resultPbSplits, outcome }) =>
  splitDelta(splits, resultPbSplits) ??
  (outcome?.previousBest ? (state.frame - outcome.previousBest.frames) / 60 : null);

export const standardResult = {
  /** 세 칸: 늘 셋이고 값이 없으면 — */
  cells(run) {
    const { mode, state, tooShort, best } = run;
    const family = FAMILY[mode.daily ? dailyBase(mode.daily).id : mode.id];
    let keys = ["lines", "pieces", "time"];
    if (family === "time") keys = [state.over === "clear" ? "delta" : "time", "pieces", "pps"];
    else if (family === "ultra") keys = ["lines", "pps", "best"];
    else if (family === "level") {
      const headline = HEADLINE[mode.record.metric];
      keys = ["lines", "level", "time"].map(key => (key === headline ? "pieces" : key));
    }
    const cell = {
      time: () => [t("시간"), formatTime(state.frame)],
      lines: () => [t("줄"), String(state.stats.lines)],
      pieces: () => [t("피스"), String(state.stats.pieces)],
      pps: () => [t("초당 피스"), piecesPerSecond(state, tooShort)],
      level: () => [t("레벨"), String(state.level)],
      best: () => [t("최고 기록"), best ? mode.formatRecord(best) : "—"],
      delta: () => [t("최고 기록 대비"), formatSplitComparison(bestDelta(run))],
    };
    return keys.map(key => cell[key]());
  },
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
