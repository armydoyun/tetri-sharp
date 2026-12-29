// 몰아 지우기: 마라톤과 같은 판(150줄·레벨 중력·점수)에, 지운 줄로 채운 게이지를 써서 잠깐 시간을 멈추는 발동이 있다.
// 발동 중에는 중력이 멈추고 꽉 찬 줄은 바닥에 모였다가, 시간이 끝나거나 막히면 한꺼번에 지워지며 크게 점수를 준다.
// 판에 손대는 일은 core(sinkLines·dropBottom)와 엔진의 훅(onBurst·frozen·keptRows·onBlocked·onFrame)으로 한다.
import { dropBottom, get } from "../core/board.js";
import { MODERN } from "../rules/presets.js";
import { formatScore } from "./format.js";
import { t } from "../i18n/index.js";
import { elapsed, guidelineGravity, levelByLines } from "./mode-common.js";

/** 게이지를 가득 채우는 줄 수 */
export const BURST_GAUGE = 8;
/** 발동 길이(프레임) = 10초 */
export const BURST_FRAMES = 10 * 60;
const GOAL = 150;

/** 모은 줄을 한꺼번에 지울 때의 점수. 한 줄이면 싱글(100×레벨)과 같고, 모은 수의 제곱에 가깝게 커진다 */
export const burstPoints = (lines, level) => 50 * lines * (lines + 1) * level;

const active = state => state.burst.left > 0;

/** 발동을 끝내며 모은 줄을 지운다. @returns {number} 지운 줄 수 */
const release = (state, events) => {
  const b = state.burst;
  const lines = b.rows;
  b.left = 0;
  b.rows = 0;
  const { board } = state;
  const rows = Array.from({ length: lines }, (_, i) => board.height - lines + i);
  const clearedCells = rows.map(y => Uint8Array.from({ length: board.width }, (_, x) => get(board, x, y)));
  const points = burstPoints(lines, state.level);
  if (lines) {
    dropBottom(board, lines);
    state.score += points;
    state.stats.lines += lines;
    const level = levelByLines(state);
    // 알림은 마지막 것이 보인다: 레벨업보다 몰아 지우기 결과를 남긴다
    if (level > state.level) events.push({ type: "levelUp", level });
    state.level = level;
  }
  events.push({ type: "burstEnd", lines, points, rows, clearedCells });
  return lines;
};

/** @type {import("./index.js").Mode} */
export const BURST = Object.freeze({
  id: "burst",
  burst: true,
  hud: Object.freeze(["time", "score", "level", "lines", "pieces", "pps"]),
  name: t("몰아 지우기"),
  description: t("시간을 멈추고 줄을 모아 한 번에"),
  objective: t("8줄을 지우면 발동할 수 있어요."),
  rules: MODERN,
  goal: GOAL,
  setup: state => {
    // gauge: 지운 줄(가득 = BURST_GAUGE), left: 발동 남은 프레임, rows: 바닥에 모은 줄
    state.burst = { gauge: 0, left: 0, rows: 0 };
  },
  onBurst: (state, events) => {
    const b = state.burst;
    if (b.left > 0 || b.gauge < BURST_GAUGE) return;
    b.gauge = 0;
    b.left = BURST_FRAMES;
    events.push({ type: "burstStart" });
  },
  frozen: active,
  keptRows: state => (active(state) ? state.burst.rows : null),
  onLock: (state, ev) => {
    const b = state.burst;
    if (!active(state)) b.gauge = Math.min(BURST_GAUGE, b.gauge + ev.lines);
    else if (ev.stacked) {
      b.rows += ev.stacked;
      ev.kept = b.rows;
    }
    return false;
  },
  onFrame: (state, events) => {
    if (!active(state) || --state.burst.left > 0) return 0;
    return release(state, events);
  },
  // 막히면 그 자리에서 끝낸다. 지운 줄이 있으면 판이 이어질 수 있다(다시 막히면 게임 오버)
  onBlocked: (state, events) => active(state) && release(state, events) > 0,
  check: state => (state.stats.lines >= GOAL ? { result: "clear" } : null),
  levelFor: levelByLines,
  allowsFixedGravity: true,
  gravityFor: state => guidelineGravity(state.level),
  hudLines: state => ({ label: t("줄"), value: `${state.stats.lines}/${GOAL}` }),
  hudTime: elapsed,
  summary: state => ({
    title: state.over === "clear" ? t("완료!") : t("게임 오버"),
    metric: t("{n}점", { n: formatScore(state.score) }),
  }),
  record: Object.freeze({ metric: "score", order: "desc" }),
  formatRecord: e => t("{n}점", { n: formatScore(e.score ?? 0) }),
  isRecordable: state => state.score > 0,
});
