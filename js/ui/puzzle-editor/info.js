// 퍼즐 편집기 "정보": 이름·설명, 저장 안내, 목표, 고급 설정(규칙·중력).
import { PIECE_TYPES } from "../../core/pieces.js";
import { t } from "../../i18n/index.js";
import { PRESET_LIST } from "../../rules/presets.js";
import { ruleLabel } from "../../i18n/rule-label.js";
import { MAX_DESC, MAX_GOAL_LINES, MAX_TITLE, baseRules, normalizePuzzle } from "../../modes/custom-puzzle.js";
import { goalLabel, ruleSummary } from "../../modes/custom-puzzle-mode.js";
import { GOAL_KINDS } from "../../modes/puzzle-goals.js";
import { LOCK_TYPES } from "../../rules/sanitize.js";
import { spinSettings } from "../../rules/spins.js";
import { spinControls } from "../spin-settings.js";
import { MAX_MADE } from "../../storage/custom-puzzles.js";
import { el, fieldRow, focusKey, restoreFocus } from "../dom.js";
import { splitOption } from "../select.js";
import { dropdown, segmented, textInput, toggle } from "../components.js";
import { settingsOf } from "./model.js";

/** @typedef {import("./model.js").Settings} Settings */
/** @typedef {import("./model.js").Snapshot} Snapshot */

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   doc: import("./model.js").EditorDoc,
 *   current: () => any,
 *   snapshot: () => Snapshot,
 *   changed: () => void,
 *   refresh: () => void,
 * }} context
 */
