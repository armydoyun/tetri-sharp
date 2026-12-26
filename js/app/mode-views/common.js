// 결과 줄에서 모드 종류가 함께 쓰는 형식. 순수 함수.
import { formatDelta } from "../../modes/splits.js";
import { t } from "../../i18n/index.js";

/** 구간 차이(초). 비교할 수 없으면 "—" (정보 칸도 같이 쓴다) @param {number | null} delta */
export const formatSplitComparison = delta =>
  delta === null ? formatDelta(delta) : t("{delta}초", { delta: formatDelta(delta) });

/** 초당 피스. 너무 일찍 끝난 판은 — */
export const piecesPerSecond = (state, tooShort) => {
  const seconds = state.frame / 60;
  return tooShort ? "—" : seconds ? (state.stats.pieces / seconds).toFixed(2) : "0.00";
};
