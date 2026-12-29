// 생존전의 결과 줄: 순위·KO·시간, 주고받은 쓰레기, 이 상대 수·난이도의 전적.
import { formatTime } from "../../modes/format.js";
import { t } from "../../i18n/index.js";
import { piecesPerSecond } from "./common.js";

export const meleeResult = {
  /** 세 칸: KO · 보낸 줄 · 최고 순위 */
  cells: (_run, rows) => [rows[1], rows[6], rows[10]],
  rows({ state, tooShort, meleeRecord: s }) {
    const g = state.garbage;
    const m = state.melee;
    return [
      [t("순위"), `${m.rank ?? m.alive}/${m.total}`],
      ["KO", String(m.kos)],
      [t("시간"), formatTime(state.frame)],
      [t("줄"), String(state.stats.lines)],
      [t("피스"), String(state.stats.pieces)],
      [t("초당 피스"), piecesPerSecond(state, tooShort)],
      [t("보낸 줄"), String(g.sent)],
      [t("막은 쓰레기"), String(g.blocked)],
      [t("받은 쓰레기"), String(g.received)],
      [t("판 수"), s ? String(s.played) : "—"],
      [t("최고 순위"), s ? t("{n}위", { n: s.bestRank }) : "—"],
      [t("최다 KO"), s ? String(s.bestKo) : "—"],
    ];
  },
};
