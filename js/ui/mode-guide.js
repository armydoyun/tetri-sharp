// 모드 안내 창: 묶음별 목록에서 모드를 누르면 그 자리에서 펼쳐진다. 첫 화면의 "모드 안내"와 일시정지의
// "이 모드 설명"(그 모드가 펼쳐진 채)에서 연다. 글은 ./mode-guide-text.js, 도움말에는 모드 설명을 두지 않는다.
import { disclosure } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";
import { GUIDE_GROUPS, guideEntries, guideIdOf } from "./mode-guide-text.js";
import { t } from "../i18n/index.js";

/**
 * @param {{ dialog: HTMLDialogElement, howTo: (id: "BURST" | "TARGET") => string }} options
 *   howTo: 지금 쓰는 조작으로 하는 방법 한 문장
 */
export const createModeGuideUI = ({ dialog, howTo }) => {
  const notice = el("p", { class: "notice-slot", role: "status" });

  const field = (title, value) => [el("dt", { text: title }), el("dd", {}, value)];
  const rules = items =>
    el("ul", {}, ...items.map(item => el("li", { text: typeof item === "string" ? item : howTo(item.how) })));

  /** @param {import("./mode-guide-text.js").GuideEntry} entry */
  const item = (entry, open) =>
    disclosure({
      title: entry.title,
      open,
      "data-guide": entry.id,
      content: el(
        "dl",
        { class: "guide-fields" },
        ...field(t("목표"), entry.goal),
        ...field(t("끝나는 조건"), entry.end),
        ...(entry.record ? field(t("기록 기준"), entry.record) : []),
        ...(entry.rules ? field(t("특별한 규칙·조작"), rules(entry.rules)) : [])
      ),
    });

  const render = openId => {
    const entries = guideEntries();
    const body = el(
      "div",
      {},
      ...GUIDE_GROUPS.map(([group, title]) =>
        el(
          "section",
          { class: "help-section" },
          el("h3", { text: title }),
          ...entries.filter(entry => entry.group === group).map(entry => item(entry, entry.id === openId))
        )
      )
    );
    // 펼친 내용이 아래로 넘치면 그만큼만 올린다. 누른 줄은 화면 밖으로 밀지 않는다
    for (const details of body.querySelectorAll("details"))
      details.addEventListener("toggle", () => {
        if (!details.open) return;
        const view = body.getBoundingClientRect();
        const box = details.getBoundingClientRect();
        const over = box.bottom - view.bottom;
        if (over > 0) body.scrollTop += Math.max(0, Math.min(over, box.top - view.top));
      });
    notice.textContent = t("기록은 모드와 고른 규칙마다 따로 남아요.");
    fillDialog(dialog, { title: t("모드 안내"), body, notice, actions: [], closeId: "mode-guide-close" });
    return body;
  };

  return {
    /** @param {any} [mode] 주면 그 모드 항목을 펼치고 거기로 간다 */
    open(mode) {
      const id = mode ? guideIdOf(mode) : null;
      const body = render(id);
      dialog.showModal();
      const current = /** @type {HTMLElement | null} */ (id ? body.querySelector(`[data-guide="${id}"]`) : null);
      body.scrollTop = 0;
      // 묶음의 첫 항목이면 묶음 이름부터 보인다
      const top = current?.previousElementSibling?.matches("h3") ? current.parentElement : current;
      if (top) body.scrollTop = top.getBoundingClientRect().top - body.getBoundingClientRect().top;
      /** @type {HTMLElement | null} */ ((current ?? body).querySelector("summary"))?.focus({ preventScroll: true });
    },
    get isOpen() {
      return dialog.open;
    },
  };
};
