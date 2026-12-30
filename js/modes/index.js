// 모드: 목표·종료 조건·레벨 진행·HUD·기록 방식. 조작 물리는 RuleSet(rules/presets.js)이 정한다.
// 모든 함수가 순수 함수라 엔진과 함께 Node 테스트에서 그대로 돈다.
import { MODERN } from "../rules/presets.js";
import { GARBAGE } from "../core/pieces.js";
import { get, set } from "../core/board.js";
import { findPractice } from "./practice.js";
import { raiseGarbage, receiveGarbage } from "./garbage.js";
import { findVersus } from "./versus.js";
import { findMelee } from "./melee.js";

export { raiseGarbage, receiveGarbage };
export { BURST, COMBO, TSD, PC_STREAK, VANISH, RELAXED };
import { formatScore, formatTime } from "./format.js";
import { t } from "../i18n/index.js";
import { LINES_PER_LEVEL, MAX_LEVEL, elapsed, guidelineGravity } from "./mode-common.js";

export { MAX_LEVEL, guidelineGravity };
import { COMBO, TSD, PC_STREAK, VANISH } from "./challenges.js";
import { RELAXED } from "./relaxed.js";
import { BURST } from "./burst.js";

/**
 * @typedef {Object} Mode
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {import("../rules/presets.js").RuleSet} rules
 * @property {(state: any, events: any[]) => null | { result: string }} check
 * @property {(state: any) => number} [levelFor]
 * @property {boolean} [allowsFixedGravity]
 * @property {(state: any) => number} [gravityFor]
 * @property {(state: any) => { label: string, value: string }} hudLines
 * @property {(state: any) => { label: string, frames: number }} hudTime   경과 또는 남은 시간
 * @property {(state: any) => { title: string, metric?: string, detail?: string }} summary    결과 상태·핵심 기록·상세 안내
 * @property {{ metric: "frames" | "lines" | "score" | "level" | "combo" | "tsd" | "pc", order: "asc" | "desc" }} record  순위 기준
 * @property {(state: any) => string} [hudLevel]  HUD 레벨 칸 (기본: 레벨 숫자)
 * @property {readonly number[]} [splits]  구간 기록을 남길 줄 수
 * @property {readonly number[]} [sections]  구간 시간을 잴 레벨(Master). 최고 구간은 따로 저장한다
 * @property {readonly string[]} [hud]  정보 칸에 보일 항목(time·score·level·lines·pieces·pps·split·section)
 * @property {(entry: any) => string} formatRecord
 * @property {(state: any) => Record<string, number>} [entryFields]  기록표 항목에 더 적을 값(순위 기준이 공통 항목에 없을 때)
 * @property {(rules: import("../rules/presets.js").RuleSet) => import("../rules/presets.js").RuleSet} [rulesFor]
 *   모드가 성립하지 않는 규칙이면 대신 쓸 규칙을 돌려준다
 * @property {boolean} [burst]  발동해 줄을 몰아 지우는 모드(게이지 칸·발동 버튼을 보인다)
 * @property {boolean} [persistentBoard]  끝이 없는 판: 입력 기록 대신 판 상태를 저장해 이어 간다(기록표·리플레이 없음)
 * @property {boolean} [challenge]  한 번 끊기면 끝나는 도전: 이룬 것이 있으면 짧게 끝나도 기록한다
 * @property {string} [objective]  판 위에 보일 한 줄 설명
 * @property {(state: any) => boolean} isRecordable  이번 판을 기록에 남길지
 * @property {"sprint" | "dig" | "marathon" | "endless"} [family]  분량을 고르는 모드 묶음. amount는 그 분량(줄 수, 마라톤·무한은 시작 레벨)
 * @property {number} [amount]
 * @property {number} [goal]  지우면 끝나는 줄 수
 * @property {number} [timeLimit]  끝나는 시간(틱)
 * @property {{ finish: string, progress: (state: any) => { value: number, max: number, text: string } }} [race]
 *   "내 기록과 달리기"를 할 수 있는 모드: 최고 기록 리플레이가 끝나야 하는 결과와 진행 막대
 */

const recordTime = e => formatTime(e.frames);
const recordLines = e => t("{n}줄", { n: e.lines });
const recordScore = e => t("{n}점", { n: formatScore(e.score ?? 0) });

// ---- 모드 ----

/**
 * 줄 스프린트 하나. 분량마다 mode id가 달라 기록표·리플레이·랭크가 따로다.
 * @param {number} goal
 * @returns {Mode}
 */
