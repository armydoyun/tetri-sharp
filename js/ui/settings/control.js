// 설정 "조작" 탭: 조작감 프리셋·DAS·ARR·SDF·DCD 슬라이더, 조작 안전 옵션, 터치 버튼·방식·배치, 게임 중 다시 시작 키.
import { HANDLING_LIMITS, HANDLING_PRESETS, SDF_INFINITE, handlingPresetOf } from "../../storage/settings.js";
import { el, fieldRow } from "../dom.js";
import { rangeRow, segmented, slider, toggle } from "../components.js";
import { t } from "../../i18n/index.js";
import { touchLayoutRows } from "./touch-layout.js";

const HANDLING_ROWS = [
  {
    key: "das",
    label: t("DAS (자동 이동 시작)"),
    hint: t("방향키를 누른 채로 있을 때 자동 이동이 시작되기까지의 시간"),
  },
  { key: "arr", label: t("ARR (자동 이동 간격)"), hint: t("자동 이동 중 한 칸씩 움직이는 간격. 0이면 바로 벽까지") },
  {
    key: "sdf",
    label: t("SDF (소프트 드롭 속도)"),
    hint: t("아래 키를 누를 때 떨어지는 속도 배율. 맨 끝은 즉시 바닥까지"),
  },
  {
    key: "dcd",
    label: t("DCD (자동 이동 끊김)"),
    hint: t("자동 이동 중 새 피스가 나오거나 돌리면 다시 기다리는 시간. 0이면 끄기"),
  },
];

/** 조작 안전 옵션(켬·끔) */
const SAFETY_ROWS = [
  {
    key: "safeLock",
    label: t("실수 하드 드롭 막기"),
    hint: t("피스가 저절로 고정되면 다음 피스는 아주 잠깐 하드 드롭을 받지 않아요"),
  },
  {
    key: "dasCancel",
    label: t("방향 바꿀 때 DAS 끊기"),
    hint: t("끄면 반대쪽으로 갔다가 누르고 있던 쪽에 돌아올 때 충전이 남아 있어요"),
  },
  {
    key: "softFirst",
    label: t("소프트 드롭 우선"),
    hint: t("소프트 드롭을 누르는 동안에는 좌우 이동보다 낙하를 먼저 해요"),
  },
];

/** @type {ReadonlyArray<[string, string]>} */
const PRESET_OPTIONS = [
  ["relaxed", t("느긋하게")],
  ["standard", t("보통")],
  ["fast", t("빠르게")],
  ["instant", t("초고속")], // "아주 빠르게"는 칸에서 두 줄로 꺾였다(5차 검수 U59)
];
const PRESET_HINTS = {
  relaxed: "처음 해 보는 분께: 천천히 움직이고 실수가 적어요",
  standard: "대부분에게 맞는 기본값이에요",
  fast: "익숙해지면: 누르고 있으면 바로 벽까지 가요",
  instant: "숙련자용: 가장 빨리 반응하고 소프트 드롭은 즉시 바닥까지",
};
const TOUCH_MODE_HINTS = {
  buttons: "보드 아래 버튼으로 조작해요",
  gestures:
    "좌우로 밀어 이동, 한 손가락 탭으로 90도·두 손가락 탭으로 180도 회전, 아래로 튕겨 하드 드롭, 위로 밀어 홀드",
};

/** @type {ReadonlyArray<[string, string]>} */
const FINESSE_OPTIONS = [
  ["off", t("끄기")],
  ["show", t("표시")],
  ["sound", t("소리")],
  ["restart", t("재시작")],
];
const FINESSE_HINTS = {
  off: "판 중에는 알리지 않아요. 피네스 자유 연습은 늘 표시해요",
  show: "필요한 것보다 키를 더 눌러 하드 드롭하면 바로 알려요",
  sound: "표시와 함께 효과음을 내요. 효과음 크기가 0이면 소리는 나지 않아요",
  restart: "실수하면 새 판을 시작해요. 그만둔 판은 기록에 남지 않아요. 자유 연습·느긋한 무한은 알리기만 해요",
};

const formatValue = (key, v) => (key === "sdf" ? (v >= SDF_INFINITE ? t("즉시") : t("{n}배", { n: v })) : `${v} ms`);

/** @type {ReadonlyArray<[string, string]>} */
const TOUCH_OPTIONS = [
  ["auto", t("자동")],
  ["on", t("켜기")],
  ["off", t("끄기")],
];
const TOUCH_HINTS = {
  auto: t("터치 화면이면 보드 아래에 조작 버튼을 보여요"),
  on: t("늘 보드 아래에 조작 버튼을 보여요"),
  off: t("조작 버튼을 숨겨요"),
};

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   getSettings: () => any,
 *   update: (patch: any) => void,
 *   render: () => void,
 *   setAccess: (key: string, value: any) => void,
 *   touchButtonsShown: () => boolean,
 * }} context
 */
