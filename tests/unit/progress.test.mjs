import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createPracticeProgress } from "../../js/storage/practice-progress.js";
import { TREND_LIMIT, createTrend } from "../../js/storage/trend.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { SPRINT_100, SPRINT_40, findMode } from "../../js/modes/index.js";
import { MODERN, RETRO } from "../../js/rules/presets.js";

test("힌트 없이 완료한 훈련과 퍼즐 진행도, 규칙별 추이 기록이 백업으로 이동한다", () => {
  const store = createStore(memoryBackend());
  const progress = createPracticeProgress(store);
  progress.mark("downstack-1", true);
  assert.equal(progress.read()["downstack-1"], "clear");
  progress.mark("downstack-1");
  progress.mark("downstack-1", true);
  progress.mark("finesse-lesson-1");
  store.set("puzzle:cleared", [1, 3, 3, 99]);
  const trend = createTrend(store);
  for (let frames = 1; frames <= TREND_LIMIT + 5; frames++) trend.add(SPRINT_40, MODERN, { frames, date: "d" });
  trend.add(SPRINT_100, MODERN, { frames: 900, date: "d" });

  const fresh = createStore(memoryBackend());
  assert.ok(restoreBackup(fresh, parseBackup(createBackup(store), findMode)));
  assert.deepEqual(createPracticeProgress(fresh).read(), { "downstack-1": "no-hints", "finesse-lesson-1": "no-hints" });
  assert.deepEqual(fresh.get("puzzle:cleared", null), [1, 3]);
  const runs = createTrend(fresh).list(SPRINT_40, MODERN);
  assert.equal(runs.length, TREND_LIMIT);
  assert.equal(runs[0].value, 6);
  assert.deepEqual(createTrend(fresh).list(SPRINT_40, RETRO), []);
  assert.equal(createTrend(fresh).list(SPRINT_100, MODERN)[0].value, 900);
});

test("진행도가 없는 백업을 불러오면 진행도와 추이 기록을 비운다", () => {
  const store = createStore(memoryBackend());
  createPracticeProgress(store).mark("intro-1");
  createTrend(store).add(SPRINT_40, MODERN, { frames: 125, date: "d" });
  const empty = createBackup(createStore(memoryBackend()));
  assert.ok(restoreBackup(store, parseBackup(empty, findMode)));
  assert.deepEqual(createPracticeProgress(store).read(), {});
  assert.deepEqual(createTrend(store).list(SPRINT_40, MODERN), []);
});
