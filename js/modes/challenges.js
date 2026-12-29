// 도전 모드: 한 번 끊기면 끝나는 콤보 레이스(가운데 4칸 우물)·TSD 도전(T-spin 더블만)·퍼펙트 클리어 연속과,
// 고정한 블록이 안 보이게 되는 사라지는 블록. 앞의 셋은 중력이 규칙의 값 그대로고 점수는 "몇 번 이었는가"다.
// 랭크·업적은 없다(비교할 근거가 없다).
import { set } from "../core/board.js";
import { GARBAGE } from "../core/pieces.js";
import { MODERN } from "../rules/presets.js";
import { spinMask, T_SPIN } from "../rules/spins.js";
import { t } from "../i18n/index.js";
import { elapsed, guidelineGravity, levelByLines } from "./mode-common.js";

/** 우물의 첫 열과 마지막 열(10칸 판의 가운데 4칸) */
export const WELL = Object.freeze([3, 6]);
/** 첫 줄을 지우기 전에 그냥 놓아도 되는 피스 수. O처럼 첫 모양을 메울 수 없는 피스가 먼저 나와도 시작할 수 있게 */
export const COMBO_FREE_PIECES = 2;

/** 우물 바깥을 벽(쓰레기 색)으로 채운다. 줄이 지워져 위에 빈 줄이 생길 때마다 다시 부른다 */
const fillWalls = board => {
  for (let y = 0; y < board.height; y++)
    for (let x = 0; x < board.width; x++) if (x < WELL[0] || x > WELL[1]) set(board, x, y, GARBAGE);
};

/** 화면에 보이는 콤보 수(두 번째 연속 삭제가 1콤보 — 판 위 "1 COMBO" 표시와 같다) */
const comboOf = state => Math.max(0, state.challenge.count - 1);

const gameOverTitle = (state, broken) => (state.over === broken ? t("도전 끝") : t("게임 오버"));

/** @type {import("./index.js").Mode} */
export const COMBO = Object.freeze({
  id: "combo",
  challenge: true,
  hud: Object.freeze(["time", "lines", "pieces", "pps"]),
  name: t("콤보 레이스"),
  description: t("4칸 우물에서 콤보 잇기 · 끊기면 끝"),
  objective: t("첫 줄은 세 번째 피스까지. 그 뒤로는 피스마다 지워야 해요."),
  rules: MODERN,
  setup: (state, rng) => {
    state.challenge = { count: 0, free: 0, broken: false };
    fillWalls(state.board);
    // 맨 아랫줄에 세 칸: 빈칸 하나의 자리만 시드마다 다르다
    const hole = WELL[0] + rng.int(4);
    for (let x = WELL[0]; x <= WELL[1]; x++) if (x !== hole) set(state.board, x, state.board.height - 1, GARBAGE);
    // 그리는 쪽이 벽을 "위까지 찬 판"으로 보지 않게
    state.well = WELL;
  },
  onLock: (state, ev) => {
    const c = state.challenge;
    if (ev.lines > 0) {
      c.count += 1;
      fillWalls(state.board);
    } else if (c.count > 0 || (c.free += 1) > COMBO_FREE_PIECES) c.broken = true;
    return false;
  },
  check: state => (state.challenge.broken ? { result: "comboBreak" } : null),
  hudLines: state => ({ label: t("콤보"), value: String(comboOf(state)) }),
  hudTime: elapsed,
  summary: state => ({
    title: gameOverTitle(state, "comboBreak"),
    metric: t("{n}콤보", { n: comboOf(state) }),
    detail:
      state.over !== "comboBreak"
        ? ""
        : state.challenge.count
          ? t("줄을 지우지 못해 콤보가 끊겼어요.")
          : t("세 번째 피스까지 첫 줄을 지우지 못했어요."),
  }),
  record: Object.freeze({ metric: "combo", order: "desc" }),
  entryFields: state => ({ combo: comboOf(state) }),
  formatRecord: e => t("{n}콤보", { n: e.combo ?? 0 }),
  isRecordable: state => comboOf(state) > 0,
});

/** @type {import("./index.js").Mode} */
export const TSD = Object.freeze({
  id: "tsd",
  challenge: true,
  hud: Object.freeze(["time", "lines", "pieces", "pps"]),
  name: t("TSD 도전"),
  description: t("T-spin 더블만 지우기 · 다른 줄 삭제면 끝"),
  objective: t("줄은 T-spin 더블로만 지워요. 다른 삭제가 나오면 끝."),
  rules: MODERN,
  /** T-spin을 판정하지 않는 규칙에서는 TSD를 만들 수 없다 → 모던 규칙으로 한다(기록도 모던 칸) */
  rulesFor: rules => (spinMask(rules) & T_SPIN ? rules : MODERN),
  setup: state => {
    state.challenge = { count: 0, broken: false };
  },
  onLock: (state, ev) => {
    if (ev.lines === 0) return false;
    if (ev.piece === "T" && ev.tspin === "full" && ev.lines === 2) state.challenge.count += 1;
    else state.challenge.broken = true;
    return false;
  },
  check: state => (state.challenge.broken ? { result: "tsdBreak" } : null),
  hudLines: state => ({ label: "TSD", value: String(state.challenge.count) }),
  hudTime: elapsed,
  summary: state => ({
    title: gameOverTitle(state, "tsdBreak"),
    metric: t("TSD {n}번", { n: state.challenge.count }),
    detail: state.over === "tsdBreak" ? t("T-spin 더블이 아닌 줄 삭제가 나왔어요.") : "",
  }),
  record: Object.freeze({ metric: "tsd", order: "desc" }),
  entryFields: state => ({ tsd: state.challenge.count }),
  formatRecord: e => t("TSD {n}번", { n: e.tsd ?? 0 }),
  isRecordable: state => state.challenge.count > 0,
});

