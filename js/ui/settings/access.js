// 설정 "접근성" 탭. 화면 효과·블록 색 줄(visualAccessRows)은 "화면·소리" 탭도 함께 쓴다.
import { CLEAR_EFFECT_LENGTH_LIMITS } from "../../storage/settings.js";
import { el, fieldRow } from "../dom.js";
import { button, rangeRow, segmented, slider, toggle } from "../components.js";
import { COLOR_SWATCHES, PIECE_ORDER, findTheme, paletteFor } from "../../render/themes.js";
import { t } from "../../i18n/index.js";

/** @type {ReadonlyArray<[string, string]>} */
const EFFECT_OPTIONS = [
  ["full", t("전체")],
  ["reduced", t("줄임")],
  ["off", t("끄기")],
];
const EFFECT_HINTS = {
  full: t("테마마다 이동, 착지 반동, 하드 드롭 잔상, 줄 삭제 효과가 달라요"),
  reduced: t("줄이 삭제된 위치에 가는 선을 잠깐 표시해요"),
  off: t("연출을 모두 꺼요"),
};
const GAMEPLAY_EFFECT_ROWS = [
  ["next", t("다음 피스 등장"), t("새 피스와 다음 칸의 테두리를 잠깐 밝혀요")],
  ["hold", t("홀드 교환"), t("홀드 칸에 들어가는 피스를 짧게 움직여요")],
  ["spin", t("스핀 회전 강조"), t("스핀을 확정한 자리에서 회전선을 보여 줘요")],
  ["perfect", t("퍼펙트 클리어"), t("보드를 모두 비우면 가장자리를 밝혀요")],
  ["combo", t("콤보 표시"), t("연속으로 줄을 지울 때 보드 옆 칸을 채워요")],
  ["danger", t("위험 진입·해제"), t("판이 위까지 차오르면 보드 상단을 강조해요")],
  ["kick", t("벽 차기 접촉선"), t("피스가 벽이나 블록을 차고 돌 때 짧은 선을 보여 줘요")],
  ["cancel", t("가비지 상쇄"), t("상쇄한 가비지만 대기 막대에서 접히듯 사라져요")],
  ["record", t("개인 기록 추월"), t("구간 기록을 앞서는 순간 기록 칸을 강조해요")],
];

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   getSettings: () => any,
 *   update: (patch: any) => void,
 *   render: () => void,
 *   setAccess: (key: string, value: any) => void,
 *   setVisual: (key: string, value: any) => void,
 * }} context
 */
