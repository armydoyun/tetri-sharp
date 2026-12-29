// 게임 엔진. 한 번의 step()이 한 프레임(1/60초)을 진행한다. DOM·실시간 시계·Math.random을 쓰지 않으므로
// 같은 (규칙, 조작 설정, 시드, 입력 기록)이면 언제 어디서 돌려도 결과가 같다 → 테스트·리플레이의 바탕.
import {
  HEIGHT,
  VISIBLE_ROWS,
  WIDTH,
  clearLines,
  collides,
  createBoard,
  get,
  inBounds,
  isEmpty,
  place,
  sinkLines,
} from "./board.js";
import { CELL_ID, PIECES } from "./pieces.js";
import { createRng } from "./rng.js";
import { detectSpin, movedByRotation, spinKicks } from "./spins.js";
import { spinBit, spinMask } from "../rules/spins.js";
import { SCORINGS } from "../rules/scoring/index.js";
import { ROTATIONS } from "../rules/rotation/index.js";
import { RANDOMIZERS } from "../rules/randomizer/index.js";

/** 버튼 비트. 입력은 매 프레임 { held, pressed } 두 비트마스크로 들어온다. */
export const BTN = Object.freeze({
  LEFT: 1,
  RIGHT: 2,
  SOFT: 4,
  HARD: 8,
  CW: 16,
  CCW: 32,
  R180: 64,
  HOLD: 128,
  /** 몰아 지우기 발동(그 모드에서만 뜻이 있다) */
  BURST: 256,
  /** 대상 바꾸기(생존전에서만 뜻이 있다) */
  TARGET: 512,
});

/** 보이는 영역의 맨 윗줄 y */
export const VISIBLE_TOP = HEIGHT - VISIBLE_ROWS;

/**
 * 조작 설정(프레임 단위). 규칙과 달리 플레이어 개인 설정이다.
 * @typedef {Object} Handling
 * @property {number} das  자동 이동이 시작되기까지의 프레임
 * @property {number} arr  자동 이동 한 칸당 프레임(0 = 즉시 벽까지)
 * @property {number} sdf  소프트 드롭 배율(Infinity = 즉시 바닥까지)
 * @property {number} [dcd]  DAS 끊김(프레임): 자동 이동 중 새 피스가 나오거나 돌리면 이만큼 다시 기다린다(없거나 0 = 끄기)
 * @property {boolean} [safeLock]  실수 하드 드롭 막기: 피스가 저절로 고정되면 다음 피스의 첫 SAFE_LOCK_FRAMES 프레임 동안 하드 드롭을 무시한다(없으면 끄기)
 * @property {boolean} [dasCancel]  방향 바꿀 때 DAS 끊기(없으면 켜기). false면 누르고 있는 반대 방향의 충전을 남겨 둔다
 * @property {boolean} [softFirst]  소프트 드롭 우선: 소프트 드롭 중에는 낙하를 좌우 이동보다 먼저 처리한다(없으면 끄기)
 */

/** @type {Handling} */
const DEFAULT_HANDLING = Object.freeze({ das: 8, arr: 0.6, sdf: 20 });

/** 실수 하드 드롭 막기의 길이(프레임) — TETR.IO와 같은 7프레임(약 0.12초) */
export const SAFE_LOCK_FRAMES = 7;

/** ms → 프레임 */
export const msToFrames = ms => (ms * 60) / 1000;

/**
 * @typedef {Object} Active
 * @property {import("./pieces.js").PieceType} type
 * @property {number} rot
 * @property {number} x
 * @property {number} y
 * @property {"move" | "rotate" | "drop" | null} lastAction  스핀 판정용
 * @property {boolean} [spinMoved] 마지막 회전이 실제 칸을 바꿨는지(미노별 판정)
 * @property {number} kick  마지막 회전에서 쓴 킥 번호
 * @property {number} [turn] 마지막 회전 방향(화면 효과용)
 */

