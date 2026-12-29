// 퍼즐 풀이 탐색: 지금 판과 남은 피스로 목표를 이루는 길을 찾는다("첫 수 보기", 퍼즐 만들기의 자동 확인).
// 엔진과 같은 회전 시스템·벽 차기·T-spin 판정으로 찾는다(단위 테스트가 모든 단계에서 길을 찾는지 확인한다).
// 만든 퍼즐의 규칙도 따른다: 홀드(바꿔 넣기·목록이 끝나면 홀드한 피스가 나온다), 20G(늘 바닥, 나올 때 미리 회전),
// T-spin 판정 없음, 지운 줄 합계(N줄 지우기).
// DOM·i18n 없이 돈다 — Worker(js/workers/solver.js)에도 그대로 들어간다.
import { HEIGHT, WIDTH, clearLines, collides, get, inBounds, isEmpty, place } from "../core/board.js";
import { PIECES } from "../core/pieces.js";
import { detectSpin, movedByRotation, spinKicks } from "../core/spins.js";
import { ROTATIONS } from "../rules/rotation/index.js";
import { spinBit, spinMask, T_SPIN } from "../rules/spins.js";
import { goalOf, puzzleCombo } from "./puzzle-goals.js";

/** 한 번 찾을 때 살펴볼 최대 상태 수(오래 멈추지 않게) */
const BUDGET = 1500000;

/**
 * 탐색 설정(퍼즐의 규칙에서 온다). 모두 비우면 기본 퍼즐과 같다(Modern, 홀드 없음, 중력 없음).
 * - sonic: 20G — 움직일 때마다 바닥까지
 * - irs: 20G에서 나올 때 미리 돌린 채로 나올 수 있다(첫 수는 이미 나온 피스라 쓰지 않는다)
 * - lockNone: 고정 지연 없음 — 20G면 나오자마자 그 자리에 고정
 * - tspin, spinPieces: 미노별 스핀 설정
 * - hold: 홀드를 쓸 수 있다
 * - ceilingRows: 아래에서 이 줄 수까지만 놓아 본다(없으면 처음 판의 높이 — 기본 퍼즐)
 * - looseRows: 처음 판의 높이 안에서 먼저 찾고, 못 찾으면 이 줄 수까지 넓혀 다시 찾는다(빠르게 찾되 "못 풀어요"는 넓게 찾아 본 뒤에만)
 * @typedef {{ sonic?: boolean, irs?: boolean, lockNone?: boolean, tspin?: "threeCorner" | "none", spinPieces?: number, hold?: boolean, allow180?: boolean, ceilingRows?: number, looseRows?: number, perfectClear?: boolean }} SearchOptions
 */

// 탐색은 오늘의 퍼즐 생성에서 가장 자주 도는 곳이라, 상태를 숫자 하나로 적고 충돌은 줄마다의 비트로 본다.
// 상태 번호: y(64) × x(16) × 회전(4) × 마지막 동작(32: 이동·내리기 0, 돌려서 모양이 바뀜 1, 그 밖의 회전 2 + 킥 번호)
const OFFSET = 4;
const STATE_COUNT = 64 * 16 * 4 * 32;
/** 이번 탐색에서 본 상태. 탐색마다 번호(visit)를 올려 다시 쓴다(지우지 않는다). reachable은 안에서 자신을 부르지 않는다. */
const seen = new Uint32Array(STATE_COUNT);
let visit = 0;

const stateKey = (x, y, rot, code) => (((y + OFFSET) * 16 + x + OFFSET) * 4 + rot) * 32 + code;
/** 마지막 동작의 번호(상태 번호의 마지막 자리) */
const actionCode = (last, kick, spinMoved) => (last === "rotate" ? (spinMoved ? 1 : 2 + kick) : 0);

/** 고정 자리를 가르는 스핀 번호(상태 번호의 마지막 자리에 쓴다) */
const SPIN_CODE = { none: 0, mini: 1, full: 2, I: 3, J: 4, L: 5, O: 6, S: 7, T: 8, Z: 9 };

/** 모양의 테두리와 줄마다의 비트(왼쪽 끝 minX 기준) */
const shapes = new WeakMap();
const shapeOf = cells => {
  let shape = shapes.get(cells);
  if (shape) return shape;
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const masks = Array(Math.max(...ys) - minY + 1).fill(0);
  for (const [x, y] of cells) masks[y - minY] |= 1 << (x - minX);
  shape = { minX, maxX: Math.max(...xs), minY, maxY: Math.max(...ys), masks };
  shapes.set(cells, shape);
  return shape;
};

