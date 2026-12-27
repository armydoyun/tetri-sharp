// 브라우저 시험(tests/browser/*.test.mjs) 공용 준비: 배포본을 한 번 빌드해 로컬 서버로 열고 Chromium을 띄운다.
// 가져다 쓰는 것만으로 before/after가 등록된다. 시험 파일마다 따로 빌드·서버·브라우저를 갖는다.
import { after, before } from "node:test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { launchOptions } from "./browser.mjs";
import { clickHome, clickHomeMode } from "./ui-scenarios.mjs";

export { clickHome, openHomeTab, tapHome } from "./ui-scenarios.mjs";

export let dir, html, result, server, url, browser;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tetrisharp-build-"));
  result = await build({ outFile: path.join(dir, "index.html") });
  html = fs.readFileSync(result.outFile, "utf8");
  server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}/index.html`;
  browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

export const openPage = async (
  initScript = null,
  initArg = undefined,
  {
    locale = "ko-KR",
    frameClock = false,
    viewport = { width: 1280, height: 900 },
    hasTouch = false,
    isMobile = false,
  } = {}
) => {
  const context = await browser.newContext({ locale, viewport, hasTouch, isMobile, acceptDownloads: true });
  if (frameClock) {
    await context.addInitScript(() => {
      let now = 0;
      let callbacks = [];
      Object.defineProperty(performance, "now", { value: () => now });
      window.requestAnimationFrame = fn => callbacks.push(fn);
      window.advanceFrame = () => {
        now += 1000 / 60 + 0.0001;
        const current = callbacks;
        callbacks = [];
        for (const callback of current) callback(now);
      };
    });
  }
  if (initScript) await context.addInitScript(initScript, initArg);
  const blocked = [];
  await context.route("**/*", route => {
    if (route.request().url() === url) return route.continue();
    blocked.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout: 5000 });
  return { context, page, errors, blocked };
};

export const opaquePixels = page =>
  page.evaluate(() => {
    const c = /** @type {HTMLCanvasElement} */ (document.getElementById("board"));
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) opaque++;
    return { w: c.width, h: c.height, opaque };
  });

/** 직접 만든 드롭다운(js/ui/select.js)에서 값을 고른다 */
export const choose = async (page, id, value) => {
  await page.click(`#${id}`);
  await page.click(`#${id}-list [data-value="${value}"]`);
};

export const text = (page, id) => page.locator(`#${id}`).textContent();

export const visible = (page, id) => page.locator(`#${id}`).isVisible();

export const playReplayFrames = (page, inputs, from, to, delay = 0, topOut = false) =>
  page.evaluate(
    ({ from, to, delay, topOut, inputs }) => {
      const codes = { 1: "ArrowLeft", 2: "ArrowRight", 8: "Space", 16: "ArrowUp" };
      const pressed = new Map(inputs.map(([frame, , button]) => [frame, codes[button]]));
      for (let i = 0; i < to - from + delay && document.body.dataset.screen === "play"; i++) {
        const code = topOut ? "Space" : i >= delay && pressed.get(from + i - delay);
        if (code) {
          window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
          window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
        }
        window.advanceFrame();
      }
    },
    { from, to, delay, topOut, inputs }
  );

/** 메뉴에서 모드를 골라 카운트다운이 끝날 때까지 기다린다. */
/**
 * 첫 화면에서 퍼즐·연습 목록을 연다. 퍼즐·연습을 마치고 나오면 그 목록이 이미 열려 있으므로(목록으로 돌아가기)
 * 열려 있으면 닫고 첫 화면의 단추로 처음부터 연다.
 */
export const openList = async (page, button) => {
  const dialog = button === "#open-practice" ? "#practice" : "#puzzles";
  // 목록은 키·클릭 처리가 끝난 뒤에 열린다(같은 Esc가 닫지 않게) → 한 박자 기다린 뒤 본다
  await page.waitForTimeout(30);
  if (await page.locator(`${dialog}[open]`).count()) {
    await page.locator(`${dialog}[open]`).evaluate(d => /** @type {HTMLDialogElement} */ (d).close());
  }
  await clickHome(page, button);
};

export const startMode = async (page, id) => {
  await clickHomeMode(page, id);
  await page.waitForFunction(() => document.body.dataset.screen === "play", null, {
    timeout: 3000,
  });
};

/** 선택자마다 위치·크기(소수점 반올림) */
export const rects = (page, selectors) =>
  page.evaluate(
    sels =>
      Object.fromEntries(
        sels.map(sel => {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          return [sel, r ? [r.x, r.y, r.width, r.height].map(Math.round) : null];
        })
      ),
    selectors
  );

/** 좁은 화면의 퍼즐 편집기는 판 | 피스 | 정보 탭이다. 탭이 없는 넓은 화면에서는 아무것도 하지 않는다. */
export const editorTab = async (page, name) => {
  const tab = page.locator(`#puzzle-editor-tab [data-value="${name}"]`);
  if (await tab.isVisible()) await tab.click();
};

/**
 * 퍼즐 만들기의 시작 틀 고르기. 드롭다운은 바깥이 스크롤되면 닫히므로(고정 위치 목록) 열기 단추를 먼저 보이게 하고
 * 스크롤 이벤트가 지나간 뒤 연다.
 */
export const pickTemplate = async (page, value) => {
  await page.locator("#puzzle-template").scrollIntoViewIfNeeded();
  await page.waitForTimeout(50);
  await page.click("#puzzle-template");
  await page.click(`#puzzle-template-list [data-value="${value}"]`);
};

/** 키를 누르고 떼며 프레임을 진행한다(실제 시간에 기대지 않게). steps: [키 코드, 누르고 있는 프레임 수] */
export const runKeys = (page, steps) =>
  page.evaluate(steps => {
    const key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
    for (const [code, frames] of steps) {
      key(code, "keydown");
      for (let i = 0; i < frames; i++) window.advanceFrame();
      key(code, "keyup");
      window.advanceFrame();
    }
  }, steps);

/** 퍼즐 목록에서 단계를 열고 한 프레임 진행한다 */
export const openPuzzle = async (page, number) => {
  await openList(page, "#open-puzzles");
  await page.click(`[data-puzzle="${number}"]`);
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.evaluate(() => window.advanceFrame());
};
