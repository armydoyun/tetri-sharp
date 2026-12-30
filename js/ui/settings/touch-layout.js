// 설정 "조작" 탭의 터치 버튼 배치: 크기 · 좌우 바꾸기 · 배치 미리보기.
// 미리보기는 누를 수 없는 그림이다. 크기와 좌우는 body의 data-touch-size·touch-swap을 판의 버튼과 함께 보고
// (css/settings.css), 세로·가로 배치도 판과 같은 화면 조건을 따른다.
import { TOUCH_SIZE_OPTIONS } from "../../storage/settings.js";
import { el, fieldRow } from "../dom.js";
import { segmented, toggle } from "../components.js";
import { icon } from "../icons.js";
import { t } from "../../i18n/index.js";

const SIZE_LABELS = { small: t("작게"), normal: t("보통"), large: t("크게") };

/** 판의 버튼 묶음과 같은 구성: [동작 id, 아이콘] */
const LEFT_GROUP = [
  ["HOLD", "hold"],
  ["PAUSE", "pause"],
  ["LEFT", "arrow-left"],
  ["SOFT", "arrow-down"],
  ["RIGHT", "arrow-right"],
];
const RIGHT_GROUP = [
  ["CCW", "rotate-ccw"],
  ["R180", "rotate-180"],
  ["CW", "rotate-cw"],
  ["HARD", "drop"],
  ["RESTART", "restart"],
];

const previewGroup = (side, keys) =>
  el(
    "span",
    { class: `touch-preview-group touch-preview-${side}` },
    ...keys.map(([id, name]) => el("span", { class: "touch-preview-key", "data-pad": id }, icon(name)))
  );

const preview = swapped =>
  el(
    "div",
    {
      class: "touch-preview",
      id: "set-touch-preview",
      role: "img",
      "aria-label": swapped ? t("터치 버튼 배치: 좌우를 바꾼 배치") : t("터치 버튼 배치: 기본 배치"),
    },
    el("span", { class: "touch-preview-board" }),
    previewGroup("left", LEFT_GROUP),
    previewGroup("right", RIGHT_GROUP)
  );

/**
 * 버튼 방식이 아니거나 버튼이 안 보이는 기기에서는 줄을 끄고(자리는 그대로) 이유를 설명 줄에 적는다.
 * @param {{
 *   getSettings: () => any,
 *   update: (patch: any) => void,
 *   render: () => void,
 *   touchButtonsShown: () => boolean,
 * }} context
 * @returns {HTMLElement[]}
 */
export const touchLayoutRows = ({ getSettings, update, render, touchButtonsShown }) => {
  const { touchMode, touchSize, touchSwap } = getSettings();
  const reason =
    touchMode === "gestures"
      ? t("터치 조작 방식 ‘버튼’에서 조절해요")
      : touchButtonsShown()
        ? null
        : t("터치 버튼이 보일 때 조절해요");
  const disabled = reason !== null;
  // 상태가 바뀌어도 줄 높이가 같게, 나올 수 있는 설명의 자리를 모두 잡아 둔다
  const reasons = [t("터치 조작 방식 ‘버튼’에서 조절해요"), t("터치 버튼이 보일 때 조절해요")];
  const row = ({ id, label, hint, control }) =>
    fieldRow({ id, label, hint: reason ?? hint, reserveHints: [hint, ...reasons], control, disabled });
  return [
    row({
      id: "set-touch-size",
      label: t("터치 버튼 크기"),
      hint: t("버튼이 클수록 판은 조금 작아질 수 있어요"),
      control: segmented({
        wrap: true,
        id: "set-touch-size",
        label: t("터치 버튼 크기"),
        options: TOUCH_SIZE_OPTIONS.map(v => /** @type {[string, string]} */ ([v, SIZE_LABELS[v]])),
        value: touchSize,
        disabled,
        onChange: v => {
          update({ touchSize: v });
          render();
        },
      }),
    }),
    row({
      id: "set-touch-swap",
      label: t("좌우 바꾸기"),
      hint: t("이동 버튼과 회전·드롭 버튼의 자리를 서로 바꿔요"),
      control: toggle({
        id: "set-touch-swap",
        checked: touchSwap,
        disabled,
        onChange: on => {
          update({ touchSwap: on });
          render();
        },
      }),
    }),
    fieldRow({
      id: "set-touch-preview",
      label: t("버튼 배치 미리보기"),
      className: "is-wide",
      disabled,
      control: preview(touchSwap),
    }),
  ];
};
