// 전투 레슨의 결과 줄.
import { t } from "../../i18n/index.js";

export const battleResult = {
  rows: ({ state }) => [[t("받은 쓰레기"), String(state.garbage.received)]],
};
