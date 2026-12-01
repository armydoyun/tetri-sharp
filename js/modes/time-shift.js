import { HEIGHT, WIDTH, VISIBLE_ROWS, clearLines, collides, createBoard, isEmpty, place, set } from "../core/board.js";
import { CELL_ID, GARBAGE } from "../core/pieces.js";
import { t } from "../i18n/index.js";
import { MODERN } from "../rules/presets.js";
import srs from "../rules/rotation/srs.js";
import { reachable, spawnOf } from "./puzzle-solver.js";

export const TIME_SHIFT_ID = "time-shift-1";
const ENTRY_Y = HEIGHT - VISIBLE_ROWS - 2;
/** @typedef {import("../core/board.js").Board} Board */
/** @typedef {import("../core/pieces.js").PieceType} PieceType */
/** @typedef {{ type: PieceType, x: number, rot: number }} Move */

const rules = Object.freeze({
  ...MODERN,
  hold: Object.freeze({ enabled: false }),
  are: Object.freeze({ spawn: 1, lineClear: 1 }),
  gravity: 0,
  irs: false,
});
// 체험은 한 수뿐이라 다음 피스 칸(빈 제목)을 두지 않는다
const demoRules = Object.freeze({ ...rules, previewCount: 0 });

/** @param {Board} board @param {Move} move */
const timeShiftLanding = (board, { type, x, rot }, fromY = ENTRY_Y) => {
  const shape = srs.cells(type, rot);
  if (collides(board, shape, x, fromY)) return null;
  let y = fromY;
  while (!collides(board, shape, x, y + 1)) y++;
  return { y, cells: shape.map(([cx, cy]) => [x + cx, y + cy]) };
};

/** @param {Board} board @param {Move} move */
const placeAndClear = (board, move, y, onClear = undefined) => {
  place(board, srs.cells(move.type, move.rot), move.x, y, CELL_ID[move.type]);
  return clearLines(board, onClear);
};

/** @param {Board} board */
const copyBoard = board => ({ ...board, cells: board.cells.slice() });

/** @param {Board} board */
const beforeCurrentClear = (board, lock) => {
  const copy = copyBoard(board);
  // 삭제 순서를 거꾸로 따라가며 그 턴의 줄을 되돌린다.
  for (let i = lock.rows.length - 1; i >= 0; i--) {
    const from = lock.rows[i] * WIDTH;
    copy.cells.copyWithin(0, WIDTH, from + WIDTH);
    copy.cells.set(lock.clearedCells[i], from);
  }
  return copy;
};

/**
 * @typedef {{
 *   beforeEcho: Board, board: Board, move: Move, landingY: number,
 *   current: any, echoRows: number[], turn: number, presentRows: Uint8Array,
 * }} Turn
 */

/**
 * @typedef {{
 *   id: string, version: number, title: () => string, recordHint: () => string, goal: () => string,
 *   success: () => string, miss: () => string, board: string[], recording: PieceType[], playing: PieceType[],
 *   clears: (turn: Turn) => boolean, searchRows?: number,
 *   hopeless?: (board: Board, piecesLeft: number) => boolean,
 * }} Stage
 */

// 이전 코드와 저장된 판은 기록했을 때의 목표로 계속 플레이할 수 있다.
/** @type {Stage} */
const firstStageV1 = {
  id: TIME_SHIFT_ID,
  version: 1,
  title: () => t("첫 합주"),
  recordHint: () => t("첫 O를 왼쪽 끝에 놓고 6수를 기록하세요."),
  goal: () => t("과거 블록으로 한 줄을 완성하세요."),
  success: () => t("과거 블록이 한 줄을 완성했어요!"),
  miss: () => t("과거 블록이 줄을 완성하지 못했어요."),
  board: ["....######"],
  recording: ["O", "I", "T", "J", "L", "S"],
  playing: ["O", "T", "I", "L", "Z", "J"],
  clears: ({ echoRows }) => echoRows.length > 0,
};