export const createControlSection = ({ dialog, getSettings, update, render, setAccess, touchButtonsShown }) => {
  const handlingSection = () =>
    el(
      "section",
      { class: "field-section" },
      fieldRow({
        id: "set-handling-preset",
        label: t("조작감"),
        hint: (() => {
          const p = handlingPresetOf(getSettings().handling);
          return p ? t(PRESET_HINTS[p]) : t("아래에서 직접 조절한 값이에요");
        })(),
        control: segmented({
          wrap: true,
          id: "set-handling-preset",
          label: t("조작감"),
          options: PRESET_OPTIONS,
          value: handlingPresetOf(getSettings().handling) ?? "",
          onChange: v => {
            // 프리셋은 DAS·ARR·SDF만 정한다 — DCD와 조작 안전 옵션은 그대로 둔다
            update({ handling: { ...getSettings().handling, ...HANDLING_PRESETS[v] } });
            render();
          },
        }),
      }),
      ...HANDLING_ROWS.map(({ key, label, hint }) => {
        const limits = HANDLING_LIMITS[key];
        const value = getSettings().handling[key];
        const id = `set-${key}`;
        const output = el("output", { text: formatValue(key, value), htmlFor: id });
        const input = slider({
          id,
          min: String(limits.min),
          max: String(limits.max),
          step: String(limits.step),
          value: String(value),
        });
        input.addEventListener("input", () => {
          const v = Number(input.value);
          output.textContent = formatValue(key, v);
          update({ handling: { ...getSettings().handling, [key]: v } });
          refreshPreset();
        });
        return fieldRow({ id, label, hint, control: rangeRow(input, output, v => formatValue(key, v)) });
      }),
      ...SAFETY_ROWS.map(({ key, label, hint }) => {
        const id = `set-${key}`;
        return fieldRow({
          id,
          label,
          hint,
          control: toggle({
            id,
            checked: getSettings().handling[key],
            onChange: on => update({ handling: { ...getSettings().handling, [key]: on } }),
          }),
        });
      }),
      fieldRow({
        id: "set-touch",
        label: t("터치 버튼"),
        hint: TOUCH_HINTS[getSettings().touch],
        control: segmented({
          wrap: true,
          id: "set-touch",
          label: t("터치 버튼"),
          options: TOUCH_OPTIONS,
          value: getSettings().touch,
          onChange: v => {
            update({ touch: v });
            render();
          },
        }),
      }),
      fieldRow({
        id: "set-touch-mode",
        label: t("터치 조작 방식"),
        hint: t(TOUCH_MODE_HINTS[getSettings().touchMode]),
        control: segmented({
          wrap: true,
          id: "set-touch-mode",
          label: t("터치 조작 방식"),
          options: [
            ["buttons", t("버튼")],
            ["gestures", t("제스처")],
          ],
          value: getSettings().touchMode,
          onChange: v => {
            update({ touchMode: v });
            render();
          },
        }),
      }),
      ...touchLayoutRows({ getSettings, update, render, touchButtonsShown }),
      fieldRow({
        id: "set-finesse",
        label: t("피네스 실수 알림"),
        hint: t(FINESSE_HINTS[getSettings().finesseAlert]),
        control: segmented({
          wrap: true,
          id: "set-finesse",
          label: t("피네스 실수 알림"),
          options: FINESSE_OPTIONS,
          value: getSettings().finesseAlert,
          onChange: v => {
            update({ finesseAlert: v });
            render();
          },
        }),
      }),
      fieldRow({
        id: "set-restart",
        label: t("게임 중 다시 시작 키"),
        hint:
          getSettings().access.restart === "instant"
            ? t("한 번 누르면 바로 다시 시작해요(터치 버튼은 물어요)")
            : t("한 번 더 눌러 확인해요"),
        control: segmented({
          wrap: true,
          id: "set-restart",
          label: t("게임 중 다시 시작 키"),
          options: [
            ["ask", t("묻기")],
            ["instant", t("한 번에")],
          ],
          value: getSettings().access.restart,
          onChange: v => setAccess("restart", v),
        }),
      })
    );

  /** 슬라이더로 직접 바꾸면 프리셋 표시만 다시 맞춘다(다시 그리면 슬라이더 포커스를 잃는다) */
  const refreshPreset = () => {
    const p = handlingPresetOf(getSettings().handling);
    for (const b of dialog.querySelectorAll("#set-handling-preset > button"))
      b.setAttribute("aria-pressed", String(b.getAttribute("data-value") === p));
    const hint = dialog.querySelector('label[for="set-handling-preset"] small');
    if (hint) hint.textContent = p ? t(PRESET_HINTS[p]) : t("아래에서 직접 조절한 값이에요");
  };

  return handlingSection;
};
