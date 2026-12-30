// 기록 추이: 모드×규칙마다 최근 50판의 대표 수치(mode.record.metric)와 날짜. 기록 화면의 선 그래프가 읽는다.
// 더하는 판은 기록표에 넣는 판과 같다(app/finish.js): 끝까지 못 한 스프린트·파내기, 너무 일찍 끝난 판,
// 대전·퍼즐은 들어오지 않는다. 오늘의 도전처럼 기록 화면에서 고를 수 없는 모드도 남기지 않는다.
import { RECORD_MODES } from "../modes/index.js";
import { recordKey } from "./records.js";

export const TREND_KEY = "records:trend";
export const TREND_LIMIT = 50;
/** 저장 공간을 지키는 표 수 한도. 넘치면 가장 오래 안 한 모드·규칙부터 버린다 */
const MAX_TABLES = 150;
const KEY = /^([\w-]{1,40})\|(?:modern|retro|arcade|custom-[\w-]{1,33})$/;
const MODE_IDS = new Set(RECORD_MODES.map(mode => mode.id));

/** @typedef {{ value: number, date: string }} TrendRun */

const isRun = run =>
  Number.isFinite(run?.value) && run.value >= 0 && typeof run.date === "string" && run.date.length <= 40;

/** @returns {Record<string, TrendRun[]>} */
export const sanitizeTrend = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .flatMap(([key, list]) => {
        if (!MODE_IDS.has(KEY.exec(key)?.[1]) || !Array.isArray(list)) return [];
        const runs = list
          .filter(isRun)
          .slice(-TREND_LIMIT)
          .map(({ value, date }) => ({ value, date }));
        return runs.length ? [[key, runs]] : [];
      })
      .slice(-MAX_TABLES)
  );
};

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createTrend = store => {
  const read = () => sanitizeTrend(store.get(TREND_KEY, null));
  return {
    /** 오래된 판부터 */
    list: (mode, rules) => read()[recordKey(mode, rules)] ?? [],
    /** @param {Record<string, any>} entry 기록표에 넣은 항목 */
    add(mode, rules, entry) {
      const all = read();
      const key = recordKey(mode, rules);
      const runs = [...(all[key] ?? []), { value: entry[mode.record.metric], date: entry.date }];
      // 방금 둔 표를 맨 뒤로 → 한도를 넘으면 오래 안 한 표가 먼저 빠진다
      delete all[key];
      all[key] = runs;
      return store.set(TREND_KEY, sanitizeTrend(all));
    },
  };
};
