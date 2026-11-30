/** 이 기기 시간대 기준 날짜 "YYYY-MM-DD" */
export const dateKey = (date = new Date()) => {
  const p = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
};

/** 오늘부터 최근 count일의 로컬 달력 날짜. */
export const recentDailyKeys = (date = new Date(), count = 7) => {
  const day = new Date(date);
  day.setHours(12, 0, 0, 0);
  return Array.from({ length: count }, () => {
    const key = dateKey(day);
    day.setDate(day.getDate() - 1);
    return key;
  });
};

/** 날짜 → 32비트 시드(FNV-1a). 같은 날짜면 어디서나 같은 값 */
export const dailySeed = key => {
  let h = 0x811c9dc5;
  for (const ch of `tetri-sharp-daily-${key}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
};

export const isDailyPuzzleDate = key =>
  typeof key === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(key) &&
  Number.isFinite(Date.parse(key)) &&
  new Date(key).toISOString().slice(0, 10) === key;

export const dailyPuzzleSeed = key => dailySeed(`puzzle-v1:${key}`);
