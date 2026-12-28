// docs/REDESIGN_BLUEPRINT.md §1.2 표를 다시 만든다. 빌드한 deploy/index.html을 file://로 열어 네 화면 크기에서 잰다.
//
//   npm run ui:baseline        빌드하고 잰 표를 markdown으로 출력한다
//   node tools/ui-baseline.mjs 이미 있는 deploy/index.html을 잰다
/* global document, window, getComputedStyle -- page.evaluate 안은 브라우저에서 실행된다 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { clickHome, openHomeTab } from "../tests/helpers/ui-scenarios.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = path.join(ROOT, "deploy", "index.html");

const SIZES = [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
  { width: 360, height: 640, touch: true },
  { width: 844, height: 390, touch: true },
];

/** 홈의 페이지 높이와 조작 수(첫 화면에 다 보이는 것 / 전체). 브라우저 안에서 실행된다. */
const measureHome = () => {
  const controls = [...document.querySelectorAll("button, summary, input, a[href]")].filter(
    el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden]")
  );
  const inView = controls.filter(el => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  });
  return { height: document.documentElement.scrollHeight, inView: inView.length, total: controls.length };
};

/** 편집기를 열자마자 판에서 실제로 보이는 높이 / 판 높이. 브라우저 안에서 실행된다. */
const measureEditorBoard = () => {
  const board = document.querySelector(".puzzle-editor-board").getBoundingClientRect();
  const body = document.querySelector("dialog[open] .dialog-body").getBoundingClientRect();
  const top = Math.max(board.top, body.top, 0);
  const bottom = Math.min(board.bottom, body.bottom, window.innerHeight);
  return { visible: Math.max(0, bottom - top), height: board.height };
};

/** 열린 대화상자 본문이 안에서 스크롤해야 하는 길이 */
const dialogScroll = async page => {
  const body = page.locator("dialog[open] .dialog-body");
  await body.waitFor();
  await page.waitForTimeout(300);
  return body.evaluate(el => el.scrollHeight - el.clientHeight);
};

const closeDialog = async page => {
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
};

const measure = async (browser, { width, height, touch }) => {
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(PAGE).href);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await page.waitForTimeout(300);
  const home = await page.evaluate(measureHome);

  await page.click("#welcome-close");
  // 처음 안내를 닫은 상태의 탭별 페이지 높이(docs/REDESIGN_BLUEPRINT.md §3.2)
  const tabs = {};
  for (const tab of ["learn", "records", "play"]) {
    await page.click(`#home-tabs [data-value="${tab}"]`);
    tabs[tab] = await page.evaluate(() => document.documentElement.scrollHeight);
  }

  const scroll = {};
  for (const [key, opener] of [
    ["puzzles", "#open-puzzles"],
    ["achievements", "#open-achievements"],
    ["records", "#open-records"],
    ["settings", "#open-settings"],
  ]) {
    if (opener !== "#open-settings") await openHomeTab(page, opener);
    await page.click(opener);
    scroll[key] = await dialogScroll(page);
    // 업적은 묶음 탭마다 길이가 다르다 → 가장 긴 탭
    if (key === "achievements")
      for (const tab of await page.locator("#achievements .dialog-tabs [data-value]").all()) {
        await tab.click();
        scroll[key] = Math.max(scroll[key], await dialogScroll(page));
      }
    await closeDialog(page);
  }
  await clickHome(page, "#open-puzzles");
  await page.click("#puzzle-create");
  await page.locator(".puzzle-editor-board").waitFor();
  scroll.editor = await dialogScroll(page);
  const editorBoard = await page.evaluate(measureEditorBoard);
  await closeDialog(page);

  await clickHome(page, '[data-mode="sprint40"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.waitForTimeout(300);
  const board = await page.locator("#board").boundingBox();

  if (errors.length) throw new Error(`${width}×${height} 페이지 오류: ${errors.join(" / ")}`);
  await context.close();
  return { home, tabs, scroll, board, editorBoard };
};

if (!fs.existsSync(PAGE)) throw new Error("deploy/index.html이 없습니다. 먼저 npm run build를 실행하세요.");

const browser = await chromium.launch(launchOptions(chromium));
const results = [];
try {
  for (const size of SIZES) results.push(await measure(browser, size));
} finally {
  await browser.close();
}

const number = n => Math.round(n).toLocaleString("en-US");
const row = (name, cell) => `| ${name} | ${results.map(cell).join(" | ")} |`;
console.log(
  [
    `| 화면 | ${SIZES.map(s => `${s.width}×${s.height}`).join(" | ")} |`,
    `| --- | ${SIZES.map(() => "---").join(" | ")} |`,
    row("홈 페이지 높이(px)", r => number(r.home.height)),
    row("홈 첫 화면에 보이는 조작 / 전체", r => `${r.home.inView}/${r.home.total}`),
    row("안내 닫은 뒤 플레이 탭 높이(px)", r => number(r.tabs.play)),
    row("안내 닫은 뒤 퍼즐·연습 탭 높이(px)", r => number(r.tabs.learn)),
    row("안내 닫은 뒤 기록 탭 높이(px)", r => number(r.tabs.records)),
    row("게임 보드(px)", r => `${Math.round(r.board.width)}×${Math.round(r.board.height)}`),
    row("퍼즐 목록 안쪽 스크롤(px)", r => number(r.scroll.puzzles)),
    row("업적 안쪽 스크롤(px)", r => number(r.scroll.achievements)),
    row("기록 안쪽 스크롤(px)", r => number(r.scroll.records)),
    row("설정(조작 탭) 안쪽 스크롤(px)", r => number(r.scroll.settings)),
    row("퍼즐 편집기 안쪽 스크롤(px)", r => number(r.scroll.editor)),
    row(
      "편집기를 열 때 보이는 판(px) / 판 높이",
      r => `${number(r.editorBoard.visible)} / ${number(r.editorBoard.height)}`
    ),
  ].join("\n")
);
