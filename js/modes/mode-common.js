import { t } from "../i18n/index.js";

export const elapsed = state => ({ label: t("시간"), frames: state.frame });

export const LESSON_DEFAULTS = Object.freeze({
  practice: true,
  noReplay: true,
  hudTime: elapsed,
  isRecordable: () => false,
  formatRecord: () => "",
});

export const MAX_LEVEL = 15;
export const LINES_PER_LEVEL = 10;

/** 가이드라인 중력 곡선: 한 줄 내려오는 데 (0.8 − (L−1)·0.007)^(L−1) 초 → 프레임당 칸 수 */
export const guidelineGravity = level => {
  const L = Math.min(Math.max(1, level), 20);
  const secondsPerRow = Math.pow(0.8 - (L - 1) * 0.007, L - 1);
  return 1 / (secondsPerRow * 60);
};

export const levelByLines = state => Math.min(MAX_LEVEL, 1 + Math.floor(state.stats.lines / LINES_PER_LEVEL));
