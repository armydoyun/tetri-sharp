// 시간차 단계 분석기: 모든 기록·현재 배치를 하드 드롭으로 시험해 가장 빠른 해법 턴과 해법 수를 센다.
// 단계를 만들거나 고칠 때 "첫 턴만으로 풀리지 않는가", "해법이 너무 많거나 없지 않은가"를 확인한다.
//   node tools/time-shift-analyze.mjs        공식 단계 전체를 둘째 턴까지 분석한다(3수 이상 단계는 "없음"이 정상)
import { HEIGHT, VISIBLE_ROWS, WIDTH, createBoard, collides, set } from "../js/core/board.js";
import { GARBAGE, PIECES } from "../js/core/pieces.js";
import { TIME_SHIFT_STAGES, simulateTimeShiftTurn, timeShiftTurns } from "../js/modes/time-shift.js";
import { createRng } from "../js/core/rng.js";
import srs from "../js/rules/rotation/srs.js";

const SPAWN_Y = HEIGHT - VISIBLE_ROWS - 1;

/** 스폰 높이에서 회전·좌우 이동만으로 고를 수 있는 자세. 같은 모양이 같은 칸에 놓이면 하나로 센다. */
const placements = type => {
  const spawnX = Math.floor((WIDTH - PIECES[type].size) / 2);
  const empty = createBoard();
  const seen = new Set();
  const out = [];
  for (const rot of [0, 1, 2, 3]) {
    const shape = srs.cells(type, rot);
    for (let x = -3; x < WIDTH; x++) {
      if (collides(empty, shape, x, SPAWN_Y)) continue;
      const key = shape
        .map(([cx, cy]) => `${x + cx},${cy}`)
        .sort()
        .join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ type, x, rot, shift: x - spawnX });
    }
  }
  return out;
};

const startBoard = stage => {
  const board = createBoard();
  for (const [row, pattern] of stage.board.entries())
    for (let x = 0; x < WIDTH; x++) if (pattern[x] === "#") set(board, x, HEIGHT - stage.board.length + row, GARBAGE);
  return board;
};

/**
 * @param {import("../js/modes/time-shift.js").TIME_SHIFT_STAGES[number]} stage
 * @returns {{ firstTurn: number | null, solutions: number, tried: number, example: any, pastChoices: number[][] }}
 *   maxDepth까지만 찾는다(턴마다 조합이 수백 배로 늘어난다).
 *   firstTurn: 목표를 처음 이룰 수 있는 턴, solutions·tried: 그 턴까지 끝나는 기록·현재 배치 조합 중 해법 수와 전체 수
 *   pastChoices: 턴마다 [해법에 쓰이는 기록 자세 수, 전체 자세 수]. 둘이 같으면 그 기록은 아무렇게나 해도 되는 채우기 수다
 */
export const analyzeTimeShiftStage = (stage, maxDepth = 3) => {
  const turns = Math.min(timeShiftTurns(stage), maxDepth);
  const record = stage.recording.map(placements);
  const play = stage.playing.map(placements);
  for (let depth = 1; depth <= turns; depth++) {
    let solutions = 0;
    let tried = 0;
    let example = null;
    const used = record.slice(0, depth).map(() => new Set());
    const walk = (turn, board, presentRows, path) => {
      for (const past of record[turn - 1]) {
        for (const current of play[turn - 1]) {
          const active = { ...current, y: SPAWN_Y };
          const result = simulateTimeShiftTurn(stage, board, active, past, turn, presentRows);
          if (!result || result.lockOut || !result.echo) {
            if (turn === depth) tried++;
            continue;
          }
          const step = [...path, { past, current }];
          if (result.echo.cleared) {
            if (turn === depth) {
              tried++;
              solutions++;
              example ??= step;
              step.forEach(({ past }, i) => used[i].add(`${past.x},${past.rot}`));
            }
            continue;
          }
          if (turn === depth) tried++;
          // 이 깊이 안에는 끝날 수 없는 판(회색 줄 걷어내기 단계): 해법을 세지 않으므로 잘라도 된다
          else if (!stage.hopeless?.(result.board, 2 * (depth - turn)))
            walk(turn + 1, result.board, result.presentRows, step);
        }
      }
    };
    walk(1, startBoard(stage), new Uint8Array(HEIGHT), []);
    const pastChoices = used.map((set, i) => [set.size, record[i].length]);
    if (solutions) return { firstTurn: depth, solutions, tried, example, pastChoices };
  }
  return { firstTurn: null, solutions: 0, tried: 0, example: null, pastChoices: [] };
};

