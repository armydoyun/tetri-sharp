// "사라지는 블록" 도전의 보이는 정도. 고정 뒤 엔진 프레임 수로 정하므로 일시정지·이어서 하기·리플레이에도 같고,
// 판·결정론·리플레이 형식에는 영향이 없다(그리기에서만 쓴다). 고정 시각은 모드가 state.vanish.lockedAt에 적는다.

/** 고정한 블록이 또렷이 보이는 프레임(0.5초) */
export const VANISH_HOLD = 30;
/** 흐려지는 데 걸리는 프레임(1초) */
export const VANISH_FADE = 60;
/** 이 프레임부터 안 보인다 */
export const VANISH_END = VANISH_HOLD + VANISH_FADE;

/**
 * 고정하고 age 프레임 지난 칸의 불투명도(0~1)
 * @param {number} age
 * @param {boolean} still 움직임을 줄인 설정: 흐려지는 과정 없이 한 번에 사라진다
 */
export const vanishAlpha = (age, still) => {
  if (age >= VANISH_END) return 0;
  if (still || age <= VANISH_HOLD) return 1;
  return (VANISH_END - age) / VANISH_FADE;
};
