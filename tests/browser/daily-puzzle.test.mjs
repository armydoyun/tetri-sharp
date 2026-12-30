import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { openPage } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { dailyPuzzleTitle } from "../../js/modes/daily-puzzle.js";
import { generateDay } from "../../js/modes/daily-puzzle-generation.js";

test("본편 오늘의 퍼즐: 날짜 시드로 플레이하고 새로고침 뒤 이어서 풀면 완료가 남는다", { timeout: 45_000 }, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tetri-daily-game-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { outFile } = await build({ outFile: path.join(dir, "index.html") });
  const html = await fs.readFile(outFile);
  const server = http.createServer((req, res) =>
    req.url === "/"
      ? res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html)
      : res.writeHead(404).end()
  );
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const browser = await chromium.launch(launchOptions(chromium));
  t.after(() => browser.close());
  const page = await browser.newPage({
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-11-26T01:00:00Z"));
  await page.addInitScript(() => {
    if (!localStorage.getItem("tetrisharp:settings"))
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.goto(url);
  // 이후에도 페이지 자체만 열리도록 해 오프라인 배포본의 Worker 사용을 검증한다.
  await page.route("**/*", route => (route.request().url() === url ? route.continue() : route.abort()));
  const workerReady = page.waitForEvent("worker");
  await page.locator("#open-daily-puzzle").click();
  await workerReady;
  const play = page.locator("#daily-puzzle-play");
  await play.and(page.locator(":enabled")).waitFor();
  const today = generateDay("2026-11-26");
  const name = dailyPuzzleTitle(today.family, today.key, today.cells);
  assert.equal(await page.locator("#daily-puzzle-name").textContent(), name);
  assert.equal(await page.locator("#daily-puzzle-type").textContent(), "짧은 판 비우기");
  assert.equal(await page.locator("#daily-puzzle-level").textContent(), "입문");
  assert.equal(await page.locator("#daily-puzzle-difficulty").textContent(), "판단 입문 · 조작 입문");
  assert.equal(await page.locator("#daily-puzzle-pieces").textContent(), "J");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await play.click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");

  const goal = page.locator("#puzzle-goal-hud");
  await goal.getByRole("heading", { name: "퍼펙트 클리어" }).waitFor();
  assert.equal(await goal.locator(".goal-value").textContent(), "남은 줄 3");

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:run:suspended")));
  assert.equal(saved.puzzle, today.code);
  assert.deepEqual(saved.dailyPuzzle, { key: "2026-11-26", family: "fill" });
  await page.reload();
  assert.ok((await page.locator("#continue-run-info").textContent()).includes(`${name} · 2026-11-26`));
  await page.locator("#continue-run").click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (const key of ["ArrowUp", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft", "Space"]) {
    await page.keyboard.press(key, { delay: 50 });
  }
  await page.locator("#results").waitFor();
  assert.equal(await page.locator("#results-title").textContent(), "성공!");
  assert.equal(await goal.locator(".goal-status").textContent(), "목표 달성");
  assert.equal(await goal.locator(".goal-value").textContent(), "남은 줄 0");
  assert.ok((await page.locator("#results-mode").textContent()).includes(`${name} · 2026-11-26`));
  await page.locator('#results [data-action="menu"]').click();
  await page.locator("#daily-puzzle[open]").waitFor();
  await page.locator("#daily-puzzle-status").filter({ hasText: "이 퍼즐을 풀었어요." }).waitFor();
  await page.locator("#daily-puzzle-close").click();

  await page.clock.setFixedTime(new Date("2026-11-27T01:00:00Z"));
  await page.locator("#open-daily-puzzle").click();
  await play.and(page.locator(":enabled")).waitFor();
  assert.equal(await page.locator("#daily-puzzle-type").textContent(), "콤보 설계");
  assert.equal(await page.locator("#daily-puzzle-status").textContent(), "");
  await page.locator("#daily-puzzle-date").click();
  assert.equal(await page.getByRole("option").count(), 7);
  await page.getByRole("option", { name: "2026-11-26 · 완료", exact: true }).click();
  await play.and(page.locator(":enabled")).waitFor();
  assert.equal(await page.locator("#daily-puzzle-name").textContent(), name);
  assert.equal(await page.locator("#daily-puzzle-status").textContent(), "이 퍼즐을 풀었어요.");
  await page.click("#daily-puzzle-archive");
  const archive = page.locator("[data-daily-archive]");
  await archive.getByRole("button", { name: "더 오래된 날짜" }).click();
  await archive.getByText("2026-10-31 – 2026-11-13", { exact: true }).waitFor();
  await archive.getByRole("button", { name: "더 최근 날짜" }).click();
  await archive.locator('[data-archive-date="2026-11-26"]').waitFor({ timeout: 40_000 });
  await page.click("#daily-archive-status");
  await page.getByRole("option", { name: "완료", exact: true }).click();
  assert.deepEqual(
    await archive.locator("[data-archive-date]").evaluateAll(rows => rows.map(row => row.dataset.archiveDate)),
    ["2026-11-26"]
  );
  await page.click("#daily-archive-goal");
  await page.getByRole("option", { name: "콤보 이어 가기", exact: true }).click();
  await page.getByText("이 기간에 조건에 맞는 퍼즐이 없어요.").waitFor();
  await page.click("#daily-archive-goal");
  await page.getByRole("option", { name: "모든 목표", exact: true }).click();
  await page.click("#daily-archive-level");
  await page.getByRole("option", { name: "입문", exact: true }).click();
  await archive.locator('[data-archive-date="2026-11-26"]').click();
  await play.click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  const reopened = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:run:suspended")));
  assert.equal(reopened.puzzle, today.code);
  assert.equal(reopened.dailyPuzzle.key, today.key);

  await page.clock.setFixedTime(new Date("2026-12-02T01:00:00Z"));
  await page.goto(url);
  await page.tap("#open-daily-puzzle");
  await play.and(page.locator(":enabled")).waitFor();
  assert.equal(await page.locator("#daily-puzzle-level").textContent(), "어려움");
  const difficulty = page.locator("#daily-puzzle-difficulty");
  assert.equal(await difficulty.textContent(), "판단 어려움 · 조작 입문");
  await page.setViewportSize({ width: 568, height: 320 });
  assert.ok(
    await difficulty.evaluate(el => {
      const rating = el.getBoundingClientRect();
      const body = el.closest(".dialog-body").getBoundingClientRect();
      return rating.top >= body.top && rating.bottom <= body.bottom;
    })
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await play.tap();
  await page.locator("#ask-ok").tap();
  // 첫 피스는 첫 프레임에서 나오고, 그 전에 누른 힌트는 무시된다(부하가 크면 탭이 프레임보다 먼저 닿는다)
  await page.waitForFunction(() => document.querySelector("#hud-time").textContent !== "0:00.00");
  await page.tap("#downstack-hint");
  await page.locator("#downstack-status").filter({ hasText: "첫 수 · 홀드한 뒤" }).waitFor();
  assert.deepEqual(errors, []);
});

// 2026-12-26은 만들기 가장 오래 걸리는 날 가운데 하나라, 생성 중에 조작할 틈이 있다
for (const [name, breakWorker] of [
  ["Worker", null],
  [
    "Worker를 띄운 뒤 오류(화면 스레드에서 생성)",
    () => {
      window.Worker = class {
        postMessage() {
          setTimeout(() => this.onerror?.(new Event("error", { cancelable: true })), 0);
        }
        terminate() {}
      };
    },
  ],
]) {
  test(`오늘의 퍼즐 생성 중 터치로 닫고 날짜를 바꿔도 크기가 그대로다 · ${name}`, { timeout: 60_000 }, async () => {
    const { context, page, errors, blocked } = await openPage(breakWorker, undefined, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await page.clock.setFixedTime(new Date("2026-12-26T03:00:00Z"));
    const play = page.locator("#daily-puzzle-play");
    const status = page.locator("#daily-puzzle-status");
    const size = async () => {
      const [dialog, button] = await Promise.all([page.locator("#daily-puzzle").boundingBox(), play.boundingBox()]);
      return { height: dialog.height, playY: button.y };
    };

    await page.tap("#open-daily-puzzle");
    await status.filter({ hasText: "퍼즐을 만드는 중이에요…" }).waitFor();
    await page.tap("#daily-puzzle-close");
    await page.locator("#daily-puzzle").waitFor({ state: "hidden" });

    await page.tap("#open-daily-puzzle");
    await status.filter({ hasText: "퍼즐을 만드는 중이에요…" }).waitFor();
    const loading = await size();
    // 아직 만드는 중에 날짜를 바꾼다
    await page.tap("#daily-puzzle-date");
    await page.getByRole("option", { name: "2026-12-25", exact: true }).tap();
    await play.and(page.locator(":enabled")).waitFor({ timeout: 30_000 });
    assert.deepEqual(await size(), loading);
    assert.equal(await status.textContent(), "");
    const shownName = await page.locator("#daily-puzzle-name").textContent();
    const expected = generateDay("2026-12-25");
    assert.equal(shownName, dailyPuzzleTitle(expected.family, expected.key, expected.cells));

    // 그만둔 날짜를 다시 고르면 처음부터 만들어 보여 준다
    await page.tap("#daily-puzzle-date");
    await page.getByRole("option", { name: "오늘 · 2026-12-26", exact: true }).tap();
    // 화면 스레드 생성은 조각 사이에만 터치를 받아, 날짜를 바꾸기 전에 이미 끝났을 수 있다
    if (!breakWorker) assert.equal(await play.isDisabled(), true, "그만둔 날짜는 캐시에 없다");
    assert.deepEqual(await size(), loading);
    await play.and(page.locator(":enabled")).waitFor({ timeout: 30_000 });
    assert.deepEqual(await size(), loading);
    const today = generateDay("2026-12-26");
    assert.equal(await page.locator("#daily-puzzle-pieces").textContent(), [...today.pieces].join(" · "));
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
    await context.close();
  });
}

test(
  "오늘의 퍼즐 대화상자: 발의 버튼 셋은 안쪽 여백 안에 한 줄로 있고 몸통이 스크롤 없이 들어간다",
  { timeout: 180_000 },
  async () => {
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [844, 390],
      [1440, 900],
    ])
      for (const locale of ["ko-KR", "en-US"])
        for (const font of [null, "DejaVu Sans"]) {
          const touch = width < 900;
          const { context, page, errors } = await openPage(null, undefined, {
            locale,
            viewport: { width, height },
            hasTouch: touch,
            isMobile: touch,
          });
          await page.clock.setFixedTime(new Date("2026-12-25T03:00:00Z"));
          if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
          await page.click("#open-daily-puzzle");
          await page.locator("#daily-puzzle-play:enabled").waitFor({ timeout: 30_000 });
          const where = `${width}×${height} ${locale} ${font ?? "기본 글꼴"}`;
          assert.deepEqual(await page.evaluate(auditInPage), [], where);
          const layout = await page.evaluate(() => {
            const dialog = document.getElementById("daily-puzzle");
            const body = dialog.querySelector(".dialog-body");
            const foot = dialog.querySelector(".dialog-foot");
            const style = getComputedStyle(foot);
            const rect = foot.getBoundingClientRect();
            const left = rect.left + parseFloat(style.paddingLeft);
            const right = rect.right - parseFloat(style.paddingRight);
            const buttons = [...foot.querySelectorAll(":scope > .btn")].map(button => {
              const box = button.getBoundingClientRect();
              const label = button.querySelector(".btn-label");
              return {
                name: label.textContent,
                outside: Math.max(left - box.left, box.right - right),
                middle: Math.round(box.top + box.height / 2),
                lines: Math.round(
                  label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)
                ),
                clipped: button.scrollWidth - button.clientWidth,
              };
            });
            return { buttons, scroll: body.scrollHeight - body.clientHeight };
          });
          assert.equal(layout.buttons.length, 3, where);
          for (const { name, outside, lines, clipped } of layout.buttons) {
            assert.ok(outside <= 0.5, `${where}: "${name}" 버튼이 안쪽 여백을 ${outside}px 넘음`);
            assert.equal(lines, 1, `${where}: "${name}" 글자가 한 줄`);
            assert.ok(clipped <= 1, `${where}: "${name}" 글자 잘림 ${clipped}px`);
          }
          assert.equal(new Set(layout.buttons.map(b => b.middle)).size, 1, `${where}: 버튼 셋이 한 줄`);
          assert.ok(layout.scroll <= 1, `${where}: 몸통 스크롤 ${layout.scroll}px`);
          assert.deepEqual(errors, []);
          await context.close();
        }
  }
);
