// 전투 레슨의 결과 줄.
import { formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";

export const battleResult = {
  rows: ({ state }) => [
    [t("받은 쓰레기"), String(state.garbage.received)],
    [t("줄"), String(state.stats.lines)],
    [t("시간"), formatTime(state.frame)],
  ],
  cells: (_run, rows) => rows,
};