export const createEditorInfo = ({ dialog, doc, current, snapshot, changed, refresh }) => {
  // ---- 이름·설명: 링크에 담겨 받는 쪽 목록·게임 화면에 보인다. 입력 중에는 그대로 두고, 칸을 떠날 때 되돌리기에 남긴다 ----
  const saved = el("p", { class: "field-help puzzle-editor-saved", id: "puzzle-saved", role: "status" });
  const textField = (/** @type {"title" | "desc"} */ key, id, max, placeholder) => {
    const input = textInput({ id, maxLength: max, value: doc.settings[key], placeholder, autocomplete: "off" });
    /** @type {Snapshot | null} */
    let before = null;
    input.addEventListener("focus", () => (before = snapshot()));
    input.addEventListener("input", () => {
      doc.settings = { ...doc.settings, [key]: input.value };
      refresh();
    });
    input.addEventListener("change", () => {
      if (before && before.settings[key] !== input.value) doc.history.record(before);
      before = snapshot();
      refresh();
    });
    return input;
  };
  const titleInput = textField("title", "puzzle-title", MAX_TITLE, t("예: 첫 T-spin"));
  const descInput = textField("desc", "puzzle-desc", MAX_DESC, t("받는 사람에게 한 줄 힌트"));

  // ---- 목표 · 고급 설정(규칙·중력) ----
  /** 설정 바꾸기 — 되돌리기에 남기고, 허용된 값으로 정리한다 */
  const editSettings = (/** @type {(next: Settings) => void} */ mutate) => {
    const next = structuredClone(doc.settings);
    mutate(next);
    const fixed = settingsOf(normalizePuzzle({ cells: doc.cells, pieces: doc.pieces, ...next }));
    if (JSON.stringify(fixed) === JSON.stringify(doc.settings)) return;
    doc.history.record(snapshot());
    doc.settings = fixed;
    changed();
  };
  const goalRow = el("div", { class: "puzzle-editor-goal" });
  const advancedSummary = el("span", { class: "puzzle-editor-advanced-summary" });
  const advancedBody = el("div", { class: "puzzle-editor-advanced-body" });
  const advanced = el(
    "details",
    { class: "puzzle-editor-advanced", id: "puzzle-advanced" },
    el("summary", {}, el("strong", { text: t("고급 설정") }), advancedSummary),
    advancedBody
  );
  const yesNo = (id, value, onChange, disabled = false) =>
    toggle({ id, checked: value, disabled, onChange: on => editSettings(next => onChange(next, on)) });
  const pick = (id, label, options, value, onChange, disabled = false) =>
    dropdown({ id, label, options, value, disabled, onChange: v => editSettings(next => onChange(next, v)) });
  let renderedSettings = "";
  /** 설정이 바뀌었을 때만 목표 줄과 고급 설정을 다시 그린다(포커스는 같은 조작으로 돌려준다) */
  const renderSettings = () => {
    const key = JSON.stringify({ ...doc.settings, title: "", desc: "" });
    advancedSummary.textContent = ruleSummary(current()) || t("모던 · 홀드 없음 · 중력 없음");
    if (key === renderedSettings) return;
    renderedSettings = key;
    const focus = focusKey(document.activeElement);
    const r = doc.settings.rules;
    goalRow.replaceChildren(
      el("span", { class: "puzzle-editor-label", text: t("목표") }),
      pick(
        "puzzle-goal",
        t("목표"),
        GOAL_KINDS.map(kind => ({ value: kind, label: goalLabel({ kind, lines: doc.settings.goal.lines || 1 }) })),
        doc.settings.goal.kind,
        (next, kind) => (next.goal = { kind, lines: kind === "lines" ? next.goal.lines || 1 : 0 })
      ),
      pick(
        "puzzle-goal-lines",
        t("지울 줄 수"),
        Array.from({ length: MAX_GOAL_LINES }, (_, i) => ({ value: i + 1, label: t("{n}줄", { n: i + 1 }) })),
        doc.settings.goal.lines || 1,
        (next, n) => (next.goal = { kind: "lines", lines: n }),
        doc.settings.goal.kind !== "lines"
      )
    );
    const gravity = segmented({
      id: "puzzle-gravity",
      label: t("중력"),
      options: [
        ["none", t("없음")],
        ["20g", "20G"],
        ["rules", t("규칙대로")],
      ],
      value: doc.settings.gravity,
      onChange: v => editSettings(next => (next.gravity = /** @type {Settings["gravity"]} */ (v))),
    });
    const base = segmented({
      id: "puzzle-base",
      label: t("바탕 규칙"),
      options: PRESET_LIST.map(preset => [preset.id, ruleLabel(preset.name)]),
      value: doc.settings.base,
      onChange: v =>
        editSettings(next => {
          next.base = /** @type {Settings["base"]} */ (v);
          next.rules = baseRules(next.base);
        }),
    });
    const gravityHint = {
      none: t("피스가 떨어지지 않아요. 생각하는 퍼즐"),
      "20g": t("피스가 나오자마자 바닥까지. 바닥을 따라 움직여야 해요"),
      rules: t("규칙의 중력대로 떨어져요. 자동 확인과 첫 수 보기를 쓸 수 없어요"),
    }[doc.settings.gravity];
    const holdOff = !r.hold.enabled;
    const spins = spinControls({
      prefix: "puzzle",
      rules: r,
      expanded: /** @type {HTMLDetailsElement | null} */ (advancedBody.querySelector("#puzzle-spin-details"))?.open,
      onChange: mask => editSettings(next => Object.assign(next.rules, spinSettings(mask))),
    });
    advancedBody.replaceChildren(
      fieldRow({
        id: "puzzle-base",
        label: t("바탕 규칙"),
        hint: t("고르면 그 규칙으로 아래 항목을 다시 채워요"),
        control: base,
      }),
      fieldRow({ id: "puzzle-gravity", label: t("중력"), hint: gravityHint, control: gravity }),
      fieldRow({
        id: "puzzle-rotation",
        label: t("회전 시스템"),
        hint: "",
        control: pick(
          "puzzle-rotation",
          t("회전 시스템"),
          [
            ["srs", t("SRS — 벽차기 5단계 (현대 표준)")],
            ["ars", t("ARS — 좌우 1칸만, 중앙열 규칙 (아케이드)")],
            ["classic", t("킥 없음 — 막히면 안 돈다 (옛날 방식)")],
          ].map(([value, text]) => {
            const [label, hint] = splitOption(text);
            return { value, label, hint };
          }),
          r.rotation,
          (next, v) => (next.rules.rotation = v)
        ),
      }),
      fieldRow({
        id: "puzzle-hold",
        label: t("홀드"),
        hint: t("피스 하나를 맡겨 두었다가 바꿔 쓰기"),
        control: yesNo("puzzle-hold", r.hold.enabled, (next, on) => (next.rules.hold = { enabled: on })),
      }),
      fieldRow({
        id: "puzzle-hold-start",
        label: t("처음 홀드 피스"),
        hint: holdOff ? t("홀드가 꺼져 있어 쓰지 않아요") : t("처음부터 홀드 칸에 들어 있는 피스"),
        disabled: holdOff,
        control: pick(
          "puzzle-hold-start",
          t("처음 홀드 피스"),
          [{ value: "", label: t("없음") }, ...PIECE_TYPES.map(piece => ({ value: piece, label: piece }))],
          doc.settings.holdStart,
          (next, v) => (next.holdStart = v),
          holdOff
        ),
      }),
      fieldRow({
        id: "puzzle-preview",
        label: t("넥스트 미리보기"),
        hint: t("다음에 나올 피스를 몇 개까지 미리 보여 줄지"),
        control: pick(
          "puzzle-preview",
          t("넥스트 미리보기"),
          Array.from({ length: 7 }, (_, n) => ({ value: n, label: t("{n}개", { n }) })),
          r.previewCount,
          (next, v) => (next.rules.previewCount = v)
        ),
      }),
      spins.preset,
      spins.details,
      fieldRow({
        id: "puzzle-lock",
        label: t("고정 방식"),
        hint: "",
        control: pick(
          "puzzle-lock",
          t("고정 방식"),
          LOCK_TYPES.map(type => ({
            value: type,
            label: {
              moveReset: t("움직이면 리셋 (횟수 제한)"),
              stepReset: t("더 내려갔을 때만 리셋"),
              infinite: t("무제한 리셋 (인피니티)"),
              none: t("닿으면 다음 낙하 때 즉시 고정"),
            }[type],
          })),
          r.lock.type,
          (next, v) => (next.rules.lock = { ...next.rules.lock, type: v })
        ),
      }),
      fieldRow({
        id: "puzzle-hard-drop",
        label: t("하드 드롭"),
        hint: t("한 번에 바닥까지 떨어뜨리고 바로 고정"),
        control: yesNo("puzzle-hard-drop", r.hardDrop, (next, on) => (next.rules.hardDrop = on)),
      }),
      fieldRow({
        id: "puzzle-allow180",
        label: t("180도 회전 허용"),
        control: yesNo(
          "puzzle-allow180",
          r.allow180 !== false,
          (next, on) => (next.rules.allow180 = on ? undefined : false)
        ),
      }),
      fieldRow({
        id: "puzzle-ghost",
        label: t("고스트"),
        hint: t("피스가 떨어질 자리를 흐리게 보여 줘요"),
        control: yesNo("puzzle-ghost", r.ghost, (next, on) => (next.rules.ghost = on)),
      }),
      fieldRow({
        id: "puzzle-irs",
        label: t("미리 회전 (IRS)"),
        hint: t("생성 순간 회전 키를 누르고 있으면 돌린 채로 나온다"),
        control: yesNo("puzzle-irs", r.irs, (next, on) => (next.rules.irs = on)),
      }),
      fieldRow({
        id: "puzzle-ihs",
        label: t("미리 홀드 (IHS)"),
        hint: holdOff ? t("홀드가 꺼져 있어 쓰지 않아요") : t("생성 순간 홀드 키를 누르고 있으면 바로 홀드"),
        disabled: holdOff,
        control: yesNo("puzzle-ihs", r.ihs, (next, on) => (next.rules.ihs = on), holdOff),
      }),
      el("p", {
        class: "field-help",
        text: t("생성기·점수표·지연 시간 같은 나머지 규칙은 바탕 규칙을 그대로 따라요(퍼즐에서는 거의 쓰이지 않아요)."),
      })
    );
    restoreFocus(dialog, focus);
  };

  return {
    titleRow: el(
      "div",
      { class: "puzzle-editor-row" },
      el("label", { class: "puzzle-editor-label", htmlFor: "puzzle-title", text: t("이름") }),
      titleInput
    ),
    descRow: el(
      "div",
      { class: "puzzle-editor-row" },
      el("label", { class: "puzzle-editor-label", htmlFor: "puzzle-desc", text: t("설명") }),
      descInput
    ),
    saved,
    goalRow,
    advanced,
    renderSettings,
    /** 되돌리기 뒤 이름·설명 칸을 맞춘다 */
    syncText() {
      titleInput.value = doc.settings.title;
      descInput.value = doc.settings.desc;
    },
    /** @param {"saved" | "full" | "none"} state */
    showSaved(state) {
      saved.textContent =
        state === "saved"
          ? t("내 퍼즐에 저장했어요. 고치면 저절로 저장돼요.")
          : state === "full"
            ? t("내 퍼즐이 가득 찼어요({n}개). 퍼즐 목록에서 하나를 지우면 저장돼요.", { n: MAX_MADE })
            : t("판과 피스를 넣으면 내 퍼즐에 저절로 저장돼요.");
    },
  };
};
