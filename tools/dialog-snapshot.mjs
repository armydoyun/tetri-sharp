// 설정·퍼즐 편집기 대화상자 특성 기록: 빌드한 앱의 설정 모든 탭과 편집기 주요 상태를 몰고 가
// 문서 DOM·입력 값·스크롤·포커스·저장소를 JSON으로 남긴다. 파일을 나눌 때 전후가 바이트까지 같은지 비교한다.
// 환경 고정(난수·시계·프레임)과 화면 기록은 tools/home-snapshot-page.mjs를 함께 쓴다.
//
//   node tools/dialog-snapshot.mjs --out=before.json
//   node tools/dialog-snapshot.mjs --only=editor --out=a.json   이름에 editor가 든 경우만
/* global document, localStorage -- page.evaluate 안은 브라우저에서 실행된다 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { advance, click, press, runCase, tap } from "./home-snapshot-page.mjs";

/** DOM 글자에는 없는 것: 입력 값·체크·스크롤 위치·열린 대화상자 */
const state = page =>
  page.evaluate(() => ({
    open: [...document.querySelectorAll("dialog[open]")].map(d => d.id),
    values: [...document.querySelectorAll("dialog[open] input, dialog[open] select")].map(
      i => `${i.id}=${/** @type {any} */ (i).value}${/** @type {any} */ (i).checked ? " checked" : ""}`
    ),
    scroll: [...document.querySelectorAll("dialog[open], dialog[open] *")]
      .filter(e => e.scrollTop || e.scrollLeft)
      .map(e => `${e.id || e.className}=${e.scrollTop},${e.scrollLeft}`),
    focusId: document.activeElement?.id ?? "",
    keys: Object.keys(localStorage).sort(),
  }));

const tabs = async (page, snap, list = ["control", "visual", "access", "keys", "pad", "data"]) => {
  for (const tab of list) {
    await click(page, `#settings .dialog-tabs [data-value="${tab}"]`);
    await snap(`탭 ${tab}`);
  }
};
const openSettings = async (page, snap) => {
  await click(page, "#open-settings");
  await snap("설정 열림");
};
/** 드롭다운에서 값을 고른다 */
const pick = async (page, id, value) => {
  await click(page, `#${id}`);
  await click(page, `.select-list [data-value="${value}"]`);
};

const withTabs = async (page, snap) => {
  await openSettings(page, snap);
  await tabs(page, snap);
};
const settingsCases = {
  "settings-tabs": {
    run: async (page, snap) => {
      await openSettings(page, snap);
      await tabs(page, snap);
      await press(page, "Escape");
      await snap("설정 닫음");
    },
  },
  "settings-control": {
    run: async (page, snap) => {
      await openSettings(page, snap);
      await click(page, '#set-handling-preset [data-value="fast"]');
      await snap("프리셋");
      await page.focus("#set-das");
      await press(page, "ArrowRight");
      await snap("슬라이더");
      await click(page, '#set-touch [data-value="on"]');
      await click(page, '#set-touch-mode [data-value="gestures"]');
      await click(page, '#set-restart [data-value="instant"]');
      await snap("터치");
      await click(page, "#settings-reset");
      await snap("초기화 확인 대기");
      await click(page, "#settings-reset");
      await snap("초기화");
    },
  },
  "settings-visual": {
    run: async (page, snap) => {
      await openSettings(page, snap);
      await tabs(page, snap, ["visual"]);
      await click(page, '#set-palette [data-value="custom"]');
      await click(page, '.color-piece[data-piece="L"]');
      await click(page, ".color-swatch >> nth=3");
      await snap("색 고르기");
      await click(page, "#color-reset");
      await click(page, '#set-effects [data-value="reduced"]');
      await snap("효과 줄임");
      await pick(page, "set-sound", "modern");
      await click(page, '#set-scheme [data-value="dark"]');
      await click(page, '#set-game-surface [data-value="scheme"]');
      await page.focus("#set-volume");
      await press(page, "ArrowRight");
      await snap("소리·화면");
      await tabs(page, snap, ["access"]);
      await click(page, '#set-pattern [data-value="on"]');
      await click(page, '#set-effects [data-value="full"]');
      await page.focus("#set-clear-effect-length");
      await press(page, "ArrowLeft");
      await click(page, "#set-gameplay-effect-next");
      await snap("접근성 바꿈");
    },
  },
  "settings-keys": {
    run: async (page, snap) => {
      await openSettings(page, snap);
      await tabs(page, snap, ["keys"]);
      await click(page, ".key-slot >> nth=0");
      await snap("키 기다림");
      await press(page, "KeyQ");
      await snap("키 저장");
      await click(page, ".key-slot >> nth=1");
      await press(page, "Escape");
      await snap("취소");
      await click(page, ".key-slot >> nth=2");
      await press(page, "Backspace");
      await snap("지움");
      await tabs(page, snap, ["pad"]);
      await click(page, ".key-slot >> nth=0");
      await snap("패드 기다림");
      await press(page, "Escape");
      await press(page, "Escape");
      await snap("닫음");
      await openSettings(page, snap);
    },
  },
  "settings-in-game": {
    run: async (page, snap) => {
      await click(page, '[data-mode="sprint40"]');
      await tap(page, "Space");
      await click(page, "#open-settings");
      await tabs(page, snap, ["data"]);
      await press(page, "Escape");
      await snap("닫음");
    },
  },
  "settings-english": { locale: "en-US", run: withTabs },
  "settings-phone": { viewport: { width: 390, height: 844 }, run: withTabs },
};

