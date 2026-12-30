// 결과 이미지: "자세히"의 저장은 PNG(1080×1350)를 내려받고, 파일 공유가 되는 기기에만 공유 버튼이 있다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openList, openPage, runKeys, startMode } from "../helpers/app-harness.mjs";
import { keysFor, solvePuzzle } from "../helpers/puzzle-solve.mjs";
import { PUZZLES } from "../../js/modes/puzzles.js";
import { auditInPage } from "../helpers/ui-audit.mjs";

/** share: "ok" | 거절할 오류 이름 | null(파일 공유 미지원) */
const prepare = share => {
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
  window.shared = [];
  Object.defineProperty(navigator, "canShare", { value: share === null ? undefined : () => true });
  Object.defineProperty(navigator, "share", {
    value: async data => {
      window.shared.push(data.files.map(f => ({ name: f.name, type: f.type, size: f.size })));
      if (share !== "ok") throw new DOMException("x", share);
    },
  });
};

/** 퍼즐 1단계를 풀어 결과의 "자세히"를 연다(이미지를 만들 수 있는 판) */
const toResults = async page => {
  await openList(page, "#open-puzzles");
  await page.click('[data-puzzle="1"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.evaluate(() => window.advanceFrame());
  for (const key of keysFor(solvePuzzle(PUZZLES[0]))) await runKeys(page, [[key, 1]]);
  await runKeys(page, [["ShiftRight", 90]]);
  await page.waitForFunction(() => document.body.dataset.screen === "results");
  await page.click("#results-more > summary");
};

/** PNG 서명과 IHDR의 크기 */
const assertPng = file => {
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1080, 1350]);
};

test("결과 이미지: 저장·공유, 닫으면 조용히, 열지 못하면 저장한다", { timeout: 120000 }, async () => {
  for (const share of ["ok", "AbortError", "NotAllowedError"]) {
    const { context, page, errors, blocked } = await openPage(prepare, share, { frameClock: true });
    try {
      await toResults(page);
      const [download] = await Promise.all([page.waitForEvent("download"), page.click("#results-image-save")]);
      assert.match(download.suggestedFilename(), /^tetrisharp-\d{8}-\d{4}\.png$/);
      assertPng(await download.path());

      let downloads = 0;
      page.on("download", () => downloads++);
      await page.click("#results-image-share");
      await page.waitForTimeout(200);
      const [files] = await page.evaluate(() => window.shared);
      assert.equal(files[0].type, "image/png");
      assert.ok(files[0].size > 1000);
      assert.equal(downloads, share === "NotAllowedError" ? 1 : 0, share);
      assert.deepEqual(errors, []);
      assert.deepEqual(blocked, []);
    } finally {
      await context.close();
    }
  }
});

test("결과 이미지: 파일 공유가 안 되면 저장 버튼만 있다", async () => {
  const { context, page, errors } = await openPage(prepare, null, { frameClock: true });
  try {
    await toResults(page);
    assert.equal(await page.locator("#results-image-share").count(), 0);
    assert.equal(await page.locator("#results-image-save").isEnabled(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("결과 이미지: 너무 일찍 끝난 판은 저장을 꺼 둔다", async () => {
  const { context, page } = await openPage(prepare, "ok");
  try {
    await startMode(page, "sprint40");
    for (let i = 0; i < 80 && (await page.evaluate(() => document.body.dataset.screen)) !== "results"; i++)
      await page.keyboard.press("Space");
    await page.waitForFunction(() => document.body.dataset.screen === "results");
    await page.click("#results-more > summary");
    assert.equal(await page.locator("#results-image-save").isDisabled(), true);
    assert.equal(await page.locator("#results-image-share").isDisabled(), true);
  } finally {
    await context.close();
  }
});

test("결과 이미지 버튼 배치: 네 크기 × ko·en × 두 글꼴", { timeout: 120000 }, async () => {
  const problems = [];
  for (const locale of ["ko-KR", "en-US"]) {
    const { context, page } = await openPage(prepare, "ok", { locale, frameClock: true });
    try {
      await toResults(page);
      for (const [width, height] of [
        [360, 640],
        [390, 844],
        [844, 390],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await page.locator("#results-image-share").scrollIntoViewIfNeeded();
        for (const font of ["", ':root { --font-ui: "DejaVu Sans"; }']) {
          const style = font ? await page.addStyleTag({ content: font }) : null;
          await page.waitForTimeout(50);
          const found = await page.evaluate(auditInPage);
          problems.push(...found.map(p => `${locale} ${width}×${height} ${font && "DejaVu"}: ${p}`));
          await style?.evaluate(el => el.remove());
        }
      }
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(problems, []);
});
