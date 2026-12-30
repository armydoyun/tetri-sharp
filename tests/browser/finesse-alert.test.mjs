// 판 중 피네스 실수 알림(G15)의 네 설정 값과 정보 칸의 실시간 수치(G16)
import { test } from "node:test";
import assert from "node:assert/strict";
import { findMode } from "../../js/modes/index.js";
import { analyzeReplay } from "../../js/replay/analyze.js";
import { clickHome, openPage, startMode, text, visible } from "../helpers/app-harness.mjs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";

/** 카운트다운 없이 설정을 심고, 낸 소리(발진기) 수를 센다 */
const setup = settings => {
  window.sounds = 0;
  const create = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    window.sounds += 1;
    return create.call(this);
  };
  if (sessionStorage.getItem("set")) return;
  sessionStorage.setItem("set", "1");
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" }, ...settings }));
};
const open = (settings, options) => openPage(setup, settings, { frameClock: true, ...options });

/** 피스 하나를 하드 드롭한다. faulty면 갔다가 되돌아와(최소 0회인데 2회) 실수를 낸다. 돌려주는 값: 액션 글씨와 소리 수 */
const drop = (page, faulty) =>
  page.evaluate(wasted => {
    const action = document.getElementById("action");
    action.replaceChildren();
    window.sounds = 0;
    const tap = code => {
      for (const type of ["keydown", "keyup"]) {
        window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
        window.advanceFrame();
      }
    };
    if (wasted) for (const code of ["ArrowRight", "ArrowLeft"]) tap(code);
    tap("Space");
    window.advanceFrame();
    return { action: action.textContent, sounds: window.sounds };
  }, faulty);

const PATTERN = [false, true, false, true, true];
const screen = page => page.evaluate(() => document.body.dataset.screen);

test("표시·끔·표시+소리: 판 중 실수 수가 판 통계·리플레이 분석과 같고, 고른 만큼만 알린다", async () => {
  const sounds = {};
  for (const setting of ["off", "show", "sound"]) {
    const { context, page, errors } = await open({
      finesseAlert: setting,
      hudStats: { pps: true, kpp: true, finesse: true },
      volume: 50,
    });
    try {
      await startMode(page, "survival");
      sounds[setting] = [];
      let dropped = 0;
      let live = "";
      while ((await screen(page)) === "play" && dropped < 60) {
        const faulty = PATTERN[dropped % PATTERN.length];
        const got = await drop(page, faulty);
        sounds[setting].push(got.sounds);
        dropped += 1;
        if ((await screen(page)) !== "play") break;
        live = await text(page, "hud-finesse");
        assert.equal(got.action.includes("피네스 +2"), faulty && setting !== "off", `${setting} ${dropped}`);
      }
      assert.equal(await screen(page), "results");
      const replay = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:replay:last")));
      const analysis = analyzeReplay(replay, findMode);
      const expected = `${analysis.finesse.faults} / ${analysis.finesse.judged}`;
      assert.ok(analysis.finesse.faults > 2, expected);
      assert.equal(await text(page, "hud-finesse"), expected);
      assert.ok(live.endsWith(` / ${analysis.finesse.judged - 1}`), `${live} ${expected}`);
      await page.locator('[data-action="stats"]').dispatchEvent("click");
      const stats = await page.locator("#stats .stat-list").first().textContent();
      assert.ok(stats.includes(`${analysis.finesse.faults} (${analysis.finesse.judged})`), stats);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // 같은 입력이므로 소리 차이는 실수를 알리는 소리뿐이다(PATTERN의 둘째 피스가 실수)
  assert.equal(sounds.show[1], sounds.off[1]);
  assert.ok(sounds.sound[1] > sounds.show[1], `${sounds.sound} / ${sounds.show}`);
  assert.equal(sounds.sound[0], sounds.show[0]);
});

test("실수하면 다시 시작: 새 판이 시작되고 그만둔 판은 기록에 남지 않는다. 리플레이 재생에는 알림이 없다", async () => {
  const { context, page, errors } = await open({ finesseAlert: "restart" });
  try {
    await startMode(page, "sprint40");
    await drop(page, false);
    await drop(page, false);
    assert.equal(await text(page, "hud-pieces"), "2");
    const got = await drop(page, true);
    assert.ok(got.action.includes("피네스 +2") && got.action.includes("다시 시작"), got.action);
    assert.equal(await screen(page), "play");
    assert.equal(await text(page, "hud-pieces"), "0");
    // 새 판은 빈 판에서 그대로 이어지고, 눌렀던 키가 새 판으로 새지 않는다
    await drop(page, false);
    assert.equal(await text(page, "hud-pieces"), "1");
    const stored = await page.evaluate(() =>
      ["records", "replay:last", "sprint:history"].map(key => localStorage.getItem(`tetrisharp:${key}`))
    );
    assert.ok(
      stored.every(v => !v || v === "{}" || v === "null"),
      String(stored)
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }

  // 알림을 켠 채로 실수가 있는 판의 리플레이를 본다
  const second = await open({ finesseAlert: "show" });
  try {
    const { page: p } = second;
    await startMode(p, "survival");
    for (let i = 0; i < 60 && (await screen(p)) === "play"; i++) await drop(p, i % 2 === 1);
    await p.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem("tetrisharp:settings"));
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ ...settings, finesseAlert: "restart" }));
    });
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await clickHome(p, "#watch-last");
    const seen = await p.evaluate(() => {
      let found = "";
      for (let i = 0; i < 600; i++) {
        window.advanceFrame();
        found += document.getElementById("action").textContent;
      }
      return found;
    });
    assert.ok(!seen.includes("피네스"), seen);
    assert.equal(await screen(p), "replay");
    assert.deepEqual(second.errors, []);
  } finally {
    await second.context.close();
  }
});

