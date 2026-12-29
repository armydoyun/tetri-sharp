import { recordKey } from "./records.js";

export const SPRINT_HISTORY_KEY = "sprint:history";
const SPRINT_HISTORY_LIMIT = 20;
/** 분량 3가지 × 규칙 조합 */
const MAX_TABLES = 150;
const KEY = /^sprint(?:20|40|100)\|(?:modern|retro|arcade|custom-[\w-]{1,33})$/;

export const sanitizeSprintHistory = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .slice(-MAX_TABLES)
      .flatMap(([key, attempts]) => {
        if (!KEY.test(key) || !Array.isArray(attempts)) return [];
        const runs = attempts
          .filter(run => run && Number.isSafeInteger(run.frames) && run.frames > 0 && typeof run.cleared === "boolean")
          .slice(-SPRINT_HISTORY_LIMIT)
          .map(({ frames, cleared }) => ({ frames, cleared }));
        return runs.length ? [[key, runs]] : [];
      })
  );
};

/** 키는 기록표와 같은 "모드|규칙 id" */
export const createSprintHistory = store => {
  const read = () => sanitizeSprintHistory(store.get(SPRINT_HISTORY_KEY, null));
  return {
    list: (mode, rules) => read()[recordKey(mode, rules)] ?? [],
    /** 이 모드에 최근 판이 있는 규칙 id들 */
    rulesIds: mode =>
      Object.keys(read())
        .filter(key => key.startsWith(`${mode.id}|`))
        .map(key => key.slice(mode.id.length + 1)),
    add(mode, rules, frames, cleared) {
      const history = read();
      const key = recordKey(mode, rules);
      const runs = [...(history[key] ?? []), { frames, cleared }];
      delete history[key];
      history[key] = runs;
      return store.set(SPRINT_HISTORY_KEY, sanitizeSprintHistory(history));
    },
  };
};

export const recentSprintMedian = attempts => {
  const frames = attempts
    .filter(run => run.cleared)
    .slice(-5)
    .map(run => run.frames)
    .sort((a, b) => a - b);
  const mid = Math.floor(frames.length / 2);
  if (!frames.length) return null;
  return frames.length % 2 ? frames[mid] : (frames[mid - 1] + frames[mid]) / 2;
};
