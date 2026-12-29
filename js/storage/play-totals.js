// 누적 통계: 끝까지 둔 판이 센 값(state.stats·state.tally)을 더한다. 업적 합계(achievements:totals)와 따로다 —
// 업적은 기본 규칙 판만 세고 "기록 지우기"에도 남지만, 누적 통계는 규칙을 가리지 않고 지우기에 함께 지워진다.
// 더하는 때는 판이 끝날 때(app/finish.js) 한 곳뿐이라, 중간에 그만둔 판은 빠지고 이어서 한 판은 한 번만 센다.

export const PLAY_TOTALS_KEY = "play:totals";
export const PLAY_TOTAL_FIELDS = Object.freeze(["games", "frames", "pieces", "lines", "quads", "tspins", "perfect"]);
const MAX = 1e12;

const count = value => (Number.isSafeInteger(value) && value >= 0 ? Math.min(value, MAX) : 0);

/** @returns {Record<string, number>} */
export const sanitizePlayTotals = raw =>
  Object.fromEntries(PLAY_TOTAL_FIELDS.map(field => [field, count(raw?.[field])]));

/** 이 판이 더하는 값. 4줄 삭제와 줄을 지운 T-spin(Mini 포함)은 판 통계의 줄 삭제 종류에서 센다 */
const gameTotals = state => {
  const clears = state.tally?.clears ?? {};
  const tspins = Object.entries(clears).reduce(
    (sum, [key, n]) => sum + (/^(?:mini|full)-[1-4]$/.test(key) ? count(n) : 0),
    0
  );
  return {
    games: 1,
    frames: state.frame,
    pieces: state.stats.pieces,
    lines: state.stats.lines,
    quads: count(clears["none-4"]),
    tspins,
    perfect: count(state.tally?.perfect),
  };
};

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createPlayTotals = store => {
  const read = () => sanitizePlayTotals(store.get(PLAY_TOTALS_KEY, null));
  return {
    read,
    /** @param {any} state 끝난 판의 엔진 상태 */
    add(state) {
      const totals = read();
      const add = gameTotals(state);
      for (const field of PLAY_TOTAL_FIELDS) totals[field] = count(totals[field] + count(add[field]));
      return store.set(PLAY_TOTALS_KEY, totals);
    },
  };
};