test("실수하면 다시 시작: CPU 대전은 알림도 다시 시작도 없다", async () => {
  const { context, page, errors } = await open({ finesseAlert: "restart" });
  try {
    await page.click('[data-mode="versus"]');
    await page.click('#versus [data-level="easy"]');
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    const got = await drop(page, true);
    assert.ok(!got.action.includes("피네스"), got.action);
    assert.equal(await text(page, "hud-pieces"), "1");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("정보 칸: 처음에는 전과 같고, 설정에서 고른 수치가 판 중에도 바로 보인다", async () => {
  const { context, page, errors } = await open({}, { viewport: { width: 390, height: 844 } });
  const shown = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".hud [data-hud]")]
        .filter(cell => cell.getClientRects().length)
        .map(cell => cell.getAttribute("data-hud"))
    );
  const lines = () =>
    page.evaluate(
      () => new Set([...document.querySelectorAll(".hud [data-hud]")].flatMap(c => c.getClientRects()[0]?.y ?? [])).size
    );
  try {
    await startMode(page, "sprint40");
    assert.deepEqual(await shown(), ["time", "lines", "pieces", "split"]);
    assert.equal(await lines(), 1);
    await drop(page, true);

    await page.click("#pause-game");
    await page.click("#pause-settings");
    await page.click('#settings [data-value="visual"]');
    for (const key of ["kpp", "finesse"]) await page.click(`#set-hud-${key}`);
    await page.click("#settings-close");
    assert.deepEqual(await shown(), ["time", "lines", "pieces", "pps", "kpp", "split", "finesse"]);
    assert.equal(await lines(), 2);
    // 좌우 한 번씩 + 하드 드롭
    assert.equal(await text(page, "hud-kpp"), "3.00");
    assert.equal(await text(page, "hud-finesse"), "1 / 1");
    assert.equal(await visible(page, "hud-pps"), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("정보 칸: 모든 수치를 켜도 좁은 휴대폰에서 넘치지 않는다(대전 포함, 영어·넓은 글꼴)", async () => {
  for (const mode of ["marathon", "versus"]) {
    const { context, page, errors } = await open(
      { hudStats: { pps: true, kpp: true, finesse: true } },
      { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, locale: "en-US" }
    );
    try {
      await page.addStyleTag({ content: ':root { --font-ui: "DejaVu Sans"; }' });
      if (mode === "versus") {
        await page.click('[data-mode="versus"]');
        await page.click('#versus [data-level="easy"]');
        await page.waitForFunction(() => document.body.dataset.screen === "play");
      } else await startMode(page, mode);
      const problems = await page.evaluate(auditInPage);
      assert.deepEqual(problems, [], mode);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(width, 360, mode);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("실수하면 다시 시작: 좁은 휴대폰에서 알림 글이 카운트다운 상자와 겹치지 않는다(영어, 넓은 글꼴)", async () => {
  for (const font of [null, "DejaVu Sans"]) {
    const { context, page, errors } = await open(
      { finesseAlert: "restart", access: { countdown: "normal" } },
      { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, locale: "en-US" }
    );
    try {
      if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
      await clickHomeMode(page, "sprint40");
      await page.evaluate(() => {
        for (let i = 0; i < 80; i++) window.advanceFrame();
      });
      assert.equal(await screen(page), "play");
      const got = await drop(page, true);
      assert.ok(got.action.includes("Finesse +2"), got.action);
      assert.equal(await screen(page), "countdown");
      const boxes = await page.evaluate(() => {
        const range = document.createRange();
        const lines = [...document.querySelectorAll("#action > div")].flatMap(line => {
          range.selectNodeContents(line);
          return [...range.getClientRects()].map(r => r.toJSON());
        });
        return {
          lines,
          count: document.querySelector("#countdown > span").getBoundingClientRect().toJSON(),
          board: document.getElementById("board").getBoundingClientRect().toJSON(),
        };
      });
      assert.ok(boxes.lines.length >= 2, JSON.stringify(boxes));
      for (const line of boxes.lines) {
        assert.ok(line.bottom <= boxes.count.top, `${font}: ${JSON.stringify(boxes)}`);
        assert.ok(line.top >= boxes.board.top, `${font}: ${JSON.stringify(boxes)}`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
