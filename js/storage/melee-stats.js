// 생존전 전적: 상대 수·난이도마다 판 수·최고 순위·최다 KO. 열쇠는 modes/melee.js의 meleeStatKey("7-hard").
// 저장해 둔 값과 백업 파일은 믿지 않고 다시 만든다.
import { COUNTS } from "../modes/melee.js";

export const MELEE_STATS_KEY = "versus:melee";

const MAX_GAMES = 1e6;
const int = (v, min, max) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : null);

/** @returns {Record<string, { played: number, bestRank: number, bestKo: number }>} */
export const sanitizeMeleeStats = raw => {
  /** @type {Record<string, { played: number, bestRank: number, bestKo: number }>} */
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  // 상대 수 2가지 × 난이도 7 = 14칸
  for (const [key, value] of Object.entries(raw).slice(0, 40)) {
    const count = Number(/^(\d)-[a-z-]{1,20}$/.exec(key)?.[1]);
    if (!COUNTS.includes(count) || !value || typeof value !== "object") continue;
    const played = int(value.played, 1, MAX_GAMES);
    const bestRank = int(value.bestRank, 1, count + 1);
    const bestKo = int(value.bestKo, 0, count);
    if (played === null || bestRank === null || bestKo === null) continue;
    out[key] = { played, bestRank, bestKo };
  }
  return out;
};

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createMeleeStats = store => {
  const read = () => sanitizeMeleeStats(store.get(MELEE_STATS_KEY, {}));
  return {
    read,
    /** 끝난 판 하나 @param {string} key @param {{ rank: number, kos: number }} result */
    add(key, { rank, kos }) {
      const all = read();
      const s = all[key];
      all[key] = {
        played: (s?.played ?? 0) + 1,
        bestRank: Math.min(s?.bestRank ?? rank, rank),
        bestKo: Math.max(s?.bestKo ?? 0, kos),
      };
      store.set(MELEE_STATS_KEY, all);
    },
  };
};
