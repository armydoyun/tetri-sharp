// 풀이 Worker 묶음: 시간차 판정처럼 t()를 쓰는 모듈을 불러도 영어 사전이 한 번 더 들어가지 않는다(본 스크립트에 이미 있다).
import assert from "node:assert/strict";
import test from "node:test";
import { buildSolverWorker } from "../../tools/build.mjs";
import { EN } from "../../js/i18n/en.js";

test("풀이 Worker 묶음에는 영어 사전이 들어가지 않는다", async () => {
  const source = await buildSolverWorker();
  assert.ok(source.includes("time-shift"), "시간차 판정이 Worker에 있다");
  for (const text of [EN["두 플레이 순서"], EN["회색 줄 걷어내기"], EN["시간차 · {stage}"]]) {
    assert.ok(text && !source.includes(text), text);
  }
  assert.ok(source.length < 60_000, `${source.length}`);
});
