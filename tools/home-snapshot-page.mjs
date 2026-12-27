// tools/home-snapshot.mjs가 쓰는 브라우저 쪽: 환경 고정(난수·시계·프레임), 화면 기록, 조작 도우미, 경우 하나 실행.
/* global document, window, localStorage, sessionStorage, KeyboardEvent -- page.evaluate·addInitScript 안은 브라우저에서 실행된다 */

import { openHomeTab } from "../tests/helpers/ui-scenarios.mjs";

export const ORIGIN = "http://tetri.test/";
const NOW = Date.UTC(2026, 11, 25, 3, 0, 0);
const PREFIX = "tetrisharp:";
const SETTINGS = { access: { countdown: "off", announce: "on" } };

/** 난수·시계·프레임을 고정하고 저장소를 처음 한 번 채운다(tools/result-snapshot.mjs와 같은 방식) */
const prepare = ({ now, storage }) => {
  let a = 12345;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = random;
  crypto.getRandomValues = array => {
    for (let i = 0; i < array.length; i++) array[i] = Math.floor(random() * 2 ** 32);
    return array;
  };
  const RealDate = Date;
  window.Date = /** @type {any} */ (
    class extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    }
  );
  let time = 0;
  let callbacks = [];
  Object.defineProperty(performance, "now", { value: () => time });
  window.requestAnimationFrame = fn => callbacks.push(fn);
  window.advanceFrame = () => {
    time += 1000 / 60 + 0.0001;
    const current = callbacks;
    callbacks = [];
    for (const callback of current) callback(time);
  };
  if (!sessionStorage.getItem("seeded")) {
    sessionStorage.setItem("seeded", "1");
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, JSON.stringify(value));
  }
};

export const advance = async (page, n = 3) => {
  await page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);
  await page.waitForTimeout(60);
};

const capture = (page, label) =>
  page.evaluate(label => {
    const el = document.activeElement;
    const focus = !el || el === document.body ? null : el.outerHTML.slice(0, 200);
    const body = /** @type {HTMLElement} */ (document.body.cloneNode(true));
    for (const node of body.querySelectorAll("script, style")) node.remove();
    return {
      label,
      root: [...document.documentElement.attributes].map(a => `${a.name}=${a.value}`),
      attributes: [...document.body.attributes].map(a => `${a.name}=${a.value}`),
      focus,
      scroll: window.scrollY,
      storage: Object.fromEntries(
        Object.keys(localStorage)
          .sort()
          .map(k => [k, localStorage.getItem(k)])
      ),
      dom: body.innerHTML.split(/>\s*</),
    };
  }, label);

/** 첫 화면의 다른 탭에 있는 조작이면 그 탭을 먼저 연다 */
export const click = async (page, selector) => {
  if (await openHomeTab(page, selector)) await advance(page);
  await page.click(selector);
  await advance(page);
};
export const press = async (page, key) => {
  await page.keyboard.press(key);
  await advance(page);
};
/** 게임 키 한 번(누르고 한 프레임, 떼고 몇 프레임) */
export const tap = (page, code) =>
  page.evaluate(code => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code, cancelable: true }));
    window.advanceFrame();
    window.dispatchEvent(new KeyboardEvent("keyup", { code, cancelable: true }));
    for (let i = 0; i < 5; i++) window.advanceFrame();
  }, code);

export const openMore = async (page, id) => {
  await openHomeTab(page, `[data-mode="${id}"]`);
  if (await page.locator(`#more-modes:not([open]) [data-mode="${id}"]`).count())
    await click(page, "#more-modes-toggle");
  await click(page, `[data-mode="${id}"]`);
};

/** 판을 시작해 몇 수 두고 정보 칸을 두 번 기록한 뒤, 메뉴로 돌아와 포커스를 기록한다 */
export const playHud = start => async (page, snap) => {
  await start(page);
  await advance(page, 20);
  await snap("시작");
  for (const code of ["ArrowLeft", "Space", "ArrowUp", "Space", "KeyC", "ArrowRight", "Space"]) await tap(page, code);
  await advance(page, 90);
  await snap("몇 수 뒤");
  await press(page, "Escape");
  await snap("일시정지");
};

export const runCase = async (browser, html, c) => {
  const context = await browser.newContext({
    locale: c.locale ?? "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: c.viewport ?? { width: 1280, height: 900 },
  });
  const storage = Object.fromEntries(
    Object.entries({ settings: SETTINGS, ...c.storage }).map(([k, v]) => [PREFIX + k, v])
  );
  await context.addInitScript(prepare, { now: NOW, storage });
  await context.route("**/*", route =>
    route.request().url().split("#")[0] === ORIGIN
      ? route.fulfill({ contentType: "text/html; charset=utf-8", body: html })
      : route.abort()
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  page.setDefaultTimeout(5000);
  const snaps = [];
  const snap = async label => snaps.push(await capture(page, label));
  try {
    await page.goto(ORIGIN + (c.hashFn ? await c.hashFn() : (c.hash ?? "")));
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await advance(page);
    await snap("처음");
    await c.run?.(page, snap);
    await snap("끝");
    return { snaps, ...(errors.length ? { errors } : {}) };
  } finally {
    await context.close();
  }
};
