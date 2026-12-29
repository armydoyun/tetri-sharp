// 몰아 지우기를 실제 입력으로 두는 도우미: 빈 판에서 놓을 자리를 골라(줄을 많이, 구멍·높이는 적게) 게이지를 채우고
// 발동해 줄을 모은다. 동작 형식은 challenge-play.mjs와 같아 브라우저 시험이 같은 키로 똑같은 판을 만든다.
import { BTN } from "../../js/core/engine.js";
import { get } from "../../js/core/board.js";
import { BURST } from "../../js/modes/index.js";
import { BURST_GAUGE } from "../../js/modes/burst.js";
import { SEED, play, startGame } from "./challenge-play.mjs";

/** 지금 피스를 둘 곳 후보: 회전 → 옆으로 → 하드 드롭 */
const candidates = () => {
  const out = [];
  for (const rot of [[], [[BTN.CW, 1]], [[BTN.R180, 1]], [[BTN.CCW, 1]]])
    for (let dx = -5; dx <= 5; dx++)
      out.push([
        ...rot,
        ...Array.from({ length: Math.abs(dx) }, () => [dx < 0 ? BTN.LEFT : BTN.RIGHT, 1]),
        [BTN.HARD, 1],
      ]);
  return out;
};

const clone = (game, seed) => {
  const next = startGame(BURST, seed);
  next.restore(game.snapshot());
  next.state.burst = { ...game.state.burst };
  return next;
};

/** 낮고 평평하고 구멍 없는 판일수록 크다. 모은 줄(바닥의 꽉 찬 줄)은 빼고 본다 */
const value = ({ state }) => {
  const { board, burst, stats } = state;
  const floor = board.height - burst.rows;
  const heights = [];
  let holes = 0;
  for (let x = 0; x < board.width; x++) {
    let top = floor;
    for (let y = floor - 1; y >= 0; y--) if (get(board, x, y)) top = y;
    for (let y = top; y < floor; y++) if (!get(board, x, y)) holes += 1;
    heights.push(floor - top);
  }
  const height = heights.reduce((a, b) => a + b, 0);
  const bumps = heights.slice(1).reduce((a, h, i) => a + Math.abs(h - heights[i]), 0);
  return 3 * (stats.lines + burst.rows) - 4 * holes - 0.5 * height - 0.2 * bumps - 2 * Math.max(...heights);
};

/** 다음 피스를 놓을 동작 */
const best = (game, seed) => {
  let pick = null;
  let score = -Infinity;
  for (const moves of candidates()) {
    const next = play(clone(game, seed), moves);
    const v = next.state.over ? -Infinity : value(next);
    if (v > score) [pick, score] = [moves, v];
  }
  return pick;
};

/**
 * @returns {{ game: any, charge: number[][], stack: number[][] }}
 *   charge: 게이지를 채우는 동작, stack: 발동한 뒤 줄을 모으는 동작(발동이 끝나기 전에 멈춘다).
 *   game은 시작 → 빈 프레임 1 → charge까지 둔 판(발동 전)
 */
export const planBurst = (seed = SEED) => {
  const game = startGame(BURST, seed);
  game.step();
  const charge = [];
  while (game.state.burst.gauge < BURST_GAUGE) {
    const moves = best(game, seed);
    play(game, moves);
    charge.push(...moves);
  }
  const running = clone(game, seed);
  play(running, [[BTN.BURST, 1]]);
  const stack = [];
  while (running.state.burst.rows < 6 && running.state.burst.left > 120) {
    const moves = best(running, seed);
    play(running, moves);
    stack.push(...moves);
  }
  return { game, charge, stack };
};
