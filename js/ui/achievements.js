// 업적 대화상자: 묶음(플레이 · 모드 · CPU 대전 · 퍼즐 · 누적)을 탭으로 나누고, 이룬 것은 날짜와 체크, 아직은 흐리게.
import { ACHIEVEMENTS, ACHIEVEMENT_GROUPS } from "../storage/achievements.js";
import { setSegmented, tabBar } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";
import { icon } from "./icons.js";
import { t } from "../i18n/index.js";

const formatDate = iso => iso.slice(0, 10).replace(/-/g, ".");

/**
 * @param {{ dialog: HTMLDialogElement, achievements: ReturnType<typeof import("../storage/achievements.js").createAchievements> }} options
 */
export const createAchievementsUI = ({ dialog, achievements }) => {
  const notice = el("p", { class: "notice-slot", role: "status" });
  /** 고른 묶음(이 실행 동안만 기억) */
  let tab = ACHIEVEMENT_GROUPS[0][0];
  return {
    open() {
      const done = achievements.unlocked();
      const totals = achievements.totals();
      const number = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      const count = ACHIEVEMENTS.filter(a => done[a.id]).length;
      const body = el(
        "div",
        { class: "achievement-groups" },
        ...ACHIEVEMENT_GROUPS.map(([group, title]) => {
          const items = ACHIEVEMENTS.filter(a => a.group === group);
          return el(
            "section",
            { class: `achievement-group${group === tab ? " is-active" : ""}`, "data-group": group },
            el(
              "h3",
              { class: "achievement-group-title" },
              el("span", { text: title }),
              el("small", { class: "num", text: `${items.filter(a => done[a.id]).length} / ${items.length}` })
            ),
            el(
              "ul",
              { class: "achievement-list" },
              ...items.map(a =>
                el(
                  "li",
                  { class: `achievement${done[a.id] ? " is-done" : ""}`, "data-achievement": a.id },
                  el(
                    "span",
                    { class: "achievement-mark", "aria-hidden": "true" },
                    ...(done[a.id] ? [icon("check")] : [])
                  ),
                  el(
                    "span",
                    { class: "achievement-text" },
                    // 숨은 업적은 열리기 전까지 이름을 가린다
                    el("strong", { text: a.secret && !done[a.id] ? "???" : a.name }),
                    el("small", { text: a.secret && !done[a.id] ? t("어딘가를 여러 번…") : a.description })
                  ),
                  el("span", {
                    class: "achievement-date num",
                    // 누적 업적은 아직이면 진행도(312 / 1,000)
                    text: done[a.id]
                      ? formatDate(done[a.id])
                      : a.total
                        ? `${number(Math.min(totals[a.total] ?? 0, a.goal ?? 0))} / ${number(a.goal ?? 0)}`
                        : "",
                    "aria-label": done[a.id] ? t("{date}에 달성", { date: formatDate(done[a.id]) }) : t("아직"),
                  })
                )
              )
            )
          );
        })
      );
      notice.textContent = t("{done} / {total} 달성 · 플레이 업적은 모든 규칙, 나머지는 기본 규칙 판에서 쌓여요", {
        done: count,
        total: ACHIEVEMENTS.length,
      });
      // 안 고른 묶음은 지우지 않고 CSS(.is-active)로만 감춘다
      const tabs = tabBar({
        tabs: ACHIEVEMENT_GROUPS,
        active: tab,
        onSelect: next => {
          tab = next;
          setSegmented(tabs, tab);
          for (const section of body.querySelectorAll(".achievement-group"))
            section.classList.toggle("is-active", section.getAttribute("data-group") === tab);
          body.scrollTop = 0;
        },
      });
      fillDialog(dialog, { title: t("업적"), body, notice, actions: [], closeId: "achievements-close", tabs });
      dialog.showModal();
      /** @type {HTMLElement | null} */ (dialog.querySelector("#achievements-close"))?.focus();
    },
    get isOpen() {
      return dialog.open;
    },
  };
};