// 6수 버전: 1~4단계는 첫 턴만으로 풀리고 나머지 기록은 채우기만 했다. 받은 코드와 저장된 판을 위해 남긴다.
/** @type {ReadonlyArray<Stage>} */
const SIX_MOVE_STAGES = [
  {
    ...firstStageV1,
    version: 2,
    goal: () => t("현재와 과거 블록을 한 줄에 모아 지우세요."),
    success: () => t("현재와 과거 블록이 함께 한 줄을 지웠어요!"),
    miss: () => t("두 플레이의 블록을 같은 줄에 모으지 못했어요."),
    clears: ({ echoRows, presentRows }) => echoRows.some(y => presentRows[y]),
  },
  {
    id: "time-shift-2",
    version: 1,
    title: () => t("먼저 지워야 열리는 길"),
    recordHint: () => t("첫 O를 회색 칸 위에 놓고 6수를 기록하세요."),
    goal: () => t("먼저 줄을 지워 과거 블록을 더 아래에 떨어뜨리세요."),
    success: () => t("현재 블록이 길을 열어 과거 블록이 더 아래에 닿았어요!"),
    miss: () => t("과거 블록이 줄 삭제로 더 아래에 떨어진 수가 없었어요."),
    board: ["....######"],
    recording: ["O", "T", "I", "L", "Z", "J"],
    playing: ["I", "O", "J", "S", "L", "T"],
    clears: ({ beforeEcho, current, move, landingY }) => {
      if (!current.lines) return false;
      const before = timeShiftLanding(beforeCurrentClear(beforeEcho, current), move);
      return before !== null && before.y < landingY;
    },
  },
  {
    id: "time-shift-3",
    version: 1,
    title: () => t("받침대"),
    recordHint: () => t("첫 I를 왼쪽 틈에 가로로 놓고 6수를 기록하세요."),
    goal: () => t("현재 블록을 받침으로 놓아 위쪽 줄을 과거 블록으로 채우세요."),
    success: () => t("과거 블록이 받침 위에 내려앉아 위쪽 줄을 채웠어요!"),
    miss: () => t("과거 블록을 받침 위에 놓아 위쪽 줄을 완성하지 못했어요."),
    board: ["....######", "....#.....", "....#....."],
    recording: ["I", "O", "J", "T", "S", "L"],
    playing: ["O", "T", "L", "Z", "J", "I"],
    clears: ({ beforeEcho, current, move, landingY, echoRows }) => {
      if (current.lines || !echoRows.includes(HEIGHT - 3)) return false;
      const withoutSupport = copyBoard(beforeEcho);
      for (const [x, y] of current.cells) set(withoutSupport, x, y, 0);
      const unsupported = timeShiftLanding(withoutSupport, move);
      return unsupported !== null && unsupported.y > landingY;
    },
  },
  {
    id: "time-shift-4",
    version: 1,
    title: () => t("한 턴에 두 번"),
    recordHint: () => t("첫 I를 오른쪽 통로에 가로로 놓고 6수를 기록하세요."),
    goal: () => t("한 턴에 현재 블록과 과거 블록으로 각각 줄을 지우세요."),
    success: () => t("같은 턴에 현재 블록과 과거 블록이 각각 줄을 지웠어요!"),
    miss: () => t("현재 블록과 과거 블록이 같은 턴에 각각 줄을 지우지 못했어요."),
    board: ["######....", "######...."],
    recording: ["I", "O", "J", "S", "T", "Z"],
    playing: ["I", "L", "T", "J", "O", "S"],
    clears: ({ current, echoRows }) => current.lines > 0 && echoRows.length > 0,
  },
  {
    id: "time-shift-5",
    version: 1,
    title: () => t("빈 판으로 돌아가기"),
    recordHint: () => t("두 플레이의 12개 블록으로 빈칸을 채울 계획을 세우세요."),
    goal: () => t("여섯 번째 과거 블록까지 놓아 판을 완전히 비우세요."),
    success: () => t("여섯 번째 과거 블록까지 놓아 판을 비웠어요!"),
    miss: () => t("마지막 과거 블록이 떨어진 뒤 판에 블록이 남았어요."),
    board: ["........##"],
    // 판을 비우는 풀이는 블록 50칸(시작 2칸 + 12개)이 아래 다섯 줄 안에 머문다 → 풀 수 있는지 찾을 때 그 밖은 자른다
    searchRows: 5,
    recording: ["I", "J", "L", "O", "J", "L"],
    playing: ["I", "J", "L", "O", "J", "L"],
    clears: ({ board, turn }) => turn === 6 && isEmpty(board),
  },
];

/**
 * 공식 단계. 1~4단계는 두 수로 줄이고 첫 턴만으로는 풀리지 않는 순서를 골랐다(tools/time-shift-analyze.mjs로 확인).
 * 안내는 정답 위치 대신 생각할 거리만 준다.
 * @param {Stage} stage @param {Partial<Stage>} change @returns {Stage}
 */
