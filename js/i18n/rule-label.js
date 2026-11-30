import { t } from "./index.js";

const ruleLabels = new Map([
  ["Modern", t("모던")],
  ["Retro", t("레트로")],
  ["Arcade", t("아케이드")],
  ["Custom", t("맞춤")],
]);

/** 저장·공유 규칙의 이름은 유지하고 화면에만 번역한 이름을 표시한다. @param {string} name */
export const ruleLabel = name => ruleLabels.get(name) ?? name;