/** 퍼펙트 클리어 한 번에 쓸 수 있는 높이(줄). 4줄 = 40칸 = 피스 10개라, 이 높이 안에서는 10개를 넘길 수 없다 */
export const PC_ROWS = 4;

/** 쌓인 블록의 높이(바닥에서부터 줄 수) */
const stackHeight = board => {
  const first = board.cells.findIndex(v => v !== 0);
  return first < 0 ? 0 : board.height - Math.floor(first / board.width);
};

/** @type {import("./index.js").Mode} */
export const PC_STREAK = Object.freeze({
  id: "pcstreak",
  challenge: true,
  hud: Object.freeze(["time", "lines", "pieces", "pps"]),
  name: t("퍼펙트 클리어 연속"),
  description: t("4줄 안에서 판 비우기를 이어 가기"),
  objective: t("점선 아래 칸만 써서 판을 비워요. 점선을 넘으면 끝."),
  rules: MODERN,
  setup: state => {
    state.challenge = { count: 0, cleared: 0, broken: false };
    state.limitRows = PC_ROWS;
  },
  onLock: (state, ev) => {
    const c = state.challenge;
    if (ev.perfect) {
      c.count += 1;
      c.cleared = 0;
    } else {
      // 지운 줄도 4줄 칸을 쓴 것이다 → 남은 높이가 그만큼 준다
      c.cleared += ev.lines;
      if (stackHeight(state.board) > PC_ROWS - c.cleared) c.broken = true;
    }
    state.limitRows = Math.max(0, PC_ROWS - c.cleared);
    return false;
  },
  check: state => (state.challenge.broken ? { result: "pcBreak" } : null),
  hudLines: state => ({ label: "PC", value: String(state.challenge.count) }),
  hudTime: elapsed,
  summary: state => ({
    title: gameOverTitle(state, "pcBreak"),
    metric: t("PC {n}번", { n: state.challenge.count }),
    detail: state.over === "pcBreak" ? t("블록이 점선을 넘어 4줄 안에서 비울 수 없게 됐어요.") : "",
  }),
  record: Object.freeze({ metric: "pc", order: "desc" }),
  entryFields: state => ({ pc: state.challenge.count }),
  formatRecord: e => t("PC {n}번", { n: e.pc ?? 0 }),
  isRecordable: state => state.challenge.count > 0,
});

/**
 * 사라지는 블록: 고정한 블록이 잠깐 보인 뒤 안 보이게 된다(판에는 그대로 있다). 여기서는 칸마다 고정한 프레임만 적고,
 * 흐리게 그리는 일은 render/vanish.js가 한다. 중력은 마라톤과 같고 막힐 때까지 지운 줄 수가 기록이다.
 * @type {import("./index.js").Mode}
 */
export const VANISH = Object.freeze({
  id: "vanish",
  hud: Object.freeze(["time", "level", "lines", "pieces", "pps"]),
  name: t("사라지는 블록"),
  description: t("고정한 블록이 안 보여요 · 막힐 때까지"),
  objective: t("고정한 블록은 1.5초 뒤 안 보여요. 자리를 기억해요."),
  rules: MODERN,
  setup: state => {
    state.vanish = { lockedAt: new Int32Array(state.board.cells.length) };
  },
  onLock: (state, ev) => {
    const { width } = state.board;
    const { lockedAt } = state.vanish;
    for (const [x, y] of ev.cells) lockedAt[y * width + x] = state.frame;
    // 지운 줄 위의 고정 시각도 판(core/board.js clearLines)과 같은 순서로 한 칸씩 내린다
    for (const row of ev.rows) {
      lockedAt.copyWithin(width, 0, row * width);
      lockedAt.fill(0, 0, width);
    }
    return false;
  },
  check: () => null,
  levelFor: levelByLines,
  allowsFixedGravity: true,
  gravityFor: state => guidelineGravity(state.level),
  hudLines: state => ({ label: t("줄"), value: String(state.stats.lines) }),
  hudTime: elapsed,
  summary: state => ({ title: t("게임 오버"), metric: t("{n}줄", { n: state.stats.lines }) }),
  record: Object.freeze({ metric: "lines", order: "desc" }),
  formatRecord: e => t("{n}줄", { n: e.lines }),
  isRecordable: state => state.stats.lines > 0,
});
