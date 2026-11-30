// 오늘의 퍼즐 여러 날을 스레드 여러 개로 만든다(견본 페이지 빌드용). 서로 참고하는 날짜 묶음(generationGroup)끼리만
// 한 스레드에서 차례로 만들므로 generateSample과 결과가 같다. 날마다 수 초 걸리는 어려움 후보 탐색을 나눠 돌린다.
import os from "node:os";
import { Worker } from "node:worker_threads";
import { dayKey, generationGroup } from "../js/modes/daily-puzzle-generation.js";

const DAY = 86_400_000;

/** @param {string} start @param {number} count */
export const generateSampleParallel = async (start, count = 90) => {
  const keys = Array.from({ length: count }, (_, i) => dayKey(Date.parse(start) + i * DAY));
  const groups = new Map();
  for (const key of keys) {
    const id = generationGroup(key);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(key);
  }
  // 오래 걸리는 묶음부터 나눠 준다(묶음 크기가 비슷하면 순서대로)
  const queue = [...groups.values()].sort((a, b) => b.length - a.length);
  const threads = Math.max(1, Math.min(os.availableParallelism?.() ?? os.cpus().length, queue.length));
  const days = new Map();
  await Promise.all(
    Array.from(
      { length: threads },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL("./daily-sample-worker.mjs", import.meta.url));
          const next = () => {
            const group = queue.shift();
            if (group) worker.postMessage(group);
            else worker.terminate().then(resolve, reject);
          };
          worker.on("message", results => {
            for (const day of results) days.set(day.key, day);
            next();
          });
          worker.on("error", reject);
          next();
        })
    )
  );
  return keys.map(key => days.get(key));
};