const sprintMode = goal =>
  Object.freeze({
    id: `sprint${goal}`,
    family: "sprint",
    amount: goal,
    name: t("{n}줄 스프린트", { n: goal }),
    description: t("{n}줄을 가장 빨리 지우기", { n: goal }),
    rules: MODERN,
    goal,
    /** 구간 기록: 분량을 넷으로 나눠 이 줄 수에 닿은 시각을 남기고 최고 기록과 비교한다 */
    splits: Object.freeze([1, 2, 3, 4].map(i => (goal / 4) * i)),
    hud: Object.freeze(["time", "lines", "pieces", "pps", "split"]),
    check: state => (state.stats.lines >= goal ? { result: "clear" } : null),
    hudLines: state => ({ label: t("남은 줄"), value: String(Math.max(0, goal - state.stats.lines)) }),
    hudTime: elapsed,
    summary: state =>
      state.over === "clear"
        ? { title: t("완료!"), metric: formatTime(state.frame) }
        : { title: t("게임 오버"), metric: t("{goal}줄 중 {n}줄", { n: state.stats.lines, goal }) },
    record: Object.freeze({ metric: "frames", order: "asc" }),
    formatRecord: recordTime,
    isRecordable: state => state.over === "clear",
    race: Object.freeze({
      finish: "clear",
      progress: state => {
        const lines = Math.min(goal, state.stats.lines);
        return { value: lines, max: goal, text: t("{n} / {goal}줄", { n: lines, goal }) };
      },
    }),
  });

export const SPRINT_20 = sprintMode(20);
export const SPRINT_40 = sprintMode(40);
export const SPRINT_100 = sprintMode(100);

const MARATHON_GOAL = 150;

/** 마라톤·무한에서 고를 수 있는 시작 레벨. 첫 값(1)이 지금까지의 모드 id를 그대로 쓴다 */
export const START_LEVELS = Object.freeze([1, 5, 10, 15]);

/**
 * 시작 레벨이 있는 모드의 공통 값. 레벨 1이 아니면 id가 달라 기록표·추이·리플레이가 따로다(랭크·모드 업적은 없다).
 * 지운 줄이 10×(시작 레벨−1)이 되기 전에는 시작 레벨에 머물고, 그 뒤는 줄 수대로 오른다.
 * @param {"marathon" | "endless"} family
 * @param {string} name
 * @param {number} start
 * @param {number} max
 */
const startLevelFields = (family, name, start, max) => ({
  id: start === 1 ? family : `${family}${start}`,
  family,
  amount: start,
  name: start === 1 ? name : t("{name} · 레벨 {n}", { name, n: start }),
  levelFor: state => Math.min(max, Math.max(start, 1 + Math.floor(state.stats.lines / LINES_PER_LEVEL))),
});

/**
 * @param {number} start
 * @returns {Mode}
 */
const marathonMode = start =>
  Object.freeze({
    ...startLevelFields("marathon", t("마라톤"), start, MAX_LEVEL),
    hud: Object.freeze(["time", "score", "level", "lines", "pieces", "pps"]),
    description: start === 1 ? t("150줄 · 10줄마다 빨라진다") : t("150줄 · 레벨 {n}에서 시작", { n: start }),
    rules: MODERN,
    goal: MARATHON_GOAL,
    check: state => (state.stats.lines >= MARATHON_GOAL ? { result: "clear" } : null),
    allowsFixedGravity: true,
    gravityFor: state => guidelineGravity(state.level),
    hudLines: state => ({ label: t("줄"), value: `${state.stats.lines}/${MARATHON_GOAL}` }),
    hudTime: elapsed,
    summary: state => ({
      title: state.over === "clear" ? t("완료!") : t("게임 오버"),
      metric: t("{n}점", { n: formatScore(state.score) }),
    }),
    record: Object.freeze({ metric: "score", order: "desc" }),
    formatRecord: recordScore,
    isRecordable: state => state.score > 0,
  });

const MARATHON_MODES = Object.freeze(START_LEVELS.map(marathonMode));
export const MARATHON = MARATHON_MODES[0];

const ULTRA_FRAMES = 2 * 60 * 60;

