import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createPracticeProgress } from "../../js/storage/practice-progress.js";
import { createSprintHistory, recentSprintMedian } from "../../js/storage/sprint-history.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { SPRINT_100, SPRINT_40, findMode } from "../../js/modes/index.js";
import { MODERN, RETRO } from "../../js/rules/presets.js";

test("힌트 없이 완료한 훈련과 퍼즐 진행도, 규칙별 Sprint 시도가 백업으로 이동한다", () => {
  const store = createStore(memoryBackend());
  const progress = createPracticeProgress(store);
  progress.mark("downstack-1", true);
  assert.equal(progress.read()["downstack-1"], "clear");
  progress.mark("downstack-1");
  progress.mark("downstack-1", true);
  progress.mark("finesse-lesson-1");
  store.set("puzzle:cleared", [1, 3, 3, 99]);
  const history = createSprintHistory(store);
  for (let frames = 1; frames <= 25; frames++) history.add(SPRINT_40, MODERN, frames, frames % 2 === 0);
  history.add(SPRINT_40, RETRO, 100, false);
  history.add(SPRINT_100, MODERN, 900, true);

  const fresh = createStore(memoryBackend());
  assert.ok(restoreBackup(fresh, parseBackup(createBackup(store), findMode)));
  assert.deepEqual(createPracticeProgress(fresh).read(), { "downstack-1": "no-hints", "finesse-lesson-1": "no-hints" });
  assert.deepEqual(fresh.get("puzzle:cleared", null), [1, 3]);
  const runs = createSprintHistory(fresh).list(SPRINT_40, MODERN);
  assert.equal(runs.length, 20);
  assert.equal(runs[0].frames, 6);
  assert.equal(recentSprintMedian(runs), 20);
  assert.equal(recentSprintMedian(createSprintHistory(fresh).list(SPRINT_40, RETRO)), null);
  assert.equal(createSprintHistory(fresh).list(SPRINT_100, MODERN)[0].frames, 900);
});

test("진행도가 없는 백업을 불러오면 진행도와 Sprint 시도를 비운다", () => {
  const store = createStore(memoryBackend());
  createPracticeProgress(store).mark("intro-1");
  createSprintHistory(store).add(SPRINT_40, MODERN, 125, false);
  const empty = createBackup(createStore(memoryBackend()));
  assert.ok(restoreBackup(store, parseBackup(empty, findMode)));
  assert.deepEqual(createPracticeProgress(store).read(), {});
  assert.deepEqual(createSprintHistory(store).list(SPRINT_40, MODERN), []);
});