/**
 * 모드: 목표·종료 조건·레벨 진행. check()가 결과를 돌려주면 그 프레임에 게임이 끝난다.
 * @typedef {Object} ModeHook
 * @property {(state: any, events: any[]) => null | { result: string }} [check]
 * @property {(state: any) => number} [levelFor]    줄 수 등에 따른 레벨 (없으면 1 고정)
 * @property {boolean} [allowsFixedGravity]  모드 중력을 사용자 고정값으로 바꿀 수 있다
 * @property {(state: any) => number} [gravityFor]  레벨 등에 따른 중력 (없으면 rules.gravity)
 * @property {number} [initialLevel]                  시작 레벨 (기본 1)
 * @property {(state: any, lines: number) => number} [levelAfterLock]  고정마다 레벨을 올리는 방식(levelFor 대신)
 * @property {number} [levelStep]                     레벨업 알림 간격 (기본 1, Master는 100)
 * @property {(state: any) => number} [scoreLevel]    점수에 곱할 레벨 (기본 state.level)
 * @property {(state: any, rng: import("./rng.js").Rng) => void} [setup]  시작 전에 보드를 꾸민다(Dig의 쓰레기 줄 등)
 * @property {(state: any) => boolean} [canHold]  홀드할 수 있는지(없으면 늘 된다)
 * @property {readonly string[]} [sequence]  정해진 피스 순서를 반복(연습 모드). 있으면 규칙의 생성기 대신 쓴다
 * @property {(state: any, lockEvent: any, events: any[], active: Active) => boolean | void} [onLock]  고정·줄 삭제 직후, 다음 피스 전에 불린다. 보드를 되돌렸으면 true
 * @property {(state: any, events: any[]) => number | void} [onFrame]  매 프레임 끝에 불린다(Survival의 쓰레기 줄 타이머 등).
 *   바닥 줄을 없애 판이 내려갔으면 그 줄 수를 돌려준다(겹치게 된 피스도 함께 내린다)
 * @property {(state: any, events: any[]) => void} [onBurst]  발동 버튼(BTN.BURST)을 새로 누른 프레임. 없는 모드에서는 그 버튼을 무시한다
 * @property {(state: any, events: any[]) => void} [onTarget]  대상 바꾸기(BTN.TARGET)를 새로 누른 프레임. 없는 모드에서는 무시한다
 * @property {(state: any) => boolean} [frozen]  중력이 멈춘 동안 true(소프트 드롭·하드 드롭·고정 지연은 그대로)
 * @property {(state: any) => number | null} [keptRows]  꽉 찬 줄을 지우지 않고 바닥에 모으는 중이면 이미 모은 줄 수, 아니면 null
 * @property {(state: any, events: any[]) => boolean} [onBlocked]  막혔을 때(Block Out·Lock Out) 불린다. 판을 치우고 true면 판이 이어진다
 */

/**
 * @param {{ rules: import("../rules/presets.js").RuleSet, handling?: Handling, seed?: number, mode?: ModeHook, onSpawn?: (state: any) => void }} options
 */