export const createAccessSection = ({ dialog, getSettings, update, render, setAccess, setVisual }) => {
  const onOff = [
    ["on", t("켜기")],
    ["off", t("끄기")],
  ];

  /** 접근성 탭: 블록 무늬 · 화면 읽기 알림 · 진동 · 카운트다운 */
  const accessSection = () => {
    const a = getSettings().access;
    const visual = getSettings().visual;
    const row = (id, label, hint, options, value, onChange) =>
      fieldRow({ id, label, hint, control: segmented({ wrap: true, id, label, options, value, onChange }) });
    return el(
      "section",
      { class: "field-section" },
      row(
        "set-pattern",
        t("블록 무늬"),
        visual.pattern === "on"
          ? t("피스마다 다른 무늬를 그려요. 색을 구분하기 어려워도 알아볼 수 있어요")
          : t("색만으로 피스를 구분해요"),
        [
          ["off", t("끄기")],
          ["on", t("켜기")],
        ],
        visual.pattern,
        v => setVisual("pattern", v)
      ),
      row(
        "set-announce",
        t("화면 읽기 알림"),
        t("화면 읽기 프로그램이 줄 삭제·레벨업·결과를 읽어 줘요"),
        onOff,
        a.announce,
        v => setAccess("announce", v)
      ),
      row(
        "set-vibrate",
        t("진동"),
        t("휴대폰에서 고정·줄 삭제·게임 오버 때 짧게 진동해요(지원하는 기기만)"),
        onOff,
        a.vibrate,
        v => setAccess("vibrate", v)
      ),
      row(
        "set-countdown",
        t("시작 카운트다운"),
        a.countdown === "off" ? t("누르자마자 바로 시작해요") : t("시작 전에 준비 신호를 보여 줘요"),
        [
          ["normal", t("보통")],
          ["short", t("짧게")],
          ["off", t("없음")],
        ],
        a.countdown,
        v => setAccess("countdown", v)
      ),
      ...visualAccessRows(visual)
    );
  };

  /** 블록 색 직접 고르기: [피스 7칸] + [견본 16색]. 고른 피스에 견본 색을 입힌다 */
  let colorPiece = "T";
  const colorPicker = visual => {
    const palette = paletteFor(visual, findTheme(visual.theme));
    const pieces = el(
      "div",
      { class: "color-pieces", role: "group", "aria-label": t("색을 바꿀 피스") },
      ...PIECE_ORDER.map((piece, i) => {
        const b = el(
          "button",
          {
            type: "button",
            class: "color-piece",
            "data-piece": piece,
            "aria-pressed": String(piece === colorPiece),
            "aria-label": t("{piece} 피스", { piece }),
          },
          el("span", { class: "color-chip", style: `background-color: ${palette[i + 1]}` }),
          el("strong", { text: piece })
        );
        b.addEventListener("click", () => {
          colorPiece = piece;
          render();
          /** @type {HTMLElement | null} */ (dialog.querySelector(`.color-piece[data-piece="${piece}"]`))?.focus();
        });
        return b;
      })
    );
    const swatches = el(
      "div",
      { class: "color-swatches", role: "group", "aria-label": t("색 견본") },
      ...COLOR_SWATCHES.map(color => {
        const chosen = (visual.colors[colorPiece] ?? "") === color;
        const b = el("button", {
          type: "button",
          class: "color-swatch",
          "data-color": color,
          "aria-pressed": String(chosen),
          "aria-label": t("{piece} 피스를 이 색으로 · {color}", { piece: colorPiece, color }),
          style: `background-color: ${color}`,
        });
        b.addEventListener("click", () => {
          update({
            visual: { ...getSettings().visual, colors: { ...getSettings().visual.colors, [colorPiece]: color } },
          });
          render();
          /** @type {HTMLElement | null} */ (dialog.querySelector(`.color-swatch[data-color="${color}"]`))?.focus();
        });
        return b;
      })
    );
    const reset = button({ label: t("테마 색으로"), icon: "reset", size: "s", id: "color-reset" });
    reset.addEventListener("click", () => {
      update({ visual: { ...getSettings().visual, colors: {} } });
      render();
    });
    return fieldRow({
      id: "color-pieces",
      label: t("피스 색"),
      hint: t("{piece} 피스를 고른 상태예요", { piece: colorPiece }),
      className: "is-wide",
      control: el("div", { class: "color-picker" }, pieces, swatches, el("div", {}, reset)),
    });
  };

  const clearEffectLengthRow = visual => {
    const id = "set-clear-effect-length";
    const { min, max, step } = CLEAR_EFFECT_LENGTH_LIMITS;
    const format = value => `${value}%`;
    const disabled = visual.effects !== "full";
    const input = slider({ id, min, max, step, value: visual.clearEffectLength, disabled });
    const output = el("output", { text: format(visual.clearEffectLength) });
    output.htmlFor.add(id);
    input.addEventListener("input", () => {
      const length = Number(input.value);
      output.textContent = format(length);
      update({ visual: { ...getSettings().visual, clearEffectLength: length } });
    });
    // 드래그하는 동안 슬라이더 포인터를 유지하고, 손을 뗀 뒤 테마 미리보기를 갱신한다.
    input.addEventListener("change", () => render());
    return fieldRow({
      id,
      label: t("줄 삭제 효과 길이"),
      hint: disabled ? t("화면 효과 ‘전체’에서 조절해요") : t("테마 기본 시간 기준 · 0%는 끄기"),
      disabled,
      control: rangeRow(input, output, format),
    });
  };

  const gameplayEffectRows = visual =>
    GAMEPLAY_EFFECT_ROWS.map(([key, label, hint]) => {
      const id = `set-gameplay-effect-${key}`;
      const disabled = visual.effects !== "full";
      return fieldRow({
        id,
        label,
        hint: disabled ? t("화면 효과 ‘전체’에서 조절해요") : hint,
        disabled,
        control: toggle({
          id,
          checked: visual.gameplayEffects[key],
          disabled,
          onChange: enabled => {
            const current = getSettings().visual;
            update({ visual: { ...current, gameplayEffects: { ...current.gameplayEffects, [key]: enabled } } });
          },
        }),
      });
    });

  const visualAccessRows = visual => [
    fieldRow({
      id: "set-effects",
      label: t("화면 효과"),
      hint: EFFECT_HINTS[visual.effects],
      control: segmented({
        wrap: true,
        id: "set-effects",
        label: t("화면 효과"),
        options: EFFECT_OPTIONS,
        value: visual.effects,
        onChange: v => setVisual("effects", v),
      }),
    }),
    clearEffectLengthRow(visual),
    ...gameplayEffectRows(visual),
    fieldRow({
      id: "set-palette",
      label: t("블록 색"),
      hint:
        visual.palette === "contrast"
          ? t("색을 구분하기 쉬운 색 조합을 써요")
          : visual.palette === "custom"
            ? t("아래에서 피스를 고르고 색을 눌러요. 고르지 않은 피스는 테마 색이에요")
            : t("고른 테마의 색을 써요"),
      control: segmented({
        wrap: true,
        id: "set-palette",
        label: t("블록 색"),
        options: [
          ["theme", t("테마 색")],
          ["contrast", t("색각 친화")],
          ["custom", t("내 색")], // "직접 고르기"는 휴대폰 가로에서 혼자 두 줄로 꺾였다
        ],
        value: visual.palette,
        onChange: v => setVisual("palette", v),
      }),
    }),
    ...(visual.palette === "custom" ? [colorPicker(visual)] : []),
  ];

  return { accessSection, visualAccessRows };
};