/** @type {Mode} */
export const ULTRA = Object.freeze({
  id: "ultra",
  hud: Object.freeze(["time", "score", "lines", "pieces", "pps"]),
  name: t("울트라"),
  description: t("2분 동안 최고 점수"),
  rules: MODERN,
  timeLimit: ULTRA_FRAMES,
  check: state => (state.frame >= ULTRA_FRAMES ? { result: "timeUp" } : null),
  hudLines: state => ({ label: t("줄"), value: String(state.stats.lines) }),
  hudTime: state => ({ label: t("남은 시간"), frames: ULTRA_FRAMES - state.frame }),
  summary: state => ({
    title: state.over === "timeUp" ? t("시간 종료!") : t("게임 오버"),
    metric: t("{n}점", { n: formatScore(state.score) }),
  }),
  record: Object.freeze({ metric: "score", order: "desc" }),
  formatRecord: recordScore,
  isRecordable: state => state.score > 0,
  race: Object.freeze({
    finish: "timeUp",
    progress: state => ({
      value: Math.min(ULTRA_FRAMES, state.frame),
      max: ULTRA_FRAMES,
      text: t("{n}점", { n: formatScore(state.score) }),
    }),
  }),
});

// ---- Master: 레벨 0 → 999. 고정할 때마다 +1(구간 끝 x99에서는 멈춤), 줄을 지우면 지운 줄 수만큼 +.
// 레벨에 따라 중력이 오르다 200에서 한 번 늦춰지고, 500부터 20G. ----

/** [시작 레벨, 중력(1/256 G 단위)] — 아케이드 게임의 고전적인 곡선을 따른다. */
const MASTER_GRAVITY = Object.freeze([
  [0, 4],
  [30, 6],
  [35, 8],
  [40, 10],
  [50, 12],
  [60, 16],
  [70, 32],
  [80, 48],
  [90, 64],
  [100, 80],
  [120, 96],
  [140, 112],
  [160, 128],
  [170, 144],
  [200, 4],
  [220, 32],
  [230, 64],
  [233, 96],
  [236, 128],
  [239, 160],
  [243, 192],
  [247, 224],
  [251, 256],
  [300, 512],
  [330, 768],
  [360, 1024],
  [400, 1280],
  [420, 1024],
  [450, 768],
  [500, 5120],
]);

export const masterGravity = level => {
  let g = MASTER_GRAVITY[0][1];
  for (const [from, value] of MASTER_GRAVITY) if (level >= from) g = value;
  return g / 256;
};

export const MASTER_MAX = 999;

/**
 * Master 등급: 도달한 레벨만으로 정한다(표시 전용 — 진행·점수·리플레이와 무관).
 * 0~899는 100마다 9급 → 1급, 900~998은 초단, 999에 닿으면 마스터.
 */
export const masterGrade = level =>
  level >= MASTER_MAX
    ? t("마스터")
    : level >= 900
      ? t("초단")
      : t("{n}급", { n: 9 - Math.floor(Math.max(0, level) / 100) });

/** @type {Mode} */
export const MASTER = Object.freeze({
  id: "master",
  hud: Object.freeze(["time", "level", "lines", "pieces", "pps", "section"]),
  sections: Object.freeze([100, 200, 300, 400, 500, 600, 700, 800, 900, MASTER_MAX]),
  name: t("마스터"),
  description: t("레벨 999까지 · 500부터 20G"),
  rules: MODERN,
  initialLevel: 0,
  levelStep: 100,
  levelAfterLock: (state, lines) => {
    const L = state.level;
    if (lines > 0) return Math.min(MASTER_MAX, L + lines);
    // 구간 끝(x99)과 998에서는 줄을 지워야만 넘어간다.
    return L % 100 === 99 || L === MASTER_MAX - 1 ? L : L + 1;
  },
  allowsFixedGravity: true,
  gravityFor: state => masterGravity(state.level),
  scoreLevel: state => 1 + Math.floor(state.level / 100),
  check: state => (state.level >= MASTER_MAX ? { result: "clear" } : null),
  hudLines: state => ({ label: t("줄"), value: String(state.stats.lines) }),
  hudLevel: state => `${state.level} / ${Math.min(MASTER_MAX, (Math.floor(state.level / 100) + 1) * 100)}`,
  hudTime: elapsed,
  summary: state => ({
    title: state.over === "clear" ? t("완료!") : t("게임 오버"),
    metric: t("레벨 {n} · {grade}", { n: state.level, grade: masterGrade(state.level) }),
  }),
  record: Object.freeze({ metric: "level", order: "desc" }),
  formatRecord: e => t("레벨 {n} · {grade}", { n: e.level ?? 0, grade: masterGrade(e.level ?? 0) }),
  isRecordable: state => state.level > 0,
});

// ---- Dig: 바닥에 깔린 쓰레기 줄(줄마다 구멍 하나)을 모두 파내기.
// 판에는 한 번에 10줄까지만 깔고, 남은 줄은 파낸 만큼 아래에서 올라온다(18·100줄). 5줄은 낮게 시작한다. ----

export const DIG_VISIBLE = 10;

