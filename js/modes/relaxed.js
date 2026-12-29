// 느긋한 무한: 속도는 규칙의 값 그대로이고, 막히면 판만 비우고 계속한다. 끝나지 않으므로 기록표·리플레이·랭크가 없고,
// 입력 기록 대신 판 상태를 저장해 이어 간다(storage/relaxed-board.js).
import { MODERN } from "../rules/presets.js";
import { t } from "../i18n/index.js";
import { elapsed } from "./mode-common.js";

/** @type {import("./index.js").Mode} */
export const RELAXED = Object.freeze({
  id: "relaxed",
  persistentBoard: true,
  noReplay: true,
  hud: Object.freeze(["time", "lines", "pieces", "pps"]),
  name: t("느긋한 무한"),
  description: t("속도 고정 · 막히면 판만 비우고 계속"),
  objective: t("판은 저장돼요. 나갔다 와도 이어서 해요."),
  rules: MODERN,
  setup: state => {
    state.persist = { resets: 0 };
  },
  onBlocked: (state, events) => {
    state.board.cells.fill(0);
    state.combo = -1;
    state.b2b = 0;
    state.persist.resets += 1;
    events.push({ type: "boardReset" });
    return true;
  },
  check: () => null,
  hudLines: state => ({ label: t("줄"), value: String(state.stats.lines) }),
  hudTime: elapsed,
  summary: state => ({ title: t("게임 오버"), metric: t("{n}줄", { n: state.stats.lines }) }),
  record: Object.freeze({ metric: "lines", order: "desc" }),
  formatRecord: e => t("{n}줄", { n: e.lines }),
  isRecordable: () => false,
});