/**
 * 피스 하나로 닿을 수 있는 고정 자리(이동·한 칸 내리기·회전, 엔진과 같은 벽 차기).
 * @param {{ cells: Uint8Array, width: number, height: number }} board
 * @param {any} rotation  js/rules/rotation 의 회전 시스템
 * @param {string} type
 * @param {Array<{ x: number, y: number, rot: number, first?: string, lastAction?: string, kick?: number, spinMoved?: boolean }>} starts
 * @param {{ half?: boolean, withPath?: boolean, budget?: { left: number }, sonic?: boolean, lockNone?: boolean, spins?: number, minY?: number }} [options]
 */
export const reachable = (
  board,
  rotation,
  type,
  starts,
  {
    half = false,
    withPath = false,
    budget = { left: BUDGET },
    sonic = false,
    lockNone = false,
    spins = T_SPIN,
    minY = -Infinity,
  } = {}
) => {
  const { width, height } = board;
  const rows = new Int32Array(height);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) if (board.cells[i] !== 0) rows[y] |= 1 << x;
  const rotations = [0, 1, 2, 3].map(rot => shapeOf(rotation.cells(type, rot)));
  const fits = (x, y, rot) => {
    const { minX, maxX, minY: low, maxY, masks } = rotations[rot];
    if (x + minX < 0 || x + maxX >= width || y + low < 0 || y + maxY >= height) return false;
    for (let i = 0; i < masks.length; i++) if (rows[y + low + i] & (masks[i] << (x + minX))) return false;
    return true;
  };
  const piece = /** @type {import("../core/pieces.js").PieceType} */ (type);
  const canSpin = type !== "T" && spins & spinBit(piece);
  visit++;
  const queue = [];
  const turns = half ? [1, 3, 2] : [1, 3];
  // 지금 돌리는 상태의 원점. 막힘 판정 함수는 상태마다 만들지 않는다
  let originX = 0;
  let originY = 0;
  const blocked = (cx, cy) =>
    !inBounds(board, originX + cx, originY + cy) || get(board, originX + cx, originY + cy) !== 0;
  /**
   * 상태를 처음 봤으면 줄에 세운다. 이미 본 상태는 객체를 만들기 전에 거른다.
   * 20G면 먼저 바닥까지 떨어뜨린다(떨어졌으면 마지막 동작은 내려가기). parent·action은 시작에서 온 길(withPath일 때만)
   */
  const enqueue = (x, y, rot, last, kick, spinMoved, parent, action) => {
    if (sonic) {
      const from = y;
      while (fits(x, y + 1, rot)) y++;
      if (y !== from) last = "drop";
    }
    const k = stateKey(x, y, rot, actionCode(last, kick, spinMoved));
    if (seen[k] === visit) return;
    seen[k] = visit;
    queue.push({ x, y, rot, last, kick, spinMoved, parent, action });
  };
  for (const s of starts)
    enqueue(s.x, s.y, s.rot, s.lastAction ?? null, s.kick ?? 0, s.spinMoved, null, s.first ?? null);
  /** 시작에서 그 상태까지 누를 순서 */
  const pathTo = target => {
    const steps = [];
    for (let s = target; s; s = s.parent) if (s.action) steps.push(s.action);
    return steps.reverse();
  };
  /** @type {Map<number, any>} 고정 자리마다 하나(자리 · 스핀) */
  const out = new Map();
  for (let i = 0; i < queue.length && budget.left > 0; i++, budget.left--) {
    const s = queue[i];
    const from = withPath ? s : null;
    if (!fits(s.x, s.y + 1, s.rot)) {
      // 스핀은 돌린 직후에만 붙는다
      const spin =
        s.last === "rotate"
          ? detectSpin(
              board,
              rotation,
              { type: piece, x: s.x, y: s.y, rot: s.rot, lastAction: s.last, kick: s.kick, spinMoved: s.spinMoved },
              spins
            )
          : null;
      const tspin = spin ? spin.tspin : "none";
      const spinPiece = spin?.spinPiece;
      const k = stateKey(s.x, s.y, s.rot, SPIN_CODE[spinPiece ?? tspin]);
      const { x, y, rot, last, kick, spinMoved, parent, action } = s;
      const found = { x, y, rot, last, kick, spinMoved, parent, action, tspin, spinPiece };
      // 같은 자리에 가는 길이 여럿이면(이동 뒤 내리기 · 내린 뒤 회전 등) 누를 것이 적은 길을 남긴다(첫 수 보기 안내가 짧게)
      if (!out.has(k) || (withPath && pressCost(pathTo(found)) < pressCost(pathTo(out.get(k))))) out.set(k, found);
      // 20G에 고정 지연이 없으면 바닥에 닿는 순간 고정된다: 더 움직일 수 없다
      if (sonic && lockNone) continue;
    }
    for (const dx of [-1, 1])
      if (s.y >= minY && fits(s.x + dx, s.y, s.rot))
        enqueue(s.x + dx, s.y, s.rot, "move", s.kick, s.spinMoved, from, withPath ? (dx < 0 ? "L" : "R") : null);
    if (!sonic && s.y + 1 >= minY && fits(s.x, s.y + 1, s.rot))
      enqueue(s.x, s.y + 1, s.rot, "drop", s.kick, s.spinMoved, from, withPath ? "D" : null);
    originX = s.x;
    originY = s.y;
    for (const d of turns) {
      const to = (s.rot + d) % 4;
      const kicks =
        type === "O" && canSpin
          ? spinKicks(board, rotation, { type: piece, x: s.x, y: s.y, rot: s.rot }, to, spins, blocked)
          : rotation.kicks(type, s.rot, to, blocked);
      for (let k = 0; k < kicks.length; k++) {
        const [dx, dy] = kicks[k];
        if (fits(s.x + dx, s.y + dy, to)) {
          if (s.y + dy >= minY)
            enqueue(
              s.x + dx,
              s.y + dy,
              to,
              "rotate",
              type === "O" && dx ? 1 : k,
              canSpin ? movedByRotation(rotation, type, s.rot, to, dx, dy) : s.spinMoved,
              from,
              withPath ? (d === 1 ? "CW" : d === 3 ? "CCW" : "180") : null
            );
          break;
        }
      }
    }
  }
  return { placements: [...out.values()], pathTo };
};

