// 몰아 지우기 발동·생존전 대상 바꾸기를 지금 쓰는 조작으로 어떻게 하는지: 판 화면의 안내 줄과 읽어 주는 문장.
import { keyLabel } from "../input/keymap.js";
import { padButtonName } from "../input/gamepad.js";
import { el } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { keycap } from "../ui/keycap.js";
import { padCap } from "./key-help.js";
import { t } from "../i18n/index.js";

/** @typedef {"keys" | "pad" | "touch" | "gestures"} Controls */

const ACTIVATIONS = {
  BURST: {
    short: t("발동"),
    noKey: t("발동 키가 없어요"),
    noButton: t("발동 버튼이 없어요"),
    icon: "burst",
    button: t("모래시계 버튼"),
    gesture: t("두 손가락으로 위로 밀기"),
    byKey: key => t("{key} 키로 발동해요.", { key }),
    byPad: button => t("게임패드 {button} 버튼으로 발동해요.", { button }),
    byTouch: t("모래시계 버튼을 눌러 발동해요."),
    byGesture: t("두 손가락으로 위로 밀어 발동해요."),
  },
  TARGET: {
    short: t("대상 바꾸기"),
    noKey: t("대상 바꾸기 키가 없어요"),
    noButton: t("대상 바꾸기 버튼이 없어요"),
    icon: "target",
    button: t("과녁 버튼"),
    gesture: t("두 손가락으로 아래로 밀기"),
    byKey: key => t("{key} 키로 대상을 바꿔요.", { key }),
    byPad: button => t("게임패드 {button} 버튼으로 대상을 바꿔요.", { button }),
    byTouch: t("과녁 버튼을 눌러 대상을 바꿔요."),
    byGesture: t("두 손가락으로 아래로 밀어 대상을 바꿔요."),
  },
};

/**
 * @param {{ getSettings: () => any, getControls: () => Controls }} options
 */
export const createActivationHint = ({ getSettings, getControls }) => {
  const targets = {
    BURST: document.getElementById("burst-hint"),
    TARGET: document.getElementById("melee-target-hint"),
  };

  /** 안내 줄에 넣을 것: [키캡·아이콘…, 글] */
  const parts = (id, controls) => {
    const a = ACTIVATIONS[id];
    const text = value => el("span", { text: value });
    if (controls === "gestures") return [text(a.gesture)];
    if (controls === "touch") return [icon(a.icon), text(a.button)];
    const pad = controls === "pad";
    const bound = getSettings()[pad ? "padmap" : "keymap"][id] ?? [];
    if (!bound.length) return [text(pad ? a.noButton : a.noKey)];
    return [...bound.map(pad ? padCap : keycap), text(a.short)];
  };

  /**
   * 안내 줄. 키보드와 게임패드는 판 중에도 번갈아 쓰므로 두 안내를 겹쳐 두고 지금 것만 보인다 → 바뀌어도 크기·위치 그대로
   */
  const lines = (id, controls) =>
    (controls === "keys" || controls === "pad" ? /** @type {const} */ (["keys", "pad"]) : [controls]).map(of =>
      el(
        "span",
        of === controls
          ? { class: "activation-hint-line" }
          : { class: "activation-hint-line is-invisible", "aria-hidden": "true" },
        ...parts(id, of)
      )
    );

  return {
    render() {
      const controls = getControls();
      for (const id of /** @type {const} */ (["BURST", "TARGET"])) targets[id].replaceChildren(...lines(id, controls));
    },
    /** 읽어 주는 문장 @param {"BURST" | "TARGET"} id */
    sentence(id) {
      const controls = getControls();
      const a = ACTIVATIONS[id];
      if (controls === "gestures") return a.byGesture;
      if (controls === "touch") return a.byTouch;
      const pad = controls === "pad";
      const bound = getSettings()[pad ? "padmap" : "keymap"][id] ?? [];
      if (!bound.length) return `${pad ? a.noButton : a.noKey}.`;
      const names = bound.map(pad ? padButtonName : keyLabel).join(" / ");
      return pad ? a.byPad(names) : a.byKey(names);
    },
  };
};
