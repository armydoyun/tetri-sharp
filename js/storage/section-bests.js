// Master 최고 구간 기록: 100레벨 구간마다 가장 빨랐던 시간(프레임). 한 판의 기록이 아니라 구간별 최고라 판마다 섞인다.
// 키는 기록표와 같은 "모드|규칙 id" → 규칙이 다르면 따로 센다.
import { recordKey } from "./records.js";

export const SECTION_BESTS_KEY = "section:best";
const MAX_SECTIONS = 10;
const MAX_TABLES = 100;
const KEY = /^master\|(?:modern|retro|arcade|custom-[\w-]{1,33})$/;

const frames = value => (Number.isSafeInteger(value) && value > 0 ? value : null);

/** @returns {Record<string, (number | null)[]>} */
export const sanitizeSectionBests = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .slice(-MAX_TABLES)
      .flatMap(([key, list]) => {
        if (!KEY.test(key) || !Array.isArray(list)) return [];
        const bests = list.slice(0, MAX_SECTIONS).map(frames);
        return bests.some(value => value !== null) ? [[key, bests]] : [];
      })
  );
};

/** 누적 프레임(구간에 닿은 시각) → 구간마다 걸린 프레임 @param {readonly number[]} reached */
export const sectionTimes = reached => reached.map((frame, i) => frame - (reached[i - 1] ?? 0));

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createSectionBests = store => {
  const read = () => sanitizeSectionBests(store.get(SECTION_BESTS_KEY, null));
  const list = (mode, rules) => read()[recordKey(mode, rules)] ?? [];
  return {
    list,
    /**
     * 끝낸 구간들로 최고를 고친다.
     * @param {readonly number[]} reached 구간 끝에 닿은 프레임
     * @returns {(number | null)[]} 고치기 전의 최고(결과 화면의 비교 상대)
     */
    update(mode, rules, reached) {
      const previous = list(mode, rules);
      const times = sectionTimes(reached);
      if (!times.length) return previous;
      const length = Math.max(previous.length, times.length);
      const next = Array.from({ length }, (_, i) => {
        const best = previous[i] ?? null;
        const time = times[i] ?? null;
        return time !== null && (best === null || time < best) ? time : best;
      });
      const all = read();
      all[recordKey(mode, rules)] = next;
      store.set(SECTION_BESTS_KEY, sanitizeSectionBests(all));
      return previous;
    },
  };
};
