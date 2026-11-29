// 규칙(RuleSet): 조작 물리 전부. 엔진은 이 객체만 읽고 동작을 정한다(모드·프리셋 이름으로 분기하지 않는다).
// 시간 값은 모두 프레임(1/60초) 단위.
import { t } from "../i18n/index.js";

/**
 * @typedef {Object} RuleSet
 * @property {string} id                  기록을 나누는 키. 프리셋은 이름, Custom은 내용의 해시
 * @property {string} name
 * @property {"srs" | "ars" | "classic"} rotation
 * @property {"bag7" | "bag14" | "random" | "nesReroll" | "history4"} randomizer
 * @property {number} previewCount        넥스트 미리보기 개수(0~6)
 * @property {{ enabled: boolean }} hold
 * @property {boolean} ghost
 * @property {false} [allow180]  생략하면 180도 회전 허용
 * @property {boolean} hardDrop
 * @property {{ type: "moveReset" | "stepReset" | "infinite" | "none", delay: number, maxResets: number }} lock
 * @property {{ spawn: number, lineClear: number }} are   생성 지연 / 줄 삭제 후 지연
 * @property {"fixed"} [gravityMode]  지원하는 모드에서 고정 중력 사용
 * @property {number} gravity             프레임당 낙하 칸 수 (1/60 = 1초에 1칸, 20 이상 = 20G). 모드가 레벨별 중력을 주면 그쪽이 우선
 * @property {"threeCorner" | "none"} tspin  T-spin 판정 방식
 * @property {number} [spinPieces]  미노별 스핀 비트. 생략하면 기존 T-spin 설정을 사용
 * @property {"guideline" | "classic"} scoring  점수표
 * @property {null | { das: number, arr: number, sdf: number, dcd?: number, instantSoftDrop?: true }} fixedHandling  개인 설정 대신 강제할 조작감(프레임)
 * @property {boolean} irs   생성 순간 회전 버튼을 누르고 있으면 돌린 채로 생성
 * @property {boolean} ihs   생성 순간 홀드 버튼을 누르고 있으면 바로 홀드
 */

/** @type {RuleSet} */
export const MODERN = Object.freeze({
  id: "modern",
  name: "Modern",
  rotation: "srs",
  randomizer: "bag7",
  previewCount: 5,
  hold: Object.freeze({ enabled: true }),
  ghost: true,
  hardDrop: true,
  lock: Object.freeze({ type: "moveReset", delay: 30, maxResets: 15 }),
  are: Object.freeze({ spawn: 0, lineClear: 0 }),
  gravity: 1 / 60,
  tspin: "threeCorner",
  scoring: "guideline",
  fixedHandling: null,
  irs: true,
  ihs: true,
});

/** 옛날 가정용 게임 느낌: 킥·홀드·하드 드롭·고스트 없음, 넥스트 1개, 닿으면 바로 고정, 조작감 고정. */
/** @type {RuleSet} */
export const RETRO = Object.freeze({
  id: "retro",
  name: "Retro",
  rotation: "classic",
  randomizer: "nesReroll",
  previewCount: 1,
  hold: Object.freeze({ enabled: false }),
  ghost: false,
  hardDrop: false,
  lock: Object.freeze({ type: "none", delay: 0, maxResets: 0 }),
  are: Object.freeze({ spawn: 10, lineClear: 20 }),
  gravity: 1 / 48,
  tspin: "none",
  scoring: "classic",
  // DAS 16프레임, ARR 6프레임, 소프트 드롭은 2프레임에 1칸 정도
  fixedHandling: Object.freeze({ das: 16, arr: 6, sdf: 30 }),
  irs: false,
  ihs: false,
});

/** 아케이드 느낌: ARS 회전, 이력 기반 생성기, 내려갈 때만 리셋되는 고정, 생성·삭제 지연. */
/** @type {RuleSet} */
export const ARCADE = Object.freeze({
  id: "arcade",
  name: "Arcade",
  rotation: "ars",
  randomizer: "history4",
  previewCount: 1,
  hold: Object.freeze({ enabled: false }),
  ghost: true,
  hardDrop: true,
  lock: Object.freeze({ type: "stepReset", delay: 30, maxResets: 0 }),
  are: Object.freeze({ spawn: 25, lineClear: 40 }),
  gravity: 1 / 60,
  tspin: "none",
  scoring: "guideline",
  fixedHandling: null,
  irs: true,
  ihs: false,
});

export const PRESETS = Object.freeze({ modern: MODERN, retro: RETRO, arcade: ARCADE });
export const PRESET_LIST = Object.freeze([MODERN, RETRO, ARCADE]);

const ruleLabels = new Map([
  ["Modern", t("모던")],
  ["Retro", t("레트로")],
  ["Arcade", t("아케이드")],
  ["Custom", t("맞춤")],
]);

/** 저장·공유 규칙의 이름은 유지하고 화면에만 번역한 이름을 표시한다. @param {string} name */
export const ruleLabel = name => ruleLabels.get(name) ?? name;