/**
 * 누를 순서의 수고: 끝에 곧장 내려가는 칸은 하드 드롭 한 번이므로 그 앞까지 누르는 수가 먼저, 같으면 전체 길이
 * @param {string[]} steps
 */
const pressCost = steps => {
  let end = steps.length;
  while (end > 0 && steps[end - 1] === "D") end--;
  return end * 1000 + steps.length;
};

/**
 * 위에서 돌리고(엔진과 같은 킥), 옆으로 옮기고, 곧장 내려 target에 닿는 길. 막히면 null
 * @param {{ cells: Uint8Array, width: number, height: number }} board
 * @param {{ x: number, y: number, rot: number }} start @param {{ x: number, y: number, rot: number }} target
 */
const straightPath = (board, rotation, type, start, target, half) => {
  const fits = (x, y, rot) => !collides(board, rotation.cells(type, rot), x, y);
  let { x, y, rot } = start;
  const steps = [];
  const turn = (target.rot - rot + 4) % 4;
  const turns = turn === 0 ? [] : turn === 1 ? [1] : turn === 3 ? [3] : half ? [2] : [1, 1];
  for (const d of turns) {
    // 엔진과 같은 킥 순서로 돈다(처음 들어가는 킥)
    const to = (rot + d) % 4;
    const blocked = (cx, cy) => !inBounds(board, x + cx, y + cy) || get(board, x + cx, y + cy) !== 0;
    const kick = rotation.kicks(type, rot, to, blocked).find(([dx, dy]) => fits(x + dx, y + dy, to));
    if (!kick) return null;
    x += kick[0];
    y += kick[1];
    rot = to;
    steps.push(d === 1 ? "CW" : d === 3 ? "CCW" : "180");
  }
  while (x !== target.x) {
    const dx = Math.sign(target.x - x);
    if (!fits(x + dx, y, rot)) return null;
    x += dx;
    steps.push(dx < 0 ? "L" : "R");
  }
  while (y < target.y && fits(x, y + 1, rot)) {
    y++;
    steps.push("D");
  }
  return y === target.y && !fits(x, y + 1, rot) ? steps : null;
};

