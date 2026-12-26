// CPU 대전의 결과 줄: 내 판과 주고받은 쓰레기, 이 난이도의 전적.
import { formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";
import { piecesPerSecond } from "./common.js";

export const versusResult = {
  /** 세 칸: 보낸 줄 · 막은 쓰레기 · 전적 */
  cells: (_run, rows) => [rows[4], rows[5], rows[8]],
  rows({ state, tooShort, cpuSent, versusRecord: s }) {
    const g = state.garbage;
    return [
      [t("시간"), formatTime(state.frame)],
      [t("줄"), String(state.stats.lines)],
      [t("피스"), String(state.stats.pieces)],
      [t("초당 피스"), piecesPerSecond(state, tooShort)],
      [t("보낸 줄"), String(g.sent)],
      [t("막은 쓰레기"), String(g.blocked)],
      [t("받은 쓰레기"), String(g.received)],
      [t("CPU가 보낸 줄"), String(cpuSent)],
      [t("전적"), s ? t("{win}승 {loss}패", { win: s.win, loss: s.loss }) : "—"],
    ];
  },
};
