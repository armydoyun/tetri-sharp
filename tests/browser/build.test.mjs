// 번들(한 파일 배포본) 자체
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { dir, html, result, browser, openPage, opaquePixels, startMode, clickHome } from "../helpers/app-harness.mjs";

test("결과는 파일 하나이고 바깥 파일을 참조하지 않는다", () => {
  assert.deepEqual(fs.readdirSync(dir), ["index.html"]);
  assert.ok(!html.includes('type="module"'));
  assert.ok(!/<link rel="stylesheet"/.test(html));
  assert.ok(result.bytes < 1024 * 1024, `배포본 크기 ${result.bytes} bytes`);
});

test("브라우저에서 오류 없이 뜨고 보드를 그린다", async () => {
  const { context, page, errors, blocked } = await openPage();
  assert.equal(await page.title(), "Tetri#");
  const painted = await opaquePixels(page);
  assert.equal(painted.w * 22, painted.h * 20, "캔버스 비율은 20:22칸(홀드·보드·넥스트)");
  assert.ok(painted.opaque > 0, "캔버스에 무언가 그려졌다");
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, [], "추가 요청이 없어야 한다");
  await context.close();
});

test("단일 HTML 파일을 처음부터 오프라인에서 열어 Sprint와 시간차를 시작한다", async t => {
  const context = await browser.newContext({ locale: "ko-KR", offline: true });
  try {
    const page = await context.newPage();
    try {
      await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
    } catch (error) {
      if (!error.message.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) throw error;
      return t.skip("Chromium 관리 정책에서 file: 탐색을 막습니다.");
    }
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await startMode(page, "sprint40");
    await page.click(".logo-btn");
    await page.click('#confirm [data-confirm="ok"]');
    await clickHome(page, '[data-mode="time-shift-1"]');
    await page.click('[data-time-shift-stage="time-shift-1"]');
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.getElementById("hud-lines")?.textContent === "1 / 2");
  } finally {
    await context.close();
  }
});
