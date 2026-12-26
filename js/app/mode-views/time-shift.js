// 시간차의 결과 줄과 버튼 이름. 점수·레벨·초당 피스·순위는 뜻이 없다 → 진행 수, 현재·과거 블록이 지운 줄, 완료 단계
import { TIME_SHIFT_STAGES } from "../../modes/time-shift.js";
import { t } from "../../i18n/index.js";

export const timeShiftResult = {
  /** 세 칸: 진행 수 · 줄(현재+과거) · 완료 단계. 현재·과거 내역은 자세히 */
  cells: ({ state }, rows) => [rows[0], [t("줄"), String(state.stats.lines)], rows[3]],
  rows({ mode, state, timeShiftCleared }) {
    const shift = state.timeShift;
    return [
      [mode.past ? t("두 번째 플레이") : t("첫 번째 플레이"), `${state.stats.pieces} / ${shift.turns}`],
      [t("현재 블록이 지운 줄"), String(state.stats.lines - shift.echoLines)],
      [t("과거 블록이 지운 줄"), mode.past ? String(shift.echoLines) : "—"],
      [t("완료 단계"), `${timeShiftCleared.length} / ${TIME_SHIFT_STAGES.length}`],
    ];
  },
  /** R은 언제나 "이번 플레이를 다시": 첫 번째 플레이 뒤에는 다시 기록, 두 번째 플레이 뒤에는 같은 기록으로 2차 재도전 */
  retryLabel: mode =>
    mode.timeShiftSource !== "demo" ? (mode.past ? t("2차 재도전") : t("다시 기록")) : t("다시 하기"),
  nextLabel: (mode, rewind) => (mode.timeShiftSource === "demo" ? t("첫 합주") : rewind ? t("되감기") : t("다음 단계")),
};