const solvable = async (page, snap, label) => {
  await openEditor(page, snap);
  await fill(page);
  await solved(page);
  await snap(label);
};
const openEditor = async (page, snap, label = "편집기 열림") => {
  await click(page, "#open-puzzles");
  await click(page, "#puzzle-create");
  await snap(label);
};
/** 자동 확인(0.6초 뒤 Worker)이 끝나길 기다린다 */
const solved = async page => {
  await page.waitForSelector('#puzzle-status[data-tone="ok"]', { timeout: 10000 });
  await advance(page);
};
/** T 자리 틀(풀 수 있는 퍼즐) */
const fill = page => pick(page, "puzzle-template", "t-slot");

const editorCases = {
  "editor-new": {
    run: async (page, snap) => {
      await openEditor(page, snap);
      await fill(page);
      await snap("T 자리");
      await solved(page);
      await snap("자동 확인");
      await click(page, "#puzzle-solution-view");
      await snap("풀이 보기");
      if (await page.locator("#puzzle-solution-next").isEnabled()) await click(page, "#puzzle-solution-next");
      await snap("다음 수");
      await click(page, "#puzzle-solution-exit");
      await snap("편집으로");
      await click(page, "#puzzle-copy");
      await snap("링크 복사");
      await click(page, "#puzzle-editor-close");
      await snap("닫음");
      await openEditor(page, snap, "다시 열기");
    },
  },
  "editor-edit": {
    run: async (page, snap) => {
      await openEditor(page, snap);
      await click(page, '[data-piece="T"]');
      await click(page, '[data-piece="S"]');
      await click(page, '[data-piece="I"]');
      await click(page, ".puzzle-seq-chip >> nth=1");
      await click(page, '[data-piece="O"]');
      await snap("피스 넣기");
      await click(page, '[aria-label="고른 피스를 앞으로"]');
      await press(page, "Delete");
      await snap("옮기고 빼기");
      await click(page, '#puzzle-tool [data-value="row"]');
      await click(page, '[data-cell="195"]');
      await click(page, '#puzzle-tool [data-value="garbage"]');
      await click(page, '[data-cell="183"]');
      await click(page, '#puzzle-tool [data-value="cell"]');
      await click(page, '[data-cell="170"]');
      await snap("칠하기");
      await click(page, "#puzzle-undo");
      await snap("되돌리기");
      await click(page, "#puzzle-redo");
      await click(page, '[data-shift="1,0"]');
      await click(page, '[aria-label^="좌우 뒤집기"]');
      await click(page, '#puzzle-height [data-value="8"]');
      await snap("밀고 뒤집기");
      await click(page, '#puzzle-tool [data-value="piece"]');
      await pick(page, "puzzle-stamp", "J");
      await page.focus('[data-cell="152"]');
      await press(page, "KeyR");
      await snap("도장 미리보기");
      await press(page, "Enter");
      await snap("도장 찍기");
      await click(page, "#puzzle-clear");
      await snap("지우기 확인");
      await click(page, "#puzzle-clear");
      await snap("지움");
    },
  },
  "editor-settings": {
    run: async (page, snap) => {
      await openEditor(page, snap);
      await fill(page);
      await page.fill("#puzzle-title", "이름");
      await page.fill("#puzzle-desc", "설명");
      await page.press("#puzzle-desc", "Tab");
      await advance(page);
      await snap("이름");
      await pick(page, "puzzle-goal", "lines");
      await pick(page, "puzzle-goal-lines", "3");
      await click(page, "#puzzle-advanced summary");
      await click(page, '#puzzle-base [data-value="retro"]');
      await click(page, "#puzzle-hold");
      await pick(page, "puzzle-hold-start", "L");
      await click(page, '#puzzle-gravity [data-value="rules"]');
      await snap("고급 설정");
      await click(page, "#puzzle-trial");
      await snap("시험 플레이");
    },
  },
  "editor-mine": {
    run: async (page, snap) => {
      await openEditor(page, snap);
      await fill(page);
      await solved(page);
      await press(page, "Escape");
      await snap("닫음");
      await click(page, "#open-puzzles");
      await click(page, '#puzzles [data-value="mine"]');
      await snap("내 퍼즐");
      await click(page, "[data-made-edit]");
      await snap("편집");
      await press(page, "Escape");
      await click(page, "#open-puzzles");
      await click(page, "[data-made-duplicate]");
      await snap("복제");
      await click(page, "#puzzle-compare");
      await snap("비교");
    },
  },
  "editor-phone": {
    viewport: { width: 390, height: 844 },
    run: async (page, snap) => {
      await solvable(page, snap, "자동 확인");
      await press(page, "Escape");
      await snap("닫음");
    },
  },
  "editor-english": { locale: "en-US", run: (page, snap) => solvable(page, snap, "auto") },
};

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, "").split("=")));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tetrisharp-dialog-"));
const { outFile } = await build({ outFile: path.join(dir, "index.html") });
const html = fs.readFileSync(outFile, "utf8");
const browser = await chromium.launch(launchOptions(chromium));
const out = {};
let failed = 0;
try {
  for (const [name, c] of Object.entries({ ...settingsCases, ...editorCases })) {
    if (args.only && !name.includes(args.only)) continue;
    const states = [];
    try {
      const result = await runCase(browser, html, {
        ...c,
        run: c.run && ((page, snap) => c.run(page, async label => (states.push(await state(page)), snap(label)))),
      });
      out[name] = { ...result, states };
      console.log(`ok   ${name} (${result.snaps.length})${result.errors ? " 오류 있음" : ""}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${name}: ${String(e.message).split("\n")[0]}`);
    }
  }
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
if (args.out) fs.writeFileSync(args.out, `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length}개 기록, ${failed}개 실패`);
if (failed) process.exitCode = 1;
