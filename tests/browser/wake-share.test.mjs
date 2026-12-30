// 화면 꺼짐 방지(Screen Wake Lock)와 기기 공유창(navigator.share). 둘 다 가짜를 넣어 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePuzzle, PUZZLE_CELLS } from "../../js/modes/custom-puzzle.js";
import { encodePack } from "../../js/modes/puzzle-pack.js";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { botDailyReplay } from "../helpers/daily.mjs";
import { openPage, clickHome, url, browser } from "../helpers/app-harness.mjs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";

/** 가짜 Screen Wake Lock. mode: "grant" | "deny" | "none"(지원하지 않음) */
const fakeWake = mode => {
  const log = (window.wake = { requests: 0, held: [] });
  const wakeLock = {
    async request() {
      log.requests++;
      if (mode === "deny") throw new DOMException("denied", "NotAllowedError");
      const lock = new EventTarget();
      Object.assign(lock, {
        released: false,
        async release() {
          lock.released = true;
          log.held.splice(log.held.indexOf(lock), 1);
        },
      });
      log.held.push(lock);
      return lock;
    },
  };
  if (mode === "none") delete Navigator.prototype.wakeLock;
  else Object.defineProperty(navigator, "wakeLock", { value: wakeLock });
};

/** 프레임을 돌리고 비동기 요청이 끝난 뒤 잡고 있는 잠금 수 */
const held = async (page, frames = 2) => {
  await page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, frames);
  return page.evaluate(() => window.wake.held.length);
};
const screen = page => page.evaluate(() => document.body.dataset.screen);