/** 쓰레기 줄이 몇 개 남았는지(가비지 칸이 하나라도 있는 줄 수) */
export const garbageRows = board => {
  let n = 0;
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      if (get(board, x, y) === GARBAGE) {
        n += 1;
        break;
      }
    }
  }
  return n;
};

/** 바로 옆 줄의 구멍(prev)과 다른 열을 고른다(한 번에 여러 줄이 뚫리지 않게). 첫 줄은 prev = -1 */
const nextDigHole = (rng, width, prev) => {
  const h = rng.int(width - 1);
  return prev >= 0 && h >= prev ? h + 1 : h;
};

/**
 * 파내기 하나. 분량마다 mode id가 다르다. 10줄은 지금까지의 id "dig"를 그대로 쓴다.
 * @param {number} goal
 * @returns {Mode}
 */
const digMode = goal => {
  /** 남은 줄: 판에 깔린 것 + 아직 올라오지 않은 것 */
  const remaining = state => garbageRows(state.board) + (state.dig?.left ?? 0);
  return Object.freeze({
    id: goal === DIG_VISIBLE ? "dig" : `dig${goal}`,
    family: "dig",
    amount: goal,
    hud: Object.freeze(["time", "lines", "pieces", "pps"]),
    name: t("파내기 {n}줄", { n: goal }),
    description: t("쓰레기 {n}줄을 가장 빨리 파내기", { n: goal }),
    rules: MODERN,
    goal,
    setup: (state, rng) => {
      const b = state.board;
      const shown = Math.min(goal, DIG_VISIBLE);
      let hole = -1;
      let bottom = -1;
      for (let i = 0; i < shown; i++) {
        hole = nextDigHole(rng, b.width, hole);
        if (i === 0) bottom = hole;
        const y = b.height - 1 - i;
        for (let x = 0; x < b.width; x++) if (x !== hole) set(b, x, y, GARBAGE);
      }
      if (goal > shown) state.dig = { left: goal - shown, bottom, rng };
    },
    onLock: (state, ev, events) => {
      const d = state.dig;
      if (!d?.left || !ev.lines) return false;
      const n = Math.min(d.left, DIG_VISIBLE - garbageRows(state.board));
      if (n <= 0) return false;
      raiseGarbage(state.board, n, () => (d.bottom = nextDigHole(d.rng, state.board.width, d.bottom)));
      d.left -= n;
      events.push({ type: "garbage", rows: n });
      return false;
    },
    check: state => (remaining(state) === 0 ? { result: "clear" } : null),
    hudLines: state => ({ label: t("남은 쓰레기"), value: String(remaining(state)) }),
    hudTime: elapsed,
    summary: state =>
      state.over === "clear"
        ? { title: t("완료!"), metric: formatTime(state.frame) }
        : { title: t("게임 오버"), metric: t("{n} / {goal}줄", { n: goal - remaining(state), goal }) },
    record: Object.freeze({ metric: "frames", order: "asc" }),
    formatRecord: recordTime,
    isRecordable: state => state.over === "clear",
    race: Object.freeze({
      finish: "clear",
      progress: state => {
        const dug = goal - remaining(state);
        return { value: dug, max: goal, text: t("{n} / {goal}줄", { n: dug, goal }) };
      },
    }),
  });
};

export const DIG_5 = digMode(5);
export const DIG = digMode(10);
export const DIG_18 = digMode(18);
export const DIG_100 = digMode(100);

// ---- Survival: 시간이 갈수록 쓰레기 줄이 쌓여 대기한다. 줄을 지우면 대기 중인 줄을 막고(T-spin은 두 배),
// 줄을 못 지우고 고정하면 대기 중인 줄이 한꺼번에 아래에서 올라온다. 막힐 때까지 버틴 시간이 기록. ----