/** 처음 나올 때의 자리(엔진과 같다) */
export const spawnOf = (board, rotation, type) => {
  const size = PIECES[type].size;
  const s = { x: Math.floor((WIDTH - size) / 2), y: HEIGHT - 22, rot: rotation.spawnRotation(type) };
  if (!collides(board, rotation.cells(type, s.rot), s.x, s.y + 1)) s.y += 1;
  return s;
};

/** 선택한 고정 위치로 가는 90° 입력 경로. 위에서 바로 떨어뜨릴 수 있으면 그 경로를 쓴다. */
export const inputsForPlacement = (board, rotation, { type, cells, tspin }) => {
  const start = spawnOf(board, rotation, type);
  const id = cells
    .map(([x, y]) => y * WIDTH + x)
    .sort((a, b) => a - b)
    .join(",");
  const { placements, pathTo } = reachable(board, rotation, type, [start], { withPath: true });
  let best = null;
  for (const placement of placements) {
    if (placement.tspin !== tspin) continue;
    const position = rotation
      .cells(type, placement.rot)
      .map(([x, y]) => (y + placement.y) * WIDTH + x + placement.x)
      .sort((a, b) => a - b)
      .join(",");
    if (position !== id) continue;
    const direct = tspin === "none" && straightPath(board, rotation, type, start, placement, false);
    if (direct) return direct;
    const path = pathTo(placement);
    if (!best || pressCost(path) < pressCost(best)) best = path;
  }
  return best;
};

/**
 * 새로 나오는 피스의 시작 자리들: 보통은 나오는 자리 하나, 20G에 미리 회전이 되면 돌린 채로 나오는 자리도(엔진의 IRS와 같다)
 * @param {SearchOptions} opts
 */
const spawnStarts = (board, rotation, type, opts, half) => {
  const size = PIECES[type].size;
  const base = spawnOf(board, rotation, type);
  const starts = [base];
  if (!opts.sonic || !opts.irs) return starts;
  const x = Math.floor((WIDTH - size) / 2);
  const y = HEIGHT - 22;
  for (const d of half ? [1, 3, 2] : [1, 3]) {
    const rot = (rotation.spawnRotation(type) + d) % 4;
    if (collides(board, rotation.cells(type, rot), x, y)) continue;
    const s = { x, y, rot, first: d === 1 ? "IRS-CW" : d === 3 ? "IRS-CCW" : "IRS-180" };
    if (!collides(board, rotation.cells(type, rot), x, y + 1)) s.y += 1;
    starts.push(s);
  }
  return starts;
};

/** 판에서 가장 높이 차 있는 줄(없으면 바닥 아래) */
const topRow = board => {
  for (let y = 0; y < board.height; y++) for (let x = 0; x < board.width; x++) if (get(board, x, y)) return y;
  return board.height;
};

// 한 줄을 지울 때 각 열에서 블록 하나씩 없어진다. 남은 피스를 모두 쓸 수 없는 경우도
// 총 블록 수가 열 너비의 배수가 되는 최대 고정 횟수로 열별 상한을 구할 수 있다.
export const canClearColumns = (board, remaining) => {
  const columns = Array(WIDTH).fill(0);
  let occupied = 0;
  for (let y = topRow(board); y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!board.cells[y * WIDTH + x]) continue;
      occupied++;
      columns[x]++;
    }
  }
  const tallest = Math.max(...columns);
  for (let count = remaining; count >= 0; count--) {
    const blocks = occupied + 4 * count;
    if (blocks % WIDTH === 0) return tallest <= blocks / WIDTH;
  }
  return false;
};

/**
 * 피스 하나를 놓은 결과: 다음 판과 그 수의 사건(엔진의 onLock과 같은 모양 + 지운 줄 합계 total)
 * @param {{ cells: Uint8Array, width: number, height: number }} board
 * @param {SearchOptions} opts
 */
export const placeOn = (board, rotation, type, p, combo, total, opts) => {
  const cells = rotation.cells(type, p.rot);
  // 탐색이 자리마다 부른다: spread 대신 필드를 적는다
  const next = { width: board.width, height: board.height, cells: board.cells.slice() };
  place(next, cells, p.x, p.y, 8);
  const lines = clearLines(next).length;
  const ev = {
    lines,
    tspin: opts.tspin === "none" ? "none" : p.tspin,
    perfect: lines > 0 && isEmpty(next),
    combo: puzzleCombo(combo, lines),
    total: total + lines,
  };
  if (p.spinPiece) ev.spinPiece = p.spinPiece;
  return { next, ev, cells };
};

