// 기록 추이(P19): 저장·검사·어느 판을 남기는지·그래프 좌표.
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveResult } from "../../js/app/finish.js";
import { MARATHON, SPRINT_40, SURVIVAL } from "../../js/modes/index.js";
import { dailyMode } from "../../js/modes/daily.js";
import { MODERN } from "../../js/rules/presets.js";
import { createRecords } from "../../js/storage/records.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { TREND_KEY, TREND_LIMIT, createTrend, sanitizeTrend } from "../../js/storage/trend.js";
import { trendPoints } from "../../js/ui/trend-chart.js";

test("추이: 모드의 대표 수치와 날짜를 오래된 순서로 50판까지 남긴다", () => {
  const trend = createTrend(createStore(memoryBackend()));
  for (let score = 1; score <= TREND_LIMIT + 2; score++)
    trend.add(MARATHON, MODERN, { score, frames: 9999, date: "d" });
  const runs = trend.list(MARATHON, MODERN);
  assert.equal(runs.length, TREND_LIMIT);
  assert.deepEqual(runs[0], { value: 3, date: "d" });
  assert.deepEqual(runs.at(-1), { value: TREND_LIMIT + 2, date: "d" });
});

test("추이: 깨진 값은 버리고, 저장 공간이 모자라도 멈추지 않는다", () => {
  for (const raw of [null, 5, "x", [], { "sprint40|modern": "x" }, { "nope|modern": [{ value: 1, date: "d" }] }])
    assert.deepEqual(sanitizeTrend(raw), {});
  assert.deepEqual(
    sanitizeTrend({ "sprint40|modern": [null, { value: NaN, date: "d" }, { value: 2, date: "d", extra: 1 }] }),
    { "sprint40|modern": [{ value: 2, date: "d" }] }
  );
  const backend = memoryBackend();
  backend.setItem(`tetrisharp:${TREND_KEY}`, "{깨짐");
  assert.deepEqual(createTrend(createStore(backend)).list(SPRINT_40, MODERN), []);
  const full = createStore({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  assert.equal(createTrend(full).add(SPRINT_40, MODERN, { frames: 1, date: "d" }), false);
});

test("추이에는 기록표에 넣는 판만 남는다: 못 끝낸 판·너무 이른 판·오늘의 도전은 빠진다", () => {
  const store = createStore(memoryBackend());
  const trend = createTrend(store);
  const stores = {
    records: createRecords(store),
    trend,
    achievements: { evaluate: () => [] },
    achievementContext: () => ({}),
    replays: { saveLast: () => {}, saveRanked: () => {} },
  };
  const finish = (mode, over, frame, pieces, lines) =>
    saveResult(
      {
        mode,
        rules: MODERN,
        state: { over, frame, score: 0, level: 1, stats: { pieces, lines } },
        splits: [],
        playerName: "",
        reviewPractice: false,
        guided: false,
        usedHint: false,
        versus: null,
        recorder: null,
      },
      stores
    );
  finish(SPRINT_40, "blockOut", 3600, 50, 20);
  finish(SURVIVAL, "blockOut", 600, 6, 0);
  const daily = dailyMode("2026-12-29");
  finish(daily, "timeUp", 7200, 200, 60);
  assert.equal(store.get(TREND_KEY, null), null);
  finish(SPRINT_40, "clear", 3000, 101, 40);
  assert.equal(trend.list(SPRINT_40, MODERN)[0].value, 3000);
});

test("추이 그래프 좌표: 좋은 값이 위, 판이 하나면 가운데, 모두 같으면 가운데 높이", () => {
  const [slow, fast] = trendPoints([100, 50], "asc");
  assert.ok(fast[1] < slow[1] && slow[0] < fast[0]);
  const [low, high] = trendPoints([50, 100], "desc");
  assert.ok(high[1] < low[1]);
  assert.deepEqual(trendPoints([7], "desc"), [[50, 20]]);
  assert.deepEqual(
    trendPoints([3, 3], "asc").map(p => p[1]),
    [20, 20]
  );
});