export const createGame = ({ rules, handling = DEFAULT_HANDLING, seed = 1, mode, onSpawn }) => {
  const rotation = ROTATIONS[rules.rotation];
  const enabledSpins = spinMask(rules);
  if (!rotation) throw new Error(`알 수 없는 회전 시스템: ${rules.rotation}`);
  const makeRandomizer = RANDOMIZERS[rules.randomizer];
  if (!makeRandomizer) throw new Error(`알 수 없는 생성기: ${rules.randomizer}`);

  const scoring = SCORINGS[rules.scoring ?? "guideline"];
  if (!scoring) throw new Error(`알 수 없는 점수표: ${rules.scoring}`);
  // 규칙이 조작감을 고정하면(예: Retro) 개인 설정 대신 그 값을 쓴다.
  const withRules = h => {
    if (!rules.fixedHandling) return h;
    const { instantSoftDrop, ...fixed } = rules.fixedHandling;
    // 조작감을 고정한 규칙에서는 조작 안전 옵션도 처음 값으로 둔다.
    // 남는 개인 값은 DCD뿐이다(규칙이 DCD를 정하지 않았을 때).
    return { ...(h.dcd === undefined ? {} : { dcd: h.dcd }), ...fixed, sdf: instantSoftDrop ? Infinity : fixed.sdf };
  };
  handling = withRules(handling);

  const randomizer = mode?.sequence?.length
    ? (() => {
        let i = 0;
        return {
          next: () => /** @type {import("./pieces.js").PieceType} */ (mode.sequence[i++ % mode.sequence.length]),
        };
      })()
    : makeRandomizer(createRng(seed));
  const board = createBoard();
  const queueSize = Math.max(1, rules.previewCount);
  /** 생성기에서 꺼낸 피스 수 — 저장한 판을 되살릴 때 생성기를 같은 자리까지 돌린다 */
  let draws = 0;
  const draw = () => {
    draws += 1;
    return randomizer.next();
  };

  const state = {
    board,
    /** @type {Active | null} */
    active: null,
    /** @type {import("./pieces.js").PieceType[]} */
    queue: Array.from({ length: queueSize }, draw),
    /** @type {import("./pieces.js").PieceType | null} */
    hold: null,
    holdUsed: false,
    frame: 0,
    are: 0,
    gravityAcc: 0,
    lock: { timer: 0, resets: 0, lowestY: 0, touched: false },
    /** kept: 방향 바꿀 때 DAS 끊기를 껐을 때, 누르고 있지만 지금 움직이지 않는 반대 방향의 충전 */
    das: /** @type {{ dir: number, charge: number, arrAcc: number, kept?: number }} */ ({
      dir: 0,
      charge: 0,
      arrAcc: 0,
    }),
    /** 하드 드롭을 무시할 남은 프레임(실수 하드 드롭 막기). 피스가 있는 프레임에만 줄어든다 */
    safeLock: 0,
    prevHeld: 0,
    stats: { pieces: 0, lines: 0 },
    /** 판 통계(리플레이에서도 똑같이 나온다) — 줄 삭제는 "종류-줄 수" 키로 센다(예: "none-4", "full-2") */
    tally: {
      inputs: 0,
      moves: 0,
      rotations: 0,
      kicks: 0,
      holds: 0,
      /** @type {Record<string, number>} */
      clears: {},
      perfect: 0,
      maxCombo: 0,
      maxB2b: 0,
    },
    /** 생성될 때마다 1씩 오르는 번호(화면 쪽에서 "새 피스"를 알아보는 데 쓴다) */
    pieceId: 0,
    score: 0,
    level: 1,
    /** 이어지고 있는 어려운 클리어 수(0 = B2B 없음) */
    b2b: 0,
    /** 연속으로 줄을 지운 고정 수 - 1 (-1 = 콤보 없음) */
    combo: -1,
    /** @type {null | "blockOut" | "lockOut" | string} 끝난 이유(모드 목표 달성이면 모드가 정한 결과) */
    over: null,
  };

  state.level = mode?.initialLevel ?? 1;
  // 피스 순서와 따로 노는 난수(같은 시드에서 피스 순서가 바뀌지 않게)
  mode?.setup?.(state, createRng((seed ^ 0x9e3779b9) >>> 0));
  if (mode?.levelFor) state.level = mode.levelFor(state);

  /** 이번 프레임에 누르고 있는 버튼 — 생성 순간의 IRS/IHS 판정에 쓴다 */
  let currentHeld = 0;
  /** 이번 프레임에 IRS로 이미 쓴 회전 버튼(같은 프레임에 한 번 더 돌지 않게) */
  let consumed = 0;

  /** 멈춤과 상관없는 이 레벨·규칙의 중력 */
  const baseGravity = () => {
    const g =
      mode?.gravityFor && !(mode.allowsFixedGravity && rules.gravityMode === "fixed")
        ? mode.gravityFor(state)
        : rules.gravity;
    return g >= 20 ? Infinity : g;
  };
  const currentGravity = () => (mode?.frozen?.(state) ? 0 : baseGravity());

  /** @type {any[]} 이번 프레임에 일어난 일 */
  let events = [];

  const cells = a => rotation.cells(a.type, a.rot);
  const fits = (a, dx, dy, rot = a.rot) => !collides(board, rotation.cells(a.type, rot), a.x + dx, a.y + dy);
  const grounded = a => !fits(a, 0, 1);

  /** 모드가 홀드를 막을 수 있다(퍼즐: 목록이 끝났는데 홀드 칸이 비어 있으면) */
  const canHold = () => mode?.canHold?.(state) ?? true;

  const takeNext = () => {
    const type = /** @type {import("./pieces.js").PieceType} */ (state.queue.shift());
    state.queue.push(draw());
    return type;
  };

  const resetLock = y => {
    state.lock = { timer: 0, resets: 0, lowestY: y, touched: false };
  };

  /** @param {import("./pieces.js").PieceType} type */
  const spawn = (type, fromHold = false) => {
    const size = PIECES[type].size;
    /** @type {Active} */
    const a = {
      type,
      rot: rotation.spawnRotation(type),
      x: Math.floor((WIDTH - size) / 2),
      y: VISIBLE_TOP - 2,
      lastAction: null,
      kick: 0,
    };
    // IRS: 생성 순간 회전 버튼을 누르고 있으면 돌린 채로 나온다(돌린 모양이 들어갈 때만).
    if (rules.irs) {
      const bit = [BTN.CW, BTN.CCW, BTN.R180].find(b => currentHeld & b);
      if (bit) {
        const to = (a.rot + (bit === BTN.CW ? 1 : bit === BTN.CCW ? 3 : 2)) % 4;
        if (fits(a, 0, 0, to)) {
          a.rot = to;
          consumed |= bit;
          events.push({ type: "irs", piece: type });
        }
      }
    }
    // 모드가 판을 치워 주면(느긋한 무한) 빈 판에 다시 나온다
    if (!fits(a, 0, 0) && !(mode?.onBlocked?.(state, events) && fits(a, 0, 0))) {
      state.active = null;
      state.over = "blockOut";
      events.push({ type: "gameOver", reason: "blockOut" });
      return;
    }
    // 가이드라인: 생성 직후 한 칸 내려와 보이는 영역 맨 윗줄에 걸친다.
    if (fits(a, 0, 1)) a.y += 1;
    // 20G: 생성되자마자 바닥까지.
    if (currentGravity() === Infinity) while (fits(a, 0, 1)) a.y += 1;
    state.active = a;
    state.pieceId += 1;
    state.gravityAcc = 0;
    resetLock(a.y);
    cutDas();
    events.push({ type: "spawn", piece: type, fromHold });
    onSpawn?.(state);
  };

  /** 다음 피스를 꺼내 생성한다. IHS: 생성 순간 홀드를 누르고 있으면 바로 홀드한 피스와 바꾼다. */
  const spawnNext = () => {
    let type = takeNext();
    let fromHold = false;
    if (rules.ihs && rules.hold.enabled && currentHeld & BTN.HOLD && !state.holdUsed && canHold()) {
      const held = state.hold;
      state.hold = type;
      state.holdUsed = true;
      events.push({ type: "hold", piece: type, initial: true });
      state.tally.holds += 1;
      type = held ?? takeNext();
      fromHold = Boolean(held);
    }
    spawn(type, fromHold);
  };

  /** 하드 드롭 없이 저절로 고정(고정 지연·리셋 한도·고정 지연 없는 규칙의 착지) */
  const autoLock = () => {
    lockPiece();
    if (handling.safeLock) state.safeLock = SAFE_LOCK_FRAMES;
  };

  const lockPiece = () => {
    const a = /** @type {Active} */ (state.active);
    const shape = cells(a);
    let { tspin, spinPiece } = detectSpin(board, rotation, a, enabledSpins);
    place(board, shape, a.x, a.y, CELL_ID[a.type]);
    state.active = null;
    state.holdUsed = false;
    state.stats.pieces += 1;

    const clearedCells = [];
    // 몰아 지우기 중: 줄을 지우지 않고 바닥에 모은다. T-spin·콤보·백투백은 세지도 끊지도 않는다
    const kept = mode?.keptRows?.(state) ?? null;
    const stacked = kept === null ? [] : sinkLines(board, kept);
    if (kept !== null) {
      tspin = "none";
      spinPiece = undefined;
    }
    const cleared = kept === null ? clearLines(board, (_row, cells) => clearedCells.push(cells)) : [];
    const lines = cleared.length;
    const perfect = lines > 0 && isEmpty(board);
    const scoreLevel = mode?.scoreLevel ? mode.scoreLevel(state) : state.level;
    const scored =
      kept === null
        ? scoring.scoreLock({ lines, tspin, b2b: state.b2b, combo: state.combo, perfect, level: scoreLevel })
        : { points: 0, b2b: state.b2b, combo: state.combo, b2bApplied: false };
    state.score += scored.points;
    state.b2b = scored.b2b;
    state.combo = scored.combo;
    const t = state.tally;
    if (lines > 0 || tspin !== "none" || spinPiece) {
      const key = `${spinPiece ?? tspin}-${lines}`;
      t.clears[key] = (t.clears[key] ?? 0) + 1;
    }
    if (perfect) t.perfect += 1;
    t.maxCombo = Math.max(t.maxCombo, scored.combo);
    t.maxB2b = Math.max(t.maxB2b, scored.b2b);
    state.stats.lines += lines;
    events.push({
      type: "lock",
      piece: a.type,
      cells: shape.map(([cx, cy]) => [a.x + cx, a.y + cy]),
      lines,
      rows: cleared,
      ...(lines > 0 ? { clearedCells } : {}),
      ...(stacked.length ? { stacked: stacked.length } : {}),
      tspin,
      ...(spinPiece ? { spinPiece } : {}),
      ...(tspin !== "none" || spinPiece
        ? {
            spinPivot: {
              x: a.x + (spinPiece ? shape.reduce((sum, [x]) => sum + x + 0.5, 0) / shape.length : 1.5),
              y: a.y + (spinPiece ? shape.reduce((sum, [, y]) => sum + y + 0.5, 0) / shape.length : 1.5),
              direction: a.turn > 0 ? 1 : -1,
            },
          }
        : {}),
      perfect,
      points: scored.points,
      b2b: scored.b2bApplied,
      combo: kept === null ? scored.combo : -1,
      level: state.level,
    });

    const nextLevel = mode?.levelAfterLock
      ? mode.levelAfterLock(state, lines)
      : mode?.levelFor
        ? mode.levelFor(state)
        : state.level;
    const levelStep = mode?.levelStep ?? 1;
    if (Math.floor(nextLevel / levelStep) > Math.floor(state.level / levelStep))
      events.push({ type: "levelUp", level: nextLevel });
    state.level = nextLevel;
    // 모드가 보드를 되돌렸으면(연습 모드) 방금 놓은 피스는 사라졌으니 Lock Out을 따지지 않는다.
    const reset = mode?.onLock
      ? mode.onLock(
          state,
          events.findLast(e => e.type === "lock"),
          events,
          a
        ) === true
      : false;

    // 줄이 지워지지 않았고 모든 칸이 보이는 영역 위에 있으면 Lock Out.
    if (
      !reset &&
      !cleared.length &&
      !stacked.length &&
      shape.every(([, cy]) => a.y + cy < VISIBLE_TOP) &&
      !mode?.onBlocked?.(state, events)
    ) {
      state.over = "lockOut";
      events.push({ type: "gameOver", reason: "lockOut" });
      return;
    }
    state.are = cleared.length ? rules.are.lineClear : rules.are.spawn;
    if (state.are <= 0) spawnNext();
  };

  /** 이동·회전이 성공했을 때 고정 타이머를 규칙에 따라 되돌린다. */
  const onShifted = () => {
    const l = state.lock;
    if (rules.lock.type === "infinite") l.timer = 0;
    else if (rules.lock.type === "moveReset" && l.touched && l.resets < rules.lock.maxResets) {
      l.timer = 0;
      l.resets += 1;
    }
  };

  /** 더 낮은 줄에 처음 닿으면 리셋 횟수와 타이머를 새로 시작한다. */
  const onDescended = a => {
    if (a.y > state.lock.lowestY) {
      state.lock.lowestY = a.y;
      if (rules.lock.type !== "none") {
        state.lock.timer = 0;
        state.lock.resets = 0;
      }
    }
  };

  const shift = (a, dx) => {
    if (!fits(a, dx, 0)) return false;
    a.x += dx;
    a.lastAction = "move";
    state.tally.moves += 1;
    onShifted();
    events.push({ type: "move" });
    return true;
  };

  const rotate = (a, delta) => {
    const to = (((a.rot + delta) % 4) + 4) % 4;
    // 회전 시스템이 "어느 칸이 막혔는지"를 보고 킥을 정할 수 있게(ARS 중앙열 규칙) 조회 함수를 넘긴다.
    const blocked = (cx, cy) => {
      const x = a.x + cx;
      const y = a.y + cy;
      return !inBounds(board, x, y) || get(board, x, y) !== 0;
    };
    const kicks = spinKicks(board, rotation, a, to, enabledSpins, blocked);
    for (let i = 0; i < kicks.length; i++) {
      const [dx, dy] = kicks[i];
      if (fits(a, dx, dy, to)) {
        // 킥 전 자리를 막은 면만 표시한다. 실제 이동과 판정에는 쓰지 않는다.
        const hit = dx || dy ? rotation.cells(a.type, to).find(([x, y]) => blocked(x, y)) : null;
        const horizontal = hit && dx && (!dy || (a.y + hit[1] >= 0 && a.y + hit[1] < board.height));
        const contact = hit
          ? {
              x: Math.max(0, Math.min(board.width, a.x + hit[0] + (horizontal ? Number(dx > 0) : 0.5))),
              y: Math.max(0, Math.min(board.height, a.y + hit[1] + (horizontal ? 0.5 : Number(dy > 0)))),
              dx: horizontal ? dx : 0,
              dy: horizontal ? 0 : dy,
            }
          : null;
        const kick = a.type === "O" && dx ? 1 : i;
        if (a.type !== "T" && enabledSpins & spinBit(a.type))
          a.spinMoved = movedByRotation(rotation, a.type, a.rot, to, dx, dy);
        a.x += dx;
        a.y += dy;
        a.rot = to;
        a.lastAction = "rotate";
        a.kick = kick;
        a.turn = delta;
        cutDas();
        onShifted();
        onDescended(a);
        events.push({ type: "rotate", turn: delta, kick, ...(contact ? { contact } : {}) });
        state.tally.rotations += 1;
        if (kick > 0) state.tally.kicks += 1;
        return true;
      }
    }
    return false;
  };

  /**
   * DCD(DAS 끊김): 자동 이동이 이미 걸린 채로 새 피스가 나오거나 돌리면, dcd 프레임을 다시 기다린 뒤 자동 이동한다.
   * 꾹 누른 채 다음 피스가 벽까지 미끄러지는 실수를 막는다(5차 검수 G6). 0이면 아무 일도 하지 않아 예전과 같다.
   */
  const cutDas = () => {
    const dcd = handling.dcd ?? 0;
    const d = state.das;
    if (dcd <= 0 || !d.dir) return;
    if (d.kept) d.kept = Math.min(d.kept, Math.max(0, handling.das - dcd));
    if (d.charge < handling.das) return;
    d.charge = Math.max(0, handling.das - dcd);
    d.arrAcc = 0;
  };

  const dropOne = a => {
    if (!fits(a, 0, 1)) return false;
    a.y += 1;
    a.lastAction = "drop";
    onDescended(a);
    return true;
  };

  /** DAS/ARR: 이번 프레임에 몇 칸 움직일지 정한다. 피스가 없어도(ARE 중) 충전은 계속된다. */
  const updateDas = (held, pressed) => {
    const d = state.das;
    const isHeld = dir => (dir < 0 ? held & BTN.LEFT : held & BTN.RIGHT);
    let tap = 0;
    const keep = handling.dasCancel === false;
    // 마지막에 누른 방향이 이긴다.
    if (pressed & BTN.LEFT) tap = -1;
    if (pressed & BTN.RIGHT) tap = 1;
    if (!keep || (d.dir && !isHeld(-d.dir))) delete d.kept;
    if (!tap && d.dir && !isHeld(d.dir)) {
      // 누르던 방향을 놓았는데 반대쪽이 아직 눌려 있으면 그쪽으로 다시 시작한다.
      const back = isHeld(-d.dir) ? -d.dir : 0;
      if (back && keep && d.kept !== undefined) {
        // DAS를 끊지 않으면 남겨 둔 충전으로 이어 간다(다 찼으면 바로 자동 이동).
        d.dir = back;
        d.charge = d.kept;
        d.arrAcc = 0;
        delete d.kept;
        if (d.charge < handling.das) return { dir: back, steps: 0 };
        return { dir: back, steps: handling.arr <= 0 ? Infinity : 1 };
      }
      tap = back;
      if (!tap) d.dir = 0;
    }
    if (tap) {
      if (keep && d.dir === -tap && isHeld(-tap)) d.kept = d.charge;
      d.dir = tap;
      d.charge = 0;
      d.arrAcc = 0;
      return { dir: tap, steps: 1 };
    }
    if (!d.dir) return { dir: 0, steps: 0 };

    const wasCharged = d.charge >= handling.das;
    d.charge += 1;
    if (d.charge < handling.das) return { dir: d.dir, steps: 0 };
    if (handling.arr <= 0) return { dir: d.dir, steps: Infinity };
    // DAS가 차는 순간 바로 한 칸, 이후 ARR마다 한 칸.
    d.arrAcc = wasCharged ? d.arrAcc + 1 : handling.arr;
    let steps = 0;
    while (d.arrAcc >= handling.arr) {
      steps += 1;
      d.arrAcc -= handling.arr;
    }
    return { dir: d.dir, steps };
  };

  /**
   * 중력(소프트 드롭 포함)만큼 내린다. 더 내려갈 수 없어 멈췄으면 true.
   */
  const fall = (a, held) => {
    // 중력이 멈춰 있어도 직접 내리는 빠르기는 그대로다
    let g = held & BTN.SOFT ? baseGravity() : currentGravity();
    // 소프트 드롭 = 중력 × 배율. 중력이 아주 낮거나 0이면(연습 모드) 그래도 내려오도록 1초에 1칸을 바탕으로 삼는다.
    // 중력이 1칸/초 이상이면 예전과 같은 값이라 기존 기록·리플레이는 그대로다.
    if (held & BTN.SOFT) g = handling.sdf === Infinity ? Infinity : Math.max(Math.max(g, 1 / 60) * handling.sdf, g);
    if (g >= 20) g = Infinity;
    state.gravityAcc += g;
    while (state.gravityAcc >= 1) {
      if (!dropOne(a)) {
        state.gravityAcc = 0;
        return true;
      }
      state.gravityAcc -= 1;
      if (held & BTN.SOFT) state.score += scoring.SOFT_DROP_POINTS;
    }
    return false;
  };

  /**
   * 소프트 드롭 우선: 낙하를 먼저 하고 옮긴다. 낙하가 즉시(SDF ∞·20G)면 한 칸 옮길 때마다 바닥까지 내려가
   * 옮기는 길에 있는 틈으로 들어간다.
   */
  const moveSoftFirst = (a, held, move) => {
    const instant = handling.sdf === Infinity || Math.max(baseGravity(), 1 / 60) * handling.sdf >= 20;
    let blocked = fall(a, held);
    for (let i = 0; i < move.steps && shift(a, move.dir); i++) {
      if (!instant) continue;
      while (dropOne(a)) state.score += scoring.SOFT_DROP_POINTS;
      blocked = true;
    }
    return blocked;
  };

  const updateLock = a => {
    if (!grounded(a)) return;
    const l = state.lock;
    l.touched = true;
    if (rules.lock.type === "none") return;
    if (rules.lock.type === "moveReset" && l.resets >= rules.lock.maxResets) return autoLock();
    l.timer += 1;
    if (l.timer >= rules.lock.delay) autoLock();
  };

  /**
   * 한 프레임 진행.
   * @param {{ held?: number, pressed?: number }} [input]
   *   held: 지금 누르고 있는 버튼, pressed: 지난 프레임 이후 새로 눌린 버튼(짧게 눌렀다 뗀 것 포함)
   * @returns {any[]} 이번 프레임의 이벤트
   */
  const step = input => {
    const out = advance(input);
    const dropped = !state.over && mode?.onFrame ? mode.onFrame(state, out) : 0;
    if (dropped) settleActive(dropped);
    if (!state.over && mode?.check) {
      const done = mode.check(state, out);
      if (done) {
        state.over = done.result;
        state.active = null;
        out.push({ type: "finish", ...done });
      }
    }
    return out;
  };

  /** 판이 count줄 내려갔다: 그 자리에 둘 수 없게 된 피스는 함께 내리고, 고정 지연은 새로 센다 */
  const settleActive = count => {
    const a = state.active;
    if (!a) return;
    if (!fits(a, 0, 0)) a.y += count;
    resetLock(a.y);
  };

  const advance = ({ held = 0, pressed = 0 } = {}) => {
    events = [];
    if (state.over) return events;
    if (rules.allow180 === false) {
      held &= ~BTN.R180;
      pressed &= ~BTN.R180;
    }
    if (!mode?.onBurst) {
      held &= ~BTN.BURST;
      pressed &= ~BTN.BURST;
    }
    if (!mode?.onTarget) {
      held &= ~BTN.TARGET;
      pressed &= ~BTN.TARGET;
    }
    currentHeld = held;
    consumed = 0;
    if (state.frame === 0 && !state.active) spawnNext();
    state.frame += 1;
    pressed |= held & ~state.prevHeld;
    state.prevHeld = held;
    pressed &= ~consumed;
    // 새로 누른 버튼 수(키 입력 수)
    for (let p = pressed; p; p &= p - 1) state.tally.inputs += 1;

    if (pressed & BTN.BURST) mode.onBurst(state, events);
    if (pressed & BTN.TARGET) mode.onTarget(state, events);

    const move = updateDas(held, pressed);

    if (!state.active) {
      state.are -= 1;
      if (state.are <= 0) spawnNext();
      return events;
    }

    if (pressed & BTN.HOLD && rules.hold.enabled && !state.holdUsed && canHold()) {
      const current = state.active.type;
      const held = state.hold;
      const next = held ?? takeNext();
      state.hold = current;
      state.holdUsed = true;
      events.push({ type: "hold", piece: current });
      state.tally.holds += 1;
      spawn(next, Boolean(held));
      if (!state.active) return events;
    }

    let a = state.active;
    if (pressed & BTN.CW) rotate(a, 1);
    if (pressed & BTN.CCW) rotate(a, -1);
    if (pressed & BTN.R180) rotate(a, 2);

    const softFirst = handling.softFirst && held & BTN.SOFT;
    let blocked = false;
    if (softFirst) blocked = moveSoftFirst(a, held, move);
    else for (let i = 0; i < move.steps && shift(a, move.dir); i++);

    const guarded = state.safeLock > 0;
    if (guarded) state.safeLock -= 1;
    if (pressed & BTN.HARD && rules.hardDrop && !guarded) {
      let distance = 0;
      while (dropOne(a)) distance += 1;
      state.score += distance * scoring.HARD_DROP_POINTS;
      events.push({ type: "hardDrop", distance, cells: cells(a).map(([cx, cy]) => [a.x + cx, a.y + cy]) });
      lockPiece();
      return events;
    }

    if (!softFirst) blocked = fall(a, held);
    // 고정 지연이 없는 규칙: 바닥에 닿은 채로 한 칸 더 떨어지려 하면 그 자리에서 고정.
    // (소프트 드롭 우선에서 옮긴 뒤 다시 내려갈 수 있게 됐으면 고정하지 않는다)
    if (blocked && rules.lock.type === "none" && !fits(a, 0, 1)) autoLock();
    if (state.active === a) updateLock(a);
    return events;
  };

  /** 현재 피스를 그대로 떨어뜨렸을 때의 y (고스트 표시용) */
  const ghostY = () => {
    const a = state.active;
    if (!a) return null;
    let dy = 0;
    while (fits(a, 0, dy + 1)) dy += 1;
    return a.y + dy;
  };

  /**
   * 지금 판 전체. 입력 기록 없이 이어서 할 수 있게 저장한다(크기가 판 길이와 상관없이 같다).
   * 모드가 state에 더한 값은 state.persist만 담는다. 프레임 사이에 부른다.
   */
  const snapshot = () =>
    structuredClone({
      cells: board.cells.join(""),
      active: state.active,
      queue: state.queue,
      hold: state.hold,
      holdUsed: state.holdUsed,
      frame: state.frame,
      are: state.are,
      gravityAcc: state.gravityAcc,
      lock: state.lock,
      das: state.das,
      safeLock: state.safeLock,
      prevHeld: state.prevHeld,
      stats: state.stats,
      tally: state.tally,
      pieceId: state.pieceId,
      score: state.score,
      level: state.level,
      b2b: state.b2b,
      combo: state.combo,
      draws,
      persist: state.persist,
    });

  /** 같은 규칙·시드로 막 만든 판에 snapshot()의 값을 되돌린다(검사는 부르는 쪽이 한다) */
  const restore = saved => {
    const { cells: boardCells, draws: drawn, ...rest } = structuredClone(saved);
    while (draws < drawn) draw();
    for (let i = 0; i < board.cells.length; i++) board.cells[i] = Number(boardCells[i]);
    Object.assign(state, rest);
  };

  return {
    step,
    snapshot,
    restore,
    state,
    rules,
    get handling() {
      return handling;
    },
    /** 조작 설정을 바꾼다(설정 화면에서 바로 반영). DAS 충전 상태는 그대로 둔다. */
    setHandling(next) {
      handling = withRules(next);
    },
    ghostY,
    /** 지금 낙하 속도(프레임당 칸, 20G 이상은 Infinity) */
    get gravity() {
      return currentGravity();
    },
    /**
     * 바깥 사정으로 판을 끝낸다(대전에서 상대가 먼저 막혔을 때 등). 이미 끝났으면 아무것도 하지 않는다.
     * @returns {any[]} 이벤트(finish)
     */
    finishAs(result) {
      if (state.over) return [];
      state.over = result;
      state.active = null;
      return [{ type: "finish", result }];
    },
    /** 현재 피스의 칸 좌표(보드 기준) */
    activeCells: () =>
      state.active ? cells(state.active).map(([x, y]) => [state.active.x + x, state.active.y + y]) : [],
    /** 임의 피스·회전의 모양(미리보기 그리기용) */
    shapeOf: (type, rot = 0) => rotation.cells(type, rot),
  };
};