const revise = (stage, change) => ({ ...stage, version: stage.version + 1, ...change });

// 받침대 2수 첫 버전: 같은 턴의 현재 블록이 받침일 때만 성공이었다. 과거 블록을 받침으로 써서 3번째 줄을 지워도
// 실패라 무엇을 하라는지 알기 어려웠다. 받은 코드와 저장된 판을 위해 남긴다.
const platformV2 = revise(SIX_MOVE_STAGES[2], {
  recordHint: () => t("과거 블록이 높은 곳에 걸려야 위쪽 줄이 채워져요. 받침이 생길 자리를 떠올리며 기록하세요."),
  recording: ["Z", "I"],
  playing: ["Z", "O"],
});

// 첫 합주 2수 첫 버전: 아무렇게나 기록하면 열에 아홉은 이미 풀 수 없어 입문 단계로는 어려웠다.
const firstDuetV3 = revise(SIX_MOVE_STAGES[0], {
  recordHint: () => t("두 번째 플레이에서 기록한 블록이 같은 열로 다시 떨어져요. 함께 채울 자리를 남겨 두세요."),
  recording: ["Z", "O"],
  playing: ["Z", "O"],
});

/**
 * 회색 줄 걷어내기 단계에서 더 찾아볼 필요가 없는 판인가: 회색이 남은 줄의 빈칸이 남은 블록 칸(4칸씩)보다 많다.
 * 회색 줄은 빈칸을 블록으로 채워야만 지워지므로 이 판에서는 끝낼 수 없다. 위가 막힌 빈칸도 세는데, 막은 줄이
 * 지워지면 다시 열리기 때문이다. 풀이 탐색(timeShiftSolvable·tools/time-shift-analyze.mjs)이 4·5수 단계에서도 금방 끝나게 한다.
 * @param {Board} board @param {number} piecesLeft
 */
export const garbageHopeless = (board, piecesLeft) => {
  let holes = 0;
  for (let y = 0; y < HEIGHT; y++) {
    const row = board.cells.subarray(y * WIDTH, (y + 1) * WIDTH);
    if (row.includes(GARBAGE)) holes += row.filter(cell => !cell).length;
  }
  return holes > 4 * piecesLeft;
};

