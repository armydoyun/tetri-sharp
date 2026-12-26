// 피네스 연습의 결과 줄: 내 입력 수와 추천 입력.
import { ACTIONS, keyLabel } from "../../input/keymap.js";
import { t } from "../../i18n/index.js";

export const lessonResult = {
  rows({ mode, state, finesseInputs, keymap }) {
    const path = mode.lesson.path;
    const steps = [...path, { action: "HARD" }].map(({ action, hold }) => {
      const code = keymap[action]?.[0];
      const label = code ? keyLabel(code) : (ACTIONS.find(item => item.id === action)?.label ?? action);
      return hold ? t("{key} 길게", { key: label }) : label;
    });
    const comparison = t("내 입력 {actual}회 · 최소 {minimum}회", {
      actual: finesseInputs,
      minimum: path.length,
    });
    return [
      [t("이동·회전"), state.over === "clear" ? comparison : t("내 입력 {n}회", { n: finesseInputs })],
      [t("추천 입력"), steps.join(", ")],
    ];
  },
  /** 화면 읽기에는 제목과 두 줄을 읽어 준다 */
  announce: (title, rows) => `${title}. ${rows[0][1]}. ${t("추천 입력")} ${rows[1][1]}`,
};