export const SURVIVAL_LEVEL_FRAMES = 30 * 60;
export const SURVIVAL_MILESTONES = Object.freeze([30, 60, 120, 180].map(seconds => seconds * 60));
/** 쓰레기 한 줄이 쌓이기까지의 프레임(레벨이 오를수록 짧다) */
export const survivalInterval = level => Math.max(60, 300 - (level - 1) * 20);
/** 줄을 지웠을 때 막는 쓰레기 줄 수 */
export const survivalBlock = lockEvent => lockEvent.lines * (lockEvent.tspin === "full" ? 2 : 1);
/** @type {Mode} */
export const SURVIVAL = Object.freeze({
  id: "survival",
  hud: Object.freeze(["time", "goal", "level", "lines", "pieces", "pps"]),
  name: t("생존"),
  description: t("올라오는 쓰레기 줄 버티기 · 줄을 지우면 막아요"),
  rules: MODERN,
  setup: (state, rng) => {
    state.garbage = { pending: 0, timer: 0, hole: rng.int(10), received: 0, blocked: 0, rng };
  },
  levelFor: state => Math.min(MAX_LEVEL, 1 + Math.floor(state.frame / SURVIVAL_LEVEL_FRAMES)),
  allowsFixedGravity: true,
  gravityFor: state => guidelineGravity(Math.min(state.level, 10)),
  onFrame: (state, events) => {
    const g = state.garbage;
    g.timer += 1;
    if (g.timer < survivalInterval(state.level)) return;
    g.timer = 0;
    g.pending += 1;
    events.push({ type: "garbagePending", pending: g.pending });
  },
  onLock: (state, ev, events) => {
    const g = state.garbage;
    if (ev.lines > 0) {
      const blocked = Math.min(g.pending, survivalBlock(ev));
      g.pending -= blocked;
      g.blocked += blocked;
      if (blocked) events.push({ type: "garbageCancel", blocked, pending: g.pending });
      return false;
    }
    receiveGarbage(state, events);
    return false;
  },
  check: () => null,
  hudLines: state => ({ label: t("받을 쓰레기"), value: String(state.garbage.pending) }),
  hudTime: elapsed,
  summary: state => ({ title: t("게임 오버"), metric: formatTime(state.frame) }),
  record: Object.freeze({ metric: "frames", order: "desc" }),
  formatRecord: recordTime,
  isRecordable: state => state.stats.pieces > 0,
});

export const ENDLESS_MAX_LEVEL = 20;

/**
 * Endless: 10줄마다 레벨이 오르고 레벨 20(가이드라인 곡선의 끝, 약 20G)까지 빨라진다 → 언젠가는 막힌다.
 * 기록은 지운 줄 수.
 * @param {number} start
 * @returns {Mode}
 */
const endlessMode = start =>
  Object.freeze({
    ...startLevelFields("endless", t("무한"), start, ENDLESS_MAX_LEVEL),
    hud: Object.freeze(["time", "level", "lines", "pieces", "pps"]),
    description: start === 1 ? t("10줄마다 빨라지며 막힐 때까지") : t("레벨 {n}에서 시작 · 막힐 때까지", { n: start }),
    rules: MODERN,
    check: () => null,
    hudLines: state => ({ label: t("줄"), value: String(state.stats.lines) }),
    hudTime: elapsed,
    summary: state => ({ title: t("게임 오버"), metric: t("{n}줄", { n: state.stats.lines }) }),
    record: Object.freeze({ metric: "lines", order: "desc" }),
    formatRecord: recordLines,
    isRecordable: state => state.stats.lines > 0,
    allowsFixedGravity: true,
    gravityFor: state => guidelineGravity(state.level),
  });

const ENDLESS_MODES = Object.freeze(START_LEVELS.map(endlessMode));
export const ENDLESS = ENDLESS_MODES[0];

export const MODES = Object.freeze([
  SPRINT_20,
  SPRINT_40,
  SPRINT_100,
  ...MARATHON_MODES,
  BURST,
  ULTRA,
  MASTER,
  DIG_5,
  DIG,
  DIG_18,
  DIG_100,
  SURVIVAL,
  ...ENDLESS_MODES,
  COMBO,
  TSD,
  PC_STREAK,
  VANISH,
  RELAXED,
]);
/** 기록표가 있는 모드(기록 화면의 모드 고르기) */
export const RECORD_MODES = Object.freeze(MODES.filter(m => !m.persistentBoard));
/** 분량(마라톤·무한은 시작 레벨)을 고르는 모드 묶음(첫 화면은 묶음마다 한 줄). 적은 순서가 선택 목록의 순서다 */
export const AMOUNT_FAMILIES = Object.freeze({
  sprint: Object.freeze([SPRINT_20, SPRINT_40, SPRINT_100]),
  dig: Object.freeze([DIG_5, DIG, DIG_18, DIG_100]),
  marathon: MARATHON_MODES,
  endless: ENDLESS_MODES,
});
/** 고른 적이 없을 때의 분량 */
export const AMOUNT_DEFAULTS = Object.freeze({
  sprint: SPRINT_40,
  dig: DIG,
  marathon: MARATHON,
  endless: ENDLESS,
});
/** "내 기록과 달리기"를 할 수 있는 모드 */
export const RACE_MODES = Object.freeze(MODES.filter(m => m.race));
export const findMode = id =>
  MODES.find(m => m.id === id) ?? findPractice(id) ?? findVersus(id) ?? findMelee(id) ?? SPRINT_40;
