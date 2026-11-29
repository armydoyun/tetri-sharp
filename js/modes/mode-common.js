import { t } from "../i18n/index.js";

export const elapsed = state => ({ label: t("시간"), frames: state.frame });

export const LESSON_DEFAULTS = Object.freeze({
  practice: true,
  noReplay: true,
  hudTime: elapsed,
  isRecordable: () => false,
  formatRecord: () => "",
});
