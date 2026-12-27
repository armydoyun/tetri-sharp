// 모드 종류를 묻는 순수 술어와 대전 상대의 이름. 화면 흐름(run.js)·루프·조립(main.js)이 함께 쓴다.
import { STYLES } from "../../modes/versus.js";
import { t } from "../../i18n/index.js";

/** @param {any} m 파내기·빌드 연습: 힌트 단계가 있는 연습 */
export const hasLessonHints = m => Boolean(m.downstack || m.buildLesson);
/** 힌트 단추를 보이는 판: 파내기·빌드 연습, 퍼즐(첫 수 보기) */
export const hasHintControls = m => hasLessonHints(m) || Boolean(m.puzzle);
/** 안내를 따라 두는 연습(자유 연습이 아니다) */
export const isGuidedPractice = m => m.lesson || hasLessonHints(m) || m.intro || m.battleLesson || m.gestureLesson;

/** "CPU · 쉬움", 균형이 아닌 성향이면 "CPU · 쉬움 · 4줄 노림" */
export const versusTitle = versus => {
  const style = STYLES.find(x => x.id === versus.style);
  return style && style.id !== "balanced"
    ? t("CPU · {level} · {style}", { level: versus.name, style: style.name })
    : t("CPU · {level}", { level: versus.name });
};
