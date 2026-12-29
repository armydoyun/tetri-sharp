// CPU 대전 난이도 고르기 대화상자: 1:1이면 성향, 생존전이면 상대 수를 고르고 난이도 줄을 누른다.
// 줄마다 [번호 | 난이도·속도 | 전적 | >]
import { LEVELS, STYLES, versusStatKey } from "../modes/versus.js";
import { COUNTS, meleeStatKey } from "../modes/melee.js";
import { el, fieldRow } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";
import { menuRow, segmented } from "./components.js";
import { t } from "../i18n/index.js";

/**
 * @param {{ dialog: HTMLDialogElement, getStats: () => Record<string, { win: number, loss: number }>,
 *   getMeleeStats: () => Record<string, { played: number, bestRank: number, bestKo: number }>,
 *   onPick: (level: any, style: string) => void, onPickMelee: (level: any, count: number) => void,
 *   getStyle: () => string, setStyle: (style: string) => void,
 *   getFormat: () => "duel" | "melee", setFormat: (format: string) => void,
 *   getCount: () => number, setCount: (count: number) => void }} options
 */
export const createVersusUI = ({
  dialog,
  getStats,
  getMeleeStats,
  onPick,
  onPickMelee,
  getStyle,
  setStyle,
  getFormat,
  setFormat,
  getCount,
  setCount,
}) => {
  const notice = el("p", { class: "notice-slot", role: "status" });
  const meleeHint = t("마지막까지 남으면 승리");
  const api = {
    open() {
      const melee = getFormat() === "melee";
      const stats = getStats();
      const meleeStats = getMeleeStats();
      const style = STYLES.some(x => x.id === getStyle()) ? getStyle() : "balanced";
      const count = getCount();
      /** 다시 그린 뒤 방금 누른 칸에 포커스를 돌려준다 */
      const redraw = (group, value) => {
        api.open();
        /** @type {HTMLElement | null} */ (dialog.querySelector(`#${group} [data-value="${value}"]`))?.focus();
      };
      const format = segmented({
        id: "versus-format",
        label: t("대전 방식"),
        options: [
          ["duel", "1:1"],
          ["melee", t("생존전")],
        ],
        value: melee ? "melee" : "duel",
        onChange: v => {
          setFormat(v);
          redraw("versus-format", v);
        },
      });
      // 성향(1:1)과 상대 수(생존전)는 같은 자리다: 설명 줄 높이를 함께 잡아 바꿔도 목록이 밀리지 않게.
      // 마지막 선택은 기억한다. 전적은 성향·상대 수마다 따로.
      const hints = [...STYLES.map(x => x.hint), meleeHint];
      const optionRow = melee
        ? fieldRow({
            id: "versus-count",
            label: t("상대 수"),
            hint: meleeHint,
            reserveHints: hints,
            control: segmented({
              wrap: true,
              id: "versus-count",
              label: t("상대 수"),
              options: COUNTS.map(n => [String(n), t("{n}명", { n })]),
              value: String(count),
              onChange: v => {
                setCount(Number(v));
                redraw("versus-count", v);
              },
            }),
          })
        : fieldRow({
            id: "versus-style",
            label: t("성향"),
            hint: (STYLES.find(x => x.id === style) ?? STYLES[0]).hint,
            reserveHints: hints,
            control: segmented({
              wrap: true,
              id: "versus-style",
              label: t("성향"),
              options: STYLES.map(x => [x.id, x.name]),
              value: style,
              onChange: v => {
                setStyle(v);
                redraw("versus-style", v);
              },
            }),
          });
      /** 줄 오른쪽 전적 */
      const record = level => {
        if (!melee) {
          const s = stats[versusStatKey(level.id, style)];
          return s && s.win + s.loss ? t("{win}승 {loss}패", { win: s.win, loss: s.loss }) : "";
        }
        const s = meleeStats[meleeStatKey(count, level.id)];
        return s ? `${t("최고 {n}위", { n: s.bestRank })}\n${t("{n}판 · KO {k}", { n: s.played, k: s.bestKo })}` : "";
      };
      const list = el(
        "div",
        { class: "menu-list" },
        ...LEVELS.map((level, i) =>
          menuRow({
            index: i + 1,
            "data-level": level.id,
            title: level.name,
            // 난이도 차이: 속도·홀드에 더해 바닥에서 밀어 넣기, T-spin을 쓰는지
            desc: [
              t("초당 {pps}피스 · {hold}", {
                pps: level.pps,
                hold: !level.hold ? t("홀드 안 씀") : "holdMinGain" in level ? t("홀드 제한적 사용") : t("홀드 사용"),
              }),
              ...("spins" in level ? [t("T-spin")] : "tucks" in level ? [t("밀어 넣기")] : []),
              ...("lookahead" in level ? [t("다음 피스까지 계산")] : []),
            ].join(" · "),
            meta: record(level),
            onClick: () => {
              dialog.close();
              if (melee) onPickMelee(level, count);
              else onPick(level, style);
            },
          })
        )
      );
      fillDialog(dialog, {
        title: t("CPU 대전"),
        body: el("div", {}, el("section", { class: "field-section" }, format, optionRow, list)),
        notice,
        actions: [],
        closeId: "versus-close",
      });
      if (!dialog.open) {
        dialog.showModal();
        /** @type {HTMLElement | null} */ (dialog.querySelector(".menu-row"))?.focus();
      }
    },
    get isOpen() {
      return dialog.open;
    },
  };
  return api;
};