/** 같은 피스가 같은 칸을 차지하면 회전 입력이나 홀드 순서가 달라도 첫 배치는 같다. */
export const placementKey = ({ type, cells }) =>
  `${type}/${cells
    .map(([x, y]) => y * WIDTH + x)
    .sort((a, b) => a - b)
    .join(",")}`;

/** @typedef {{ budget?: { left: number }, excludeFirst?: string }} SearchControl */
/** @typedef {{ type: string, hold: boolean, board: Uint8Array, cells: [number, number][], lines: number, tspin: string, spinPiece?: string }} SolutionMove */

/**
 * 첫 수 찾기.
 * @param {{ goal: (ev: any) => boolean, broken?: (ev: any) => boolean }} puzzle
 * @param {{ board: any, active: { type: string, x: number, y: number, rot: number }, combo: number, total?: number, hold?: string | null, holdUsed?: boolean }} state
 *   지금 판(움직이는 피스 포함), 지운 줄 합계, 홀드한 피스와 이번 피스에서 이미 홀드했는지
 * @param {string[]} rest  지금 피스 다음에 나올 피스들(홀드 칸 제외)
 * @param {any} rotation
 * @param {SearchOptions} [opts]
 * @param {SearchControl} [control]
 * @returns {null | { exhausted: true } | {
 *   cells: Array<[number, number]>, steps: string[], hold: boolean, type: string,
 *   lines: number, tspin: string, spinPiece?: string, done: boolean, next: any, combo: number, total: number, rest: string[], holdPiece: string | null,
 * }}
 *   null: 남은 피스로는 풀 수 없다. exhausted: 살펴볼 수 있는 만큼 살폈지만 길을 찾지 못했다(피스가 많은 판) — 풀 수 없다는 뜻은 아니다.
 *   hold: 먼저 홀드하고 나온 피스(type)를 놓는다. done: 이 수로 목표를 이룬다.
 *   next·combo·total·rest·holdPiece: 이 수를 놓은 뒤(풀이를 이어 찾을 때)
 */
