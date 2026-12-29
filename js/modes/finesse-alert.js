// 판 중 피네스 실수 알림(설정 finesseAlert)이 어느 판에서 성립하는지 정한다. 판정 자체는 finesse.js 그대로다.
// 20G(생성되자마자 바닥)로 놓은 피스는 빈 판의 최소 입력과 견줄 수 없어 게임 루프가 따로 거른다.
// 하드 드롭이 없는 규칙(Retro)은 판정하는 피스가 없어 저절로 조용하다.

/** @typedef {"off" | "show" | "sound" | "restart"} FinesseAlert */

/** 처음부터 빈 판에 자유롭게 놓는 연습(성공·실패를 따지는 다른 연습은 자리가 정해져 있다) */
const FREE_PRACTICE = Object.freeze(["practice-free", "practice-finesse", "rules-trial"]);

/**
 * 이 판에서 실제로 쓸 알림 방식.
 *  - 안 함: CPU 대전, 퍼즐·오늘의 퍼즐, 시간차, 규칙 원정, 레슨·목표가 정해진 연습
 *  - "다시 시작"이 "표시+소리"가 되는 곳: 자유 연습, 판이 이어지는 느긋한 무한(다시 시작하면 저장한 판이 지워진다)
 *  - 피네스 자유 연습은 설정을 꺼도 전처럼 표시한다
 * @param {any} mode
 * @param {FinesseAlert} setting
 * @returns {FinesseAlert}
 */
export const finesseAlertFor = (mode, setting) => {
  if (setting === "off") return mode.finesse ? "show" : "off";
  if (mode.versus || mode.melee || mode.puzzle || mode.dailyPuzzle || mode.timeShift || mode.expedition != null)
    return "off";
  if (mode.practice && !FREE_PRACTICE.includes(mode.id)) return "off";
  if (setting === "restart" && (mode.practice || mode.persistentBoard)) return "sound";
  return setting;
};