/** @type {ReadonlyArray<Stage>} */
export const TIME_SHIFT_STAGES = [
  // 입문: 가운데 여섯 칸을 두 플레이가 나눠 채운다. 첫 턴만으로는 못 채우지만 기록의 절반 가까이가 풀 길을 남긴다.
  revise(firstDuetV3, {
    recordHint: () => t("가운데 빈칸을 두 플레이가 함께 채워요. 과거 O가 다시 떨어질 자리를 생각하며 기록하세요."),
    board: ["##......##"],
    recording: ["O", "O"],
    playing: ["J", "L"],
  }),
  revise(SIX_MOVE_STAGES[1], {
    recordHint: () => t("현재 블록이 줄을 지운 뒤에야 과거 블록이 더 깊이 내려갈 수 있게 기록하세요."),
    board: ["####.....#"],
    recording: ["T", "O"],
    playing: ["Z", "O"],
  }),
  // 받침은 현재·과거 블록 무엇이든 된다. 왼쪽 빈칸은 바닥까지 비어 있어 받침 없이는 3번째 줄에 닿지 않는다.
  revise(platformV2, {
    recordHint: () =>
      t("왼쪽 빈칸은 바닥까지 비어 있어요. 과거 블록이 아래에서 3번째 줄 높이에 걸리도록 받침을 계획하며 기록하세요."),
    goal: () => t("과거 블록으로 아래에서 3번째 줄을 채워 지우세요. 받침은 어느 블록이든 괜찮아요."),
    success: () => t("과거 블록이 받침 위에 걸려 아래에서 3번째 줄을 지웠어요!"),
    miss: () => t("과거 블록이 아래에서 3번째 줄을 지우지 못했어요."),
    clears: ({ current, echoRows }) => !current.lines && echoRows.includes(HEIGHT - 3),
  }),
  revise(SIX_MOVE_STAGES[3], {
    recordHint: () => t("한 턴에 지울 줄이 두 개 필요해요. 현재 블록과 과거 블록이 하나씩 맡을 줄을 남겨 두세요."),
    recording: ["I", "I"],
    playing: ["J", "I"],
  }),
  // 4단계와 6수 판 비우기 사이의 다리: 세 수로 시작 판의 회색 줄을 모두 지운다(판 비우기 연습).
  // 해법은 모두 세 번째 턴에 끝난다. 아무렇게나 기록하면 약 3.5%만 풀 길이 남는다(4단계 5.7%, 6수 단계보다 쉽다).
  {
    id: "time-shift-6",
    version: 1,
    title: () => t("회색 줄 걷어내기"),
    recordHint: () =>
      t("회색 줄 세 개를 두 플레이의 블록 여섯 개로 지워요. 과거 블록이 맡을 빈칸을 남기며 기록하세요."),
    goal: () => t("세 번째 턴까지 회색 블록을 모두 지우세요."),
    success: () => t("회색 블록을 모두 지웠어요!"),
    miss: () => t("마지막 과거 블록이 떨어진 뒤 회색 블록이 남았어요."),
    board: ["###..#####", "...#######", "...#######"],
    recording: ["S", "I", "S"],
    playing: ["I", "T", "J"],
    clears: ({ board }) => !board.cells.includes(GARBAGE),
    hopeless: garbageHopeless,
  },
  // 다리 단계와 6수 판 비우기 사이를 4수·5수 걷어내기로 잇는다. 판은 회색 지형을 두 플레이의 블록으로 평평하게
  // 메우는 모양이고, 둘 다 마지막 턴 전에는 끝나는 해법이 없다(tools/time-shift-analyze.mjs의 earliestFinish).
  // 아무렇게나 기록하면 4수 약 2.8%, 5수 약 0.2%만 풀 길이 남는다(다리 단계 약 3%, 6수 단계는 거의 0).
  // 4수는 다리 단계와 비율이 비슷하지만 계획할 수가 하나 더 길다.
  {
    id: "time-shift-7",
    version: 1,
    title: () => t("골짜기 메우기"),
    recordHint: () =>
      t("골짜기를 두 플레이의 블록 여덟 개로 메워요. 과거 블록이 다시 떨어질 열을 비워 두며 기록하세요."),
    goal: () => t("네 번째 턴까지 회색 블록을 모두 지우세요."),
    success: () => t("골짜기를 메워 회색 블록을 모두 지웠어요!"),
    miss: () => t("마지막 과거 블록이 떨어진 뒤 회색 블록이 남았어요."),
    board: ["#........#", "#.......##", "##....####", "##....####"],
    recording: ["O", "O", "J", "I"],
    playing: ["Z", "O", "I", "S"],
    clears: ({ board }) => !board.cells.includes(GARBAGE),
    hopeless: garbageHopeless,
  },
  {
    id: "time-shift-8",
    version: 1,
    title: () => t("비탈 메우기"),
    recordHint: () =>
      t(
        "높은 비탈 오른쪽을 두 플레이의 블록 열 개로 평평하게 메워요. 과거 블록이 떨어질 열을 끝까지 비워 두며 기록하세요."
      ),
    goal: () => t("다섯 번째 턴까지 회색 블록을 모두 지우세요."),
    success: () => t("비탈을 메워 회색 블록을 모두 지웠어요!"),
    miss: () => t("마지막 과거 블록이 떨어진 뒤 회색 블록이 남았어요."),
    board: ["#.........", "#.........", "#####.....", "#####.....", "######...."],
    recording: ["T", "O", "O", "Z", "Z"],
    playing: ["Z", "S", "T", "J", "Z"],
    clears: ({ board }) => !board.cells.includes(GARBAGE),
    hopeless: garbageHopeless,
  },
  SIX_MOVE_STAGES[4],
];

/** @param {string} id @param {number} [version] */
export const findTimeShiftStage = (id, version) => {
  if (version === undefined) return TIME_SHIFT_STAGES.find(stage => stage.id === id);
  return [firstStageV1, ...SIX_MOVE_STAGES, firstDuetV3, platformV2, ...TIME_SHIFT_STAGES].find(
    stage => stage.id === id && stage.version === version
  );
};

/** 한 플레이에 놓는 블록 수. 두 플레이의 수는 같다. @param {Stage} stage */
export const timeShiftTurns = stage => stage.recording.length;

