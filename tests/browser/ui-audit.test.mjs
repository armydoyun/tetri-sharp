// UI 검수 순회
import { test } from "node:test";
import assert from "node:assert/strict";
import { runScenarios } from "../helpers/ui-scenarios.mjs";
import { url, browser } from "../helpers/app-harness.mjs";

// UI 검수(tests/helpers/ui-audit.mjs): 모든 화면·대화상자·탭을 돌며 슬라이더를 끝값으로, 선택지·드롭다운을 바꿔 가며
// 가로 넘침·잘림·밖으로 나감·글자 겹침이 없는지 본다. 크기와 언어를 바꿔 세 번.
for (const [locale, width, height] of [
  ["ko-KR", 1280, 800],
  ["en-US", 390, 844],
  ["ko-KR", 768, 1024],
  ["ko-KR", 740, 360],
]) {
  test(`UI 검수: 넘침·잘림·겹침 없음 (${locale} ${width}×${height})`, { timeout: 240000 }, async () => {
    // 휴대폰 크기(세로·가로)는 터치 화면으로 연다
    const context = await browser.newContext({
      locale,
      viewport: { width, height },
      hasTouch: width < 800 || height < 520,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const problems = await runScenarios(page, { quick: true });
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}