export const findFirstMove = (puzzle, state, rest, rotation, opts = {}, control = {}) => {
  if (opts.looseRows !== undefined) {
    const { looseRows, ...tightOpts } = opts;
    const tight = findFirstMove(puzzle, state, rest, rotation, tightOpts, control);
    if (tight && !("exhausted" in tight)) return tight;
    return findFirstMove(puzzle, state, rest, rotation, { ...tightOpts, ceilingRows: looseRows }, control);
  }
  let exhausted = false;
  const total0 = state.total ?? 0;
  const hold0 = state.hold ?? null;
  const spins = spinMask(opts);
  for (const half of opts.allow180 === false ? [false] : [false, true]) {
    const budget = control.budget ?? { left: BUDGET };
    if (budget.left <= 0) return { exhausted: true };
    // 여러 피스로 푸는 판은 놓을 높이를 정해 둔다. 기본 퍼즐은 처음 판의 높이 안에서만(판 비우기·4줄·콤보 — 그 위로 쌓는 풀이는 없다,
    // 판 비우기는 아래 두 줄이 다 비어 있을 수도 있어 적어도 두 줄). 만든 퍼즐은 ceilingRows로 받는다.
    const ceiling =
      opts.ceilingRows !== undefined ? HEIGHT - opts.ceilingRows : Math.min(topRow(state.board), HEIGHT - 2);
    const search = {
      half,
      budget,
      sonic: opts.sonic,
      lockNone: opts.lockNone,
      spins,
    };
    const deadEnds = new Set();
    /** 다음 피스로 넘어간다: 목록이 끝나면 홀드한 피스가 나온다(만든 퍼즐의 규칙) */
    const advance = (queue, hold) =>
      queue.length ? { cur: queue[0], queue: queue.slice(1), hold } : hold ? { cur: hold, queue, hold: null } : null;
    /** 이 피스(cur)부터 남은 피스로 목표에 닿는가 */
    const solves = (board, cur, queue, hold, combo, total, canSwap) => {
      if (budget.left <= 0) return false;
      const key = opts.perfectClear
        ? `${board.cells.slice(topRow(board) * WIDTH).join("")}/${cur}${queue.join("")}/${hold ?? ""}/${canSwap}`
        : "";
      if (deadEnds.has(key)) return false;
      const { placements } = reachable(board, rotation, cur, spawnStarts(board, rotation, cur, opts, half), search);
      if (placements.some(p => tryPlace(board, cur, p, queue, hold, combo, total))) return true;
      if (opts.hold && canSwap) {
        if (hold && solves(board, hold, queue, cur, combo, total, false)) return true;
        if (!hold && queue.length && solves(board, queue[0], queue.slice(1), cur, combo, total, false)) return true;
      }
      if (key && budget.left > 0) deadEnds.add(key);
      return false;
    };
    const tryPlace = (board, cur, p, queue, hold, combo, total) => {
      const more = queue.length > 0 || Boolean(hold);
      if (more && rotation.cells(cur, p.rot).some(([, cy]) => p.y + cy < ceiling)) return false;
      const { next, ev } = placeOn(board, rotation, cur, p, combo, total, opts);
      if (puzzle.goal(ev)) return true;
      if (puzzle.broken?.(ev) || !more) return false;
      if (opts.perfectClear && !canClearColumns(next, queue.length + Number(Boolean(hold)))) return false;
      const after = advance(queue, hold);
      return Boolean(after) && solves(next, after.cur, after.queue, after.hold, ev.combo, ev.total, true);
    };
    /** 지금 피스(또는 홀드로 바꾼 피스)의 자리 중 풀리는 첫 자리. 누를 것이 적은 자리부터 본다(첫 수 보기 안내가 짧게) */
    const firstOf = (type, starts, queue, hold, swapped) => {
      const first = reachable(state.board, rotation, type, starts, { ...search, withPath: true });
      const placementCells = p =>
        rotation.cells(type, p.rot).map(([x, y]) => /** @type {[number, number]} */ ([p.x + x, p.y + y]));
      const candidates = control.excludeFirst
        ? first.placements.filter(p => placementKey({ type, cells: placementCells(p) }) !== control.excludeFirst)
        : first.placements;
      /** 사람이 보통 하는 길: 위에서 돌리고, 옆으로 옮기고, 곧장 떨어뜨린다. 막히면(처마 밑·스핀) 탐색이 찾은 길 */
      const pathOf = p =>
        (!opts.sonic &&
          p.tspin === "none" &&
          !(spins !== T_SPIN && spins & spinBit(type)) &&
          straightPath(state.board, rotation, type, starts[0], p, half)) ||
        first.pathTo(p);
      const paths = new Map(candidates.map(p => [p, pathOf(p)]));
      const cost = new Map(candidates.map(p => [p, pressCost(paths.get(p))]));
      for (const p of [...candidates].sort((a, b) => cost.get(a) - cost.get(b))) {
        if (!tryPlace(state.board, type, p, queue, hold, state.combo, total0)) continue;
        const { next, ev } = placeOn(state.board, rotation, type, p, state.combo, total0, opts);
        const after = advance(queue, hold);
        return {
          cells: placementCells(p),
          steps: paths.get(p),
          hold: swapped,
          type,
          lines: ev.lines,
          tspin: ev.tspin,
          ...(ev.spinPiece ? { spinPiece: ev.spinPiece } : {}),
          done: puzzle.goal(ev),
          next,
          combo: ev.combo,
          total: ev.total,
          rest: after ? [after.cur, ...after.queue] : [],
          holdPiece: after ? after.hold : null,
        };
      }
      return null;
    };
    const { type } = state.active;
    const found =
      firstOf(type, [state.active], rest, hold0, false) ??
      (opts.hold && !state.holdUsed && (hold0 || rest.length)
        ? hold0
          ? firstOf(hold0, spawnStarts(state.board, rotation, hold0, opts, half), rest, type, true)
          : firstOf(rest[0], spawnStarts(state.board, rotation, rest[0], opts, half), rest.slice(1), type, true)
        : null);
    if (found) return found;
    if (budget.left <= 0) exhausted = true;
  }
  return exhausted ? { exhausted: true } : null;
};

/**
 * 처음부터 끝까지 풀이: 수마다 [놓기 전 판, 놓는 피스, 놓을 칸, 홀드를 먼저 했는지].
 * @param {{ goal: (ev: any) => boolean, broken?: (ev: any) => boolean }} puzzle
 * @param {{ cells: Uint8Array, width: number, height: number }} board  처음 판(움직이는 피스 없음)
 * @param {string[]} pieces
 * @param {any} rotation
 * @param {SearchOptions & { holdStart?: string | null }} [opts]
 * @param {SearchControl} [control]
 * @returns {null | { exhausted: true } | { moves: SolutionMove[] }}
 */