/** @param {unknown} value @returns {value is Move[]} */
export const validTimeShiftMoves = (value, stage = TIME_SHIFT_STAGES[0]) =>
  Array.isArray(value) &&
  value.length === timeShiftTurns(stage) &&
  stage.recording.every((type, index) => {
    const move = value[index];
    if (move?.type !== type || !Number.isInteger(move.x) || ![0, 1, 2, 3].includes(move.rot)) return false;
    return srs.cells(move.type, move.rot).every(([x]) => move.x + x >= 0 && move.x + x < WIDTH);
  });

// 줄 삭제 순서에 맞춰 현재 플레이 블록이 남은 줄도 보드와 함께 내린다.
const collapsePresentRows = (presentRows, rows) => {
  for (const y of rows) {
    presentRows.copyWithin(1, 0, y);
    presentRows[0] = 0;
  }
};

// 지운 줄만큼 칸 표시도 한 줄씩 내린다(collapsePresentRows의 칸 버전).
const collapseCells = (cells, rows) => {
  for (const y of rows) {
    cells.copyWithin(WIDTH, 0, y * WIDTH);
    cells.fill(0, 0, WIDTH);
  }
};

/** 과거 블록이 보이는 판 위에만 걸리면 현재 블록의 고정 아웃처럼 이어 갈 수 없다. */
const overflows = landing => landing.cells.every(([, y]) => y < HEIGHT - VISIBLE_ROWS);

/** @param {Stage} stage @param {Board} board @param {Move} move */
const resolveEcho = (stage, board, current, move, turn, presentRows) => {
  const landing = timeShiftLanding(board, move);
  if (!landing || overflows(landing)) return null;

  for (const [, y] of current.cells) presentRows[y] = 1;
  collapsePresentRows(presentRows, current.rows);
  const beforeEcho = copyBoard(board);
  const clearedCells = [];
  const rows = placeAndClear(board, move, landing.y, (_row, cells) => clearedCells.push(cells));
  const cleared = stage.clears({
    beforeEcho,
    board,
    move,
    landingY: landing.y,
    current,
    echoRows: rows,
    turn,
    presentRows,
  });
  collapsePresentRows(presentRows, rows);
  return { landing, beforeEcho, rows, clearedCells, cleared };
};

/**
 * 현재 블록을 지금 자세 그대로 내려놓았을 때의 한 턴을 보드 사본에서 계산한다. 원래 보드와 줄 표시는 바꾸지 않는다.
 * 실제 턴과 같은 착지·삭제·목표 규칙을 쓰므로 예상 착지와 단계 분석이 실제 플레이와 어긋나지 않는다.
 * @param {Stage} stage @param {Board} board @param {{ type: PieceType, x: number, y: number, rot: number }} active
 * @param {Move} move @param {number} turn @param {Uint8Array} presentRows
 */
export const simulateTimeShiftTurn = (stage, board, active, move, turn, presentRows) => {
  const next = copyBoard(board);
  const placed = timeShiftLanding(next, active, active.y);
  if (!placed) return null;
  const clearedCells = [];
  const rows = placeAndClear(next, active, placed.y, (_row, cells) => clearedCells.push(cells));
  const current = { cells: placed.cells, rows, lines: rows.length, clearedCells };
  const lockOut = !rows.length && placed.cells.every(([, y]) => y < HEIGHT - VISIBLE_ROWS);
  const nextRows = presentRows.slice();
  const echo = resolveEcho(stage, next, current, move, turn, nextRows);
  return { board: next, presentRows: nextRows, current, lockOut, echo };
};

/** 단계의 시작 판을 보드에 깐다 @param {Board} board @param {Stage} stage */
const fillStageBoard = (board, stage) => {
  for (const [row, pattern] of stage.board.entries()) {
    for (let x = 0; x < WIDTH; x++) {
      if (pattern[x] === "#") set(board, x, HEIGHT - stage.board.length + row, GARBAGE);
    }
  }
  return board;
};

/** 위에서 회전·좌우 이동만 하고 곧장 떨어뜨려 닿는 자리(스폰 높이에서 출발) */
const dropPlacements = (board, type) => {
  const start = spawnOf(board, srs, type);
  const out = [];
  for (const rot of [0, 1, 2, 3]) {
    const shape = srs.cells(type, rot);
    for (let x = -3; x < WIDTH; x++) {
      if (collides(board, shape, x, start.y)) continue;
      let y = start.y;
      while (!collides(board, shape, x, y + 1)) y++;
      out.push({ x, y, rot });
    }
  }
  return out;
};

