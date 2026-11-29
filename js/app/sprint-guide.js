import { t } from "../i18n/index.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { keycap } from "../ui/keycap.js";
import { padCap } from "./key-help.js";

/** @param {HTMLElement} root */
export const createSprintGuide = root => {
  const actions = new Set();
  let displaying = false;

  const showNext = () => {
    let shown = false;
    for (const step of root.children) {
      const visible = !shown && displaying && !actions.has(step.getAttribute("data-event"));
      step.classList.toggle("is-invisible", !visible);
      shown ||= visible;
    }
  };

  return {
    reset: () => actions.clear(),
    /** @param {{type: string}[]} events @param {boolean} restoring */
    observe(events, restoring) {
      const before = actions.size;
      for (const { type } of events) {
        if (type === "move" || type === "rotate" || type === "hardDrop" || type === "lock") actions.add(type);
      }
      if (!restoring && actions.size !== before) showNext();
    },
    /** @param {{ enabled: boolean, active: boolean, touch: boolean, gestures: boolean, pad: boolean, hardDrop: boolean, settings: any }} options */
    render({ enabled, active, touch, gestures, pad, hardDrop, settings }) {
      displaying = active;
      if (!enabled) return;

      const keys = (/** @type {string[]} */ ids) => {
        const map = pad ? settings.padmap : settings.keymap;
        return ids.flatMap(id => (map[id]?.length ? [pad ? padCap(map[id][0]) : keycap(map[id][0])] : []));
      };
      const step = (event, label, ...controls) =>
        el("span", { class: "sprint-guide-step", "data-event": event }, el("strong", { text: label }), ...controls);
      root.replaceChildren(
        step(
          "move",
          t("이동하기"),
          ...(gestures
            ? [t("좌우로 밀기")]
            : touch
              ? [icon("arrow-left", { label: t("왼쪽 이동") }), icon("arrow-right", { label: t("오른쪽 이동") })]
              : keys(["LEFT", "RIGHT"]))
        ),
        step(
          "rotate",
          t("회전하기"),
          ...(gestures
            ? [t("두드리기")]
            : touch
              ? [icon("rotate-cw", { label: t("시계 방향 회전") })]
              : keys(["CW", "CCW"]))
        ),
        step(
          hardDrop ? "hardDrop" : "lock",
          t("내려놓기"),
          ...(gestures
            ? [hardDrop ? t("아래로 빠르게 튕기기") : t("아래로 밀고 있기")]
            : touch
              ? [icon(hardDrop ? "drop" : "arrow-down", { label: hardDrop ? t("하드 드롭") : t("소프트 드롭") })]
              : keys([hardDrop ? "HARD" : "SOFT"]))
        )
      );
      showNext();
    },
  };
};