const findSolution = (puzzle, board, pieces, rotation, opts = {}, control = {}) => {
  const moves = [];
  let combo = -1;
  let total = 0;
  let hold = opts.holdStart ?? null;
  let [cur, ...queue] = pieces;
  while (cur) {
    const active = { type: cur, ...spawnOf(board, rotation, cur) };
    const move = findFirstMove(puzzle, { board, active, combo, total, hold, holdUsed: false }, queue, rotation, opts, {
      budget: control.budget,
      excludeFirst: moves.length ? undefined : control.excludeFirst,
    });
    if (!move) return null;
    if ("exhausted" in move) return { exhausted: true };
    const { type, hold: swap, cells, lines, tspin, spinPiece } = move;
    moves.push({ type, hold: swap, board: board.cells, cells, lines, tspin, ...(spinPiece ? { spinPiece } : {}) });
    if (move.done) return { moves };
    board = move.next;
    combo = move.combo;
    total = move.total;
    // 다음 피스(목록이 끝났으면 홀드한 피스)와 홀드 칸
    [cur, ...queue] = move.rest;
    hold = move.holdPiece;
  }
  return null;
};

/**
 * 탐색 한 건(Worker로 보낼 수 있는 값만): 목표는 종류·피스 수로, 회전은 이름으로 받는다.
 * - first: 지금 판·움직이는 피스·남은 피스로 첫 수(게임 중 "첫 수 보기")
 * - solution: 처음 판과 피스 순서로 끝까지 풀이(퍼즐 만들기의 자동 확인)
 * - comparison: 같은 판에서 기준 풀이의 첫 배치를 제외한 풀이
 * @typedef {{ kind: string, count: number, lines?: number, rotation: string, board: Uint8Array, opts?: SearchOptions }} SolverBase
 * @typedef {SolverBase & { type: "first", active: { type: string, x: number, y: number, rot: number, lastAction?: string, kick?: number, spinMoved?: boolean }, combo: number, rest: string[], total?: number, hold?: string | null, holdUsed?: boolean }
 *   | SolutionTask
 *   | Omit<SolutionTask, "type"> & { type: "comparison", excludeFirst: string }} SolverTask
 * @typedef {SolverBase & { type: "solution", pieces: string[], holdStart?: string | null, maxStates?: number }} SolutionTask
 */

/**
 * @param {SolverTask} task
 * @returns {null | { exhausted: true } | { cells: Array<[number, number]>, steps: string[], hold: boolean }
 * | { moves: SolutionMove[] } | { comparison: "found", alternative: SolutionMove[] } | { comparison: "checked" | "limit" }}
 */
export const runSolverTask = task => {
  const puzzle = goalOf(task.kind, task.count, task.lines);
  const rotation = ROTATIONS[task.rotation] ?? ROTATIONS.srs;
  const board = { width: WIDTH, height: HEIGHT, cells: task.board };
  const opts = task.kind === "pc" ? { ...task.opts, perfectClear: true } : (task.opts ?? {});
  if (task.type === "solution")
    return findSolution(
      puzzle,
      board,
      task.pieces,
      rotation,
      { ...opts, holdStart: task.holdStart ?? null },
      task.maxStates === undefined ? {} : { budget: { left: task.maxStates } }
    );
  if (task.type === "comparison") {
    const { looseRows, ...bounds } = opts;
    const alternative = findSolution(
      puzzle,
      board,
      task.pieces,
      rotation,
      { ...bounds, ceilingRows: looseRows ?? bounds.ceilingRows, holdStart: task.holdStart },
      { budget: { left: BUDGET }, excludeFirst: task.excludeFirst }
    );
    return alternative && "moves" in alternative
      ? { comparison: "found", alternative: alternative.moves }
      : { comparison: alternative ? "limit" : "checked" };
  }
  const move = findFirstMove(
    puzzle,
    {
      board,
      active: task.active,
      combo: task.combo,
      total: task.total ?? 0,
      hold: task.hold ?? null,
      holdUsed: task.holdUsed ?? false,
    },
    task.rest,
    rotation,
    opts
  );
  return move && "cells" in move ? { cells: move.cells, steps: move.steps, hold: move.hold } : move;
};