/**
 * 기록한 과거 수로 두 번째 플레이의 목표를 이룰 수 있는가. 현재 블록은 실제 조작으로 닿는 자리만 놓아 본다:
 * 먼저 곧장 떨어뜨리는 자리만으로 빠르게 찾고, 못 찾으면 이동·회전·소프트 드롭(엔진과 같은 벽 차기)까지 넓힌다.
 * 살펴볼 양이 limit을 넘거나 탐색을 잘라 냈으면 모른다(null).
 * @param {Stage} stage @param {Move[]} past @returns {boolean | null}
 */
export const timeShiftSolvable = (stage, past, limit = 200000) => {
  const turns = timeShiftTurns(stage);
  const search = full => {
    const budget = { left: limit };
    const seen = new Set();
    let unknown = false;
    /** @param {Board} board @param {Uint8Array} presentRows @param {number} turn */
    const solve = (board, presentRows, turn) => {
      const type = stage.playing[turn - 1];
      const placements = full
        ? reachable(board, srs, type, [spawnOf(board, srs, type)], { half: true, budget }).placements
        : dropPlacements(board, type);
      if (!full) budget.left -= placements.length;
      if (budget.left <= 0) return (unknown = true), false;
      const tried = new Set();
      for (const { x, y, rot } of placements) {
        const at = `${x},${y},${rot}`;
        if (tried.has(at)) continue;
        tried.add(at);
        const result = simulateTimeShiftTurn(stage, board, { type, x, y, rot }, past[turn - 1], turn, presentRows);
        if (!result || result.lockOut || !result.echo) continue;
        if (result.echo.cleared) return true;
        if (turn === turns) continue;
        if (stage.hopeless?.(result.board, 2 * (turns - turn))) continue;
        if (stage.searchRows && result.board.cells.subarray(0, (HEIGHT - stage.searchRows) * WIDTH).some(Boolean)) {
          // 잘라 낸 갈래가 있으면 "못 찾음"은 "풀 수 없음"이 아니다
          unknown = true;
          continue;
        }
        // 같은 판·같은 줄 표시에 다른 순서로 와도 다시 찾지 않는다
        const key = `${turn}:${result.board.cells.join("")}:${result.presentRows.join("")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (solve(result.board, result.presentRows, turn + 1)) return true;
        if (budget.left <= 0) return (unknown = true), false;
      }
      return false;
    };
    const found = solve(fillStageBoard(createBoard(), stage), new Uint8Array(HEIGHT), 1);
    return found ? true : unknown ? null : false;
  };
  return search(false) || search(true);
};

/** @param {Move[] | null} past @param {"official" | "friend" | "demo"} source */
export const timeShiftMode = (past = null, stage = TIME_SHIFT_STAGES[0], source = "official") => {
  const echo = past !== null;
  const demo = source === "demo";
  const turns = demo ? 1 : timeShiftTurns(stage);
  const goal = stage.goal();
  return {
    id: stage.id,
    timeShift: stage,
    timeShiftSource: source,
    past,
    name: demo
      ? t("한 수 체험")
      : source === "friend"
        ? t("친구 도전 · {stage}", { stage: stage.title() })
        : t("시간차 · {stage}", { stage: stage.title() }),
    description: demo
      ? t("현재 O를 옮겨 점선이 바뀌는지 보고, 두 O로 아래 줄을 채우세요.")
      : echo
        ? `${goal} ${t("점선은 과거 블록의 착지예요.")}`
        : stage.recordHint(),
    rules: demo ? demoRules : rules,
    sequence: echo ? stage.playing : stage.recording,
    // 시간은 기록에 쓰지 않으므로 진행 수만 보인다
    hud: ["lines"],
    noReplay: true,
    gravityFor: () => 0,
    isRecordable: () => false,
    formatRecord: () => "",
    setup(state) {
      fillStageBoard(state.board, stage);
      state.timeShift = {
        past,
        turns,
        moves: [],
        activePosition: "",
        preview: null,
        blocked: null,
        echoLines: 0,
        presentRows: new Uint8Array(HEIGHT),
        // 과거 블록이 놓인 칸. 렌더러가 현재 블록과 구분해 표시한다
        pastCells: new Uint8Array(WIDTH * HEIGHT),
        cleared: false,
      };
    },
    onLock(state, current, events, active) {
      const shift = state.timeShift;
      shift.preview = null;
      if (!echo) {
        shift.moves.push({ type: active.type, x: active.x, rot: active.rot });
        return;
      }
      const turn = state.stats.pieces;
      const move = past[turn - 1];
      collapseCells(shift.pastCells, current.rows ?? []);
      const result = resolveEcho(stage, state.board, current, move, turn, shift.presentRows);
      if (!result) {
        // 막힌 열이 없으면 보이는 판 위로 넘친 것이다
        shift.blocked = srs
          .cells(move.type, move.rot)
          .filter(([x, y]) => collides(state.board, [[x, y]], move.x, ENTRY_Y))
          .map(([x]) => move.x + x + 1);
        return;
      }
      const { landing, beforeEcho, rows, clearedCells, cleared } = result;
      for (const [x, y] of landing.cells) shift.pastCells[y * WIDTH + x] = 1;
      collapseCells(shift.pastCells, rows);
      shift.echoLines += rows.length;
      state.stats.lines += rows.length;
      shift.cleared = cleared;
      events.push({
        type: "echoLock",
        piece: move.type,
        cells: landing.cells,
        distance: landing.y - ENTRY_Y,
        turn,
        beforeEcho,
        rows,
        clearedCells,
        lines: rows.length,
      });
    },
    onFrame(state) {
      if (!echo || !state.active || state.stats.pieces >= turns) return;
      const active = state.active;
      const key = `${state.stats.pieces}:${active.x}:${active.y}:${active.rot}`;
      const shift = state.timeShift;
      if (key === shift.activePosition) return;
      shift.activePosition = key;
      const turn = state.stats.pieces + 1;
      const result = simulateTimeShiftTurn(stage, state.board, active, past[turn - 1], turn, shift.presentRows);
      shift.preview = result?.echo ? { ...result.echo.landing, cleared: result.echo.cleared && !result.lockOut } : null;
    },
    check(state) {
      if (state.timeShift.blocked) return { result: "echoBlocked" };
      if (state.timeShift.cleared) return { result: "clear" };
      if (state.stats.pieces >= turns) return { result: echo ? "fail" : "rewind" };
      return null;
    },
    hudLines(state) {
      return {
        label: demo ? t("한 수 체험") : echo ? t("두 번째 플레이") : t("첫 번째 플레이"),
        value: `${state.stats.pieces} / ${turns}`,
      };
    },
    hudTime: state => ({ label: t("시간"), frames: state.frame }),
    summary(state) {
      const turn = state.stats.pieces;
      if (state.over === "rewind")
        return {
          title: t("{n}수를 기록했어요", { n: turns }),
          detail: t("되감으면 시작 판으로 돌아가요. 현재 블록을 놓을 때마다 과거 블록 하나가 떨어져요."),
        };
      if (demo) {
        return state.over === "clear"
          ? { title: t("성공!"), detail: t("현재 O와 과거 O가 빈칸 네 칸을 나눠 채웠어요.") }
          : { title: t("실패"), detail: t("왼쪽에서 세 번째 칸에 현재 O의 왼쪽을 맞춰 보세요.") };
      }
      if (state.over === "clear") return { title: t("성공!"), detail: stage.success() };
      const detail =
        state.over === "echoBlocked"
          ? state.timeShift.blocked.length
            ? t("{n}번째 과거 블록의 진입이 막혔어요. 막힌 열: {columns}번.", {
                n: turn,
                columns: [...new Set(state.timeShift.blocked)].sort((a, b) => Number(a) - Number(b)).join(", "),
              })
            : t("{n}번째 과거 블록이 보이는 판 위에 걸렸어요.", { n: turn })
          : state.over === "blockOut" || state.over === "lockOut"
            ? t("{n}번째 현재 블록을 놓을 공간이 부족해요.", { n: turn + Number(state.over === "blockOut") })
            : t("{n}턴 종료 · {reason}", { n: turn, reason: stage.miss() });
      return { title: t("실패"), detail };
    },
  };
};

// 체험은 6수 첫 합주의 첫 턴(과거 O와 현재 O)만 쓴다. 저장된 체험도 같은 단계 버전으로 되살린다.
export const timeShiftDemo = (stage = SIX_MOVE_STAGES[0]) => {
  const past = stage.recording.map((type, i) => ({ type, x: i === 0 ? 0 : 3, rot: 0 }));
  return timeShiftMode(past, stage, "demo");
};
