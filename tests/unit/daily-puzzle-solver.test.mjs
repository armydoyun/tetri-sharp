// Worker를 못 쓰는 환경의 오늘의 퍼즐 생성(js/app/solver.js). Node에는 Worker 전역이 없어 대비 경로가 돈다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSolver } from "../../js/app/solver.js";
import { runPuzzleTask } from "../../js/modes/puzzle-task.js";

test("Worker가 없으면 화면 스레드에서 나눠 만들고, 결과는 Worker의 작업과 같다", async () => {
  assert.equal(typeof Worker, "undefined");
  const solver = createSolver();
  let ticks = 0;
  const timer = setInterval(() => ticks++, 1);
  const day = await solver.generateDaily("2026-12-28").promise;
  clearInterval(timer);
  assert.deepEqual(day, runPuzzleTask({ type: "daily", key: "2026-12-28" }));
  assert.ok(ticks > 0, "생성하는 사이에 다른 작업이 돈다");
  assert.equal(await solver.generateDaily("없는 날짜").promise, null);
});

test("Worker가 없는 생성도 취소하면 undefined로 끝난다(시작 전·도중)", async () => {
  const solver = createSolver();
  for (const wait of [0, 80]) {
    const job = solver.generateDaily("2026-12-26");
    await new Promise(resolve => setTimeout(resolve, wait));
    job.cancel();
    assert.equal(await job.promise, undefined, `${wait}ms 뒤 취소`);
  }
});