/**
 * 기록·현재 배치를 함께 골라 목표를 이룰 수 있는 가장 이른 턴(depth 턴까지만, 없으면 null).
 * analyzeTimeShiftStage와 달리 해법을 세지 않고, 같은 판에 다시 오면 건너뛰어 4·5수 단계에서도 끝난다.
 * "마지막 턴 전에는 끝날 수 없다"를 확인할 때 쓴다: earliestFinish(stage, turns - 1) === null
 * @param {import("../js/modes/time-shift.js").TIME_SHIFT_STAGES[number]} stage @param {number} depth
 * @returns {number | null}
 */
export const earliestFinish = (stage, depth) => {
  const record = stage.recording.map(placements);
  const play = stage.playing.map(placements);
  const seen = new Set();
  const walk = (board, presentRows, turn) => {
    for (const past of record[turn - 1]) {
      for (const current of play[turn - 1]) {
        const result = simulateTimeShiftTurn(stage, board, { ...current, y: SPAWN_Y }, past, turn, presentRows);
        if (!result || result.lockOut || !result.echo) continue;
        if (result.echo.cleared) return turn;
        if (turn === depth || stage.hopeless?.(result.board, 2 * (depth - turn))) continue;
        const key = `${turn}:${result.board.cells.join("")}:${result.presentRows.join("")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const found = walk(result.board, result.presentRows, turn + 1);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(startBoard(stage), new Uint8Array(HEIGHT), 1);
};

/**
 * 아무렇게나 기록했을 때 두 번째 플레이에서 풀 길이 남는 비율. 두 번째 플레이는 점선 예고가 도와주므로
 * 체감 난이도는 주로 이 값이 정한다. 입문 단계는 높고, 뒤 단계로 갈수록 낮아야 한다.
 * 2수 단계는 모든 기록을 따지고, 그보다 긴 단계는 정해진 씨앗으로 samples개를 뽑아 추정한다.
 * @param {import("../js/modes/time-shift.js").TIME_SHIFT_STAGES[number]} stage
 */
export const recordSolvableRate = (stage, samples = 600) => {
  const turns = timeShiftTurns(stage);
  const record = stage.recording.map(placements);
  const play = stage.playing.map(placements);
  const board = startBoard(stage);
  /** 기록 past로 두 번째 플레이를 풀 수 있는가(같은 판·턴은 다시 찾지 않는다) */
  const solvable = past => {
    const seen = new Set();
    const solve = (now, presentRows, turn) =>
      play[turn - 1].some(current => {
        const result = simulateTimeShiftTurn(stage, now, { ...current, y: SPAWN_Y }, past[turn - 1], turn, presentRows);
        if (!result || result.lockOut || !result.echo) return false;
        if (result.echo.cleared) return true;
        if (turn === turns) return false;
        if (stage.hopeless?.(result.board, 2 * (turns - turn))) return false;
        const key = `${turn}:${result.board.cells.join("")}:${result.presentRows.join("")}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return solve(result.board, result.presentRows, turn + 1);
      });
    return solve(board, new Uint8Array(HEIGHT), 1);
  };
  if (turns === 2) {
    let count = 0;
    for (const first of record[0]) for (const second of record[1]) if (solvable([first, second])) count++;
    return count / (record[0].length * record[1].length);
  }
  const rng = createRng(0x7173);
  let count = 0;
  for (let i = 0; i < samples; i++) if (solvable(record.map(list => list[rng.int(list.length)]))) count++;
  return count / samples;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const stage of TIME_SHIFT_STAGES) {
    const { firstTurn, solutions, tried, example, pastChoices } = analyzeTimeShiftStage(stage, 2);
    const steps = example?.map(
      ({ past, current }) => `과거 ${past.x}/${past.rot} 현재 ${current.shift}/${current.rot}`
    );
    console.log(
      `${stage.id} v${stage.version}: ${timeShiftTurns(stage)}턴 · 첫 해법 ${firstTurn ? `${firstTurn}턴` : "2턴까지 없음"} · ` +
        `${solutions} / ${tried}${timeShiftTurns(stage) <= 3 || stage.hopeless ? ` · 풀 수 있는 기록 ${(recordSolvableRate(stage) * 100).toFixed(1)}%` : ""} · 기록 자세 ${pastChoices.map(([n, all]) => `${n}/${all}`).join(", ")}${steps ? ` · 예: ${steps.join(" → ")}` : ""}`
    );
  }
}