test("화면 꺼짐 방지: 카운트다운·플레이·다시 보기에서만 잡고 일시정지·결과·메뉴·재생 멈춤에서 푼다", async () => {
  const { context, page, errors } = await openPage(fakeWake, "grant", { frameClock: true });
  try {
    assert.equal(await held(page), 0, "첫 화면");
    await clickHomeMode(page, "marathon");
    assert.equal(await held(page), 1);
    assert.equal(await screen(page), "countdown");
    await held(page, 240);
    assert.equal(await screen(page), "play");
    assert.equal(await held(page), 1);

    await page.keyboard.press("Escape");
    assert.equal(await held(page), 0, "일시정지");
    await page.keyboard.press("Escape");
    await held(page, 240);
    assert.equal(await held(page), 1, "이어서");

    // 브라우저가 스스로 푼 잠금(탭이 숨음·절전)은 다음 프레임에 다시 잡는다
    await page.evaluate(() => window.wake.held[0].release());
    assert.equal(await held(page), 1);
    assert.equal(await page.evaluate(() => window.wake.requests), 3);

    for (let i = 0; i < 80 && (await screen(page)) === "play"; i++) {
      await page.keyboard.press("Space");
      await held(page);
    }
    await page.waitForFunction(() => document.body.dataset.screen === "results", null, { polling: 25 });
    assert.equal(await held(page), 0, "결과");

    await page.click('[data-action="watch"]');
    assert.equal(await held(page), 1, "다시 보기 재생");
    await page.click('[data-replay="toggle"]');
    assert.equal(await held(page), 0, "재생 멈춤");
    await page.click('[data-replay="toggle"]');
    assert.equal(await held(page), 1);
    await page.keyboard.press("Escape");
    assert.equal(await held(page), 0, "다시 보기를 닫음");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const mode of ["deny", "none"]) {
  test(`화면 꺼짐 방지: ${mode === "deny" ? "거절되면" : "지원하지 않으면"} 조용히 지나간다`, async () => {
    const { context, page, errors } = await openPage(fakeWake, mode, { frameClock: true });
    try {
      await clickHomeMode(page, "marathon");
      await held(page, 300);
      assert.equal(await screen(page), "play");
      assert.equal(await held(page), 0);
      assert.equal(await page.evaluate(() => window.wake.requests), mode === "deny" ? 1 : 0, "되풀이해 묻지 않는다");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

const cells = new Uint8Array(PUZZLE_CELLS);
cells.fill(1, cells.length - 10);
cells.fill(0, cells.length - 7, cells.length - 3);
const puzzle = encodePuzzle({ cells, pieces: "I", title: "공유 시험", base: "modern", checked: 2 }, { checked: true });
const second = encodePuzzle({ cells, pieces: "IO", title: "둘째 판", base: "modern" });
const seed = {
  customPuzzles: { made: [{ id: "fixture", code: puzzle, checked: 2 }] },
  puzzlePacks: [{ code: encodePack({ title: "시험 팩", puzzles: [puzzle, second] }), cleared: [] }],
};

/** 저장 데이터를 심고 가짜 공유창·클립보드를 넣는다. share: "ok" | 거절할 오류 이름 | null(지원하지 않음) */
const fakeShare = ({ seed, share }) => {
  localStorage.setItem("tetrisharp:customPuzzles", JSON.stringify(seed.customPuzzles));
  localStorage.setItem("tetrisharp:puzzle:packs", JSON.stringify(seed.puzzlePacks));
  window.shared = [];
  window.copied = [];
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async text => void window.copied.push(text) },
  });
  Object.defineProperty(navigator, "share", {
    value:
      share === null
        ? undefined
        : async data => {
            window.shared.push(data);
            if (share !== "ok") throw new DOMException("x", share);
          },
  });
};

/** 링크를 복사하는 자리를 차례로 열어 visit(이름, 복사 버튼, 공유 버튼)을 부른다 */
const eachShareSpot = async (page, visit) => {
  const closeAll = () => page.$$eval("dialog[open]", dialogs => dialogs.forEach(d => d.close()));

  await clickHome(page, '[data-rules="custom"]');
  await page.click("#edit-rules");
  await page.click("#rules-editor .dialog-tabs [data-value] >> nth=-1");
  await visit("규칙", "#rule-share-link", "#rule-share-send");
  await closeAll();

  await clickHome(page, "#open-puzzles");
  await page.click('#puzzles .dialog-tabs [data-value="mine"]');
  await visit("만든 퍼즐", "[data-made-link]", "[data-made-send]");
  await page.click("[data-made-play] >> nth=0");
  await page.waitForFunction(() => document.body.dataset.screen !== "menu");
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");

  await clickHome(page, "#open-puzzle-packs");
  await page.click("#pack-open-0");
  await visit("퍼즐 팩", "#pack-share", "#pack-send");
  await closeAll();

  await clickHome(page, "#open-puzzles");
  await page.click('#puzzles .dialog-tabs [data-value="mine"]');
  await page.click(".custom-puzzle-row .menu-row");
  await visit("퍼즐 편집기", "#puzzle-copy", "#puzzle-send");
  await closeAll();
};

test("공유창: 링크를 넘기고, 닫으면 조용히, 열지 못하면 복사한다", async () => {
  for (const share of ["ok", "AbortError", "NotAllowedError"]) {
    const { context, page, errors, blocked } = await openPage(fakeShare, { seed, share });
    try {
      await eachShareSpot(page, async (name, copy, send) => {
        await page.evaluate(() => ((window.shared = []), (window.copied = [])));
        await page.click(send);
        const { shared, copied } = await page.evaluate(() => ({ shared: window.shared, copied: window.copied }));
        assert.equal(shared.length, 1, `${name} ${share}`);
        assert.match(shared[0].url, /#(rules|puzzle|pack)=/, name);
        assert.deepEqual(copied, share === "NotAllowedError" ? [shared[0].url] : [], `${name} ${share}`);
        // 복사 버튼은 그대로 남는다
        await page.click(copy);
        assert.equal(await page.evaluate(() => window.copied.at(-1)), shared[0].url, name);
      });
      assert.deepEqual(errors, []);
      assert.deepEqual(blocked, []);
    } finally {
      await context.close();
    }
  }
});

test("공유창: 지원하지 않으면 버튼이 없다", async () => {
  const { context, page } = await openPage(fakeShare, { seed, share: null });
  try {
    await eachShareSpot(page, async (name, copy, send) => {
      assert.equal(await page.locator(send).count(), 0, name);
      assert.ok(await page.locator(copy).first().isVisible(), name);
    });
  } finally {
    await context.close();
  }
});

for (const [width, height] of [
  [360, 640],
  [844, 390],
]) {
  test(`공유 버튼 배치: 넘침·잘림·겹침 없음 (${width}×${height})`, { timeout: 120000 }, async () => {
    const problems = [];
    for (const locale of ["ko-KR", "en-US"]) {
      const context = await browser.newContext({ locale, viewport: { width, height }, hasTouch: true });
      await context.addInitScript(fakeShare, { seed, share: "ok" });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(url);
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      await eachShareSpot(page, async (name, _copy, send) => {
        await page.locator(send).scrollIntoViewIfNeeded();
        for (const font of ["", ':root { --font-ui: "DejaVu Sans"; }']) {
          const style = font ? await page.addStyleTag({ content: font }) : null;
          await page.waitForTimeout(50);
          const found = await page.evaluate(auditInPage);
          problems.push(...found.map(p => `${locale} ${font ? "DejaVu" : "기본"} ${name}: ${p}`));
          await style?.evaluate(el => el.remove());
        }
      });
      await context.close();
    }
    assert.deepEqual(problems, []);
  });
}

const SIZES = [
  [360, 640],
  [390, 844],
  [844, 390],
  [1440, 900],
];

/** 지금 화면을 기본 글꼴과 DejaVu Sans로 검수한다 */
const auditBothFonts = async (page, where) => {
  const problems = [];
  for (const font of ["", ':root { --font-ui: "DejaVu Sans"; }']) {
    const style = font ? await page.addStyleTag({ content: font }) : null;
    await page.waitForTimeout(50);
    const found = await page.evaluate(auditInPage);
    problems.push(...found.map(p => `${where} ${font ? "DejaVu" : "기본"}: ${p}`));
    await style?.evaluate(el => el.remove());
  }
  return problems;
};

test("오늘의 도전: 기록이 있는 대화상자에 넘침·잘림·겹침 없음(공유창 있음·없음)", { timeout: 120000 }, async () => {
  const date = "2026-12-25";
  const replay = botDailyReplay(date);
  const key = `${replay.mode}|modern`;
  const storage = {
    "tetrisharp:records": { [key]: [{ ...replay.result, date }] },
    "tetrisharp:replay:best": { [key]: [replay] },
  };
  const init = ({ storage, share }) => {
    for (const [name, value] of Object.entries(storage)) localStorage.setItem(name, JSON.stringify(value));
    Object.defineProperty(navigator, "share", { value: share ? async () => {} : undefined });
  };
  const problems = [];
  for (const share of [true, false]) {
    for (const locale of ["ko-KR", "en-US"]) {
      for (const [width, height] of SIZES) {
        const { context, page, errors } = await openPage(
          init,
          { storage, share },
          {
            locale,
            viewport: { width, height },
            hasTouch: width < 900,
          }
        );
        await page.clock.setFixedTime(new Date(2026, 11, 25, 12));
        await clickHomeMode(page, "daily");
        await page.locator("#daily-code").waitFor();
        assert.equal(await page.locator("#daily-send").count(), share ? 1 : 0);
        const where = `${locale} ${width}×${height} ${share ? "공유" : "복사만"}`;
        problems.push(...(await auditBothFonts(page, where)));
        await page.locator("#daily-link").scrollIntoViewIfNeeded();
        problems.push(...(await auditBothFonts(page, `${where} 아래`)));
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("시간차 공유창: 넘침·잘림·겹침 없음", { timeout: 120000 }, async () => {
  const problems = [];
  const init = () => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    Object.defineProperty(navigator, "share", { value: async () => {} });
  };
  for (const locale of ["ko-KR", "en-US"]) {
    for (const [width, height] of SIZES) {
      const { context, page, errors } = await openPage(init, undefined, {
        locale,
        frameClock: true,
        viewport: { width, height },
        hasTouch: width < 900,
      });
      const advance = () => page.evaluate(() => window.advanceFrame());
      await clickHomeMode(page, "time-shift-1");
      await page.click('[data-time-shift-stage="time-shift-1"]');
      await advance();
      for (const key of ["ArrowLeft", "Space", "ArrowRight", "Space"]) {
        await page.keyboard.press(key);
        await advance();
        if (key === "Space") await advance();
      }
      await page.click('#results [data-action="export"]');
      await page.locator("#time-shift-send").waitFor();
      problems.push(...(await auditBothFonts(page, `${locale} ${width}×${height}`)));
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  assert.deepEqual(problems, []);
});
