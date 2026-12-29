// 느긋한 무한의 판. 입력 기록이 아니라 판 상태 하나만 저장해, 아무리 오래 해도 크기가 같다(2KB 안쪽).
// 이어서 하기 칸(run:suspended)과 따로라서 다른 판을 해도 남는다. 백업에 담는다.
import { HEIGHT, WIDTH } from "../core/board.js";
import { PIECES } from "../core/pieces.js";
import { PRESETS } from "../rules/presets.js";
import { makeCustomRules } from "../rules/sanitize.js";

export const RELAXED_BOARD_KEY = "relaxed:board";
const VERSION = 1;
/** 생성기를 다시 돌리는 횟수의 상한(초당 2피스로 58일 동안 쉬지 않고 둔 값) */
const MAX_DRAWS = 1e7;

const isCount = v => Number.isSafeInteger(v) && v >= 0;
const isInt = v => Number.isSafeInteger(v);
const isPiece = v => typeof v === "string" && Object.hasOwn(PIECES, v);
const isRecord = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const allCounts = (v, keys) => isRecord(v) && keys.every(k => isCount(v[k]));

const isActive = a =>
  a === null ||
  (isRecord(a) &&
    isPiece(a.type) &&
    [0, 1, 2, 3].includes(a.rot) &&
    isInt(a.x) &&
    a.x >= -4 &&
    a.x < WIDTH &&
    isInt(a.y) &&
    a.y >= -4 &&
    a.y < HEIGHT &&
    [null, "move", "rotate", "drop"].includes(a.lastAction) &&
    isCount(a.kick));

const isSnapshot = (s, queueSize) =>
  isRecord(s) &&
  typeof s.cells === "string" &&
  s.cells.length === WIDTH * HEIGHT &&
  /^[0-8]+$/.test(s.cells) &&
  isActive(s.active) &&
  Array.isArray(s.queue) &&
  s.queue.length === queueSize &&
  s.queue.every(isPiece) &&
  (s.hold === null || isPiece(s.hold)) &&
  typeof s.holdUsed === "boolean" &&
  allCounts(s, ["frame", "prevHeld", "pieceId", "score", "level", "b2b", "draws"]) &&
  s.draws >= queueSize &&
  s.draws <= MAX_DRAWS &&
  isInt(s.are) &&
  Number.isFinite(s.gravityAcc) &&
  isInt(s.combo) &&
  allCounts(s.lock, ["timer", "resets"]) &&
  isInt(s.lock.lowestY) &&
  typeof s.lock.touched === "boolean" &&
  isRecord(s.das) &&
  [-1, 0, 1].includes(s.das.dir) &&
  Number.isFinite(s.das.charge) &&
  Number.isFinite(s.das.arrAcc) &&
  (s.das.kept === undefined || Number.isFinite(s.das.kept)) &&
  isCount(s.safeLock) &&
  allCounts(s.stats, ["pieces", "lines"]) &&
  allCounts(s.tally, ["inputs", "moves", "rotations", "kicks", "holds", "perfect", "maxCombo", "maxB2b"]) &&
  isRecord(s.tally.clears) &&
  Object.values(s.tally.clears).every(isCount) &&
  allCounts(s.persist, ["resets"]);

/** 저장소·백업 파일에서 읽은 값 → 되살려도 되는 판. 이상하면 null */
export const sanitizeRelaxedBoard = raw => {
  if (!isRecord(raw) || raw.v !== VERSION || typeof raw.id !== "string" || !isRecord(raw.rules)) return null;
  if (!isCount(raw.seed) || raw.seed > 0xffffffff) return null;
  const rules = PRESETS[raw.rules.id] ?? makeCustomRules(raw.rules);
  if (!isSnapshot(raw.snapshot, Math.max(1, rules.previewCount))) return null;
  return { v: VERSION, id: raw.id.slice(0, 64), seed: raw.seed, rules, snapshot: raw.snapshot };
};

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createRelaxedBoards = store => ({
  load: () => sanitizeRelaxedBoard(store.get(RELAXED_BOARD_KEY, null)),
  save: ({ id, seed, rules, snapshot }) => store.set(RELAXED_BOARD_KEY, { v: VERSION, id, seed, rules, snapshot }),
  discard: () => store.set(RELAXED_BOARD_KEY, null),
});
