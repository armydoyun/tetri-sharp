import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { buildThemePreview } from "../../tools/build-theme-preview.mjs";
import { launchOptions } from "../helpers/browser.mjs";

const openPreview = async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "tetri-theme-preview-"));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const html = await fs.readFile(await buildThemePreview(path.join(temp, "preview.html")));
  const server = http.createServer((_, res) =>
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html)
  );
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/theme-preview.html`;
  const browser = await chromium.launch(launchOptions(chromium));
  t.after(() => browser.close());
  return { browser, url };
};

test("독립 테마 견본에서 보드를 비교하고 효과음을 재생·정지한다", { timeout: 30_000 }, async t => {
  const { browser, url } = await openPreview(t);
  const page = await browser.newPage({ locale: "ko-KR", viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(5000);
  const requests = [];
  page.on("request", request => requests.push(request.url()));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  // 실제 Web Audio를 쓰면서 자동 재생과 출력 연결 해제를 관찰한다.
  await page.addInitScript(() => {
    window.auditionAudio = { contexts: 0, connections: 0, stops: 0, tones: 0 };
    const counter = window.auditionAudio;
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        counter.contexts++;
      }
      createGain() {
        const gain = super.createGain();
        const connect = gain.connect.bind(gain);
        const disconnect = gain.disconnect.bind(gain);
        const destination = this.destination;
        let output = false;
        gain.connect = (node, ...args) => {
          // 출력: 스피커 또는 그 앞의 리미터(WaveShaper)
          if (node === destination || node instanceof WaveShaperNode) {
            output = true;
            counter.connections++;
          }
          return connect(node, ...args);
        };
        gain.disconnect = (...args) => {
          if (output) counter.stops++;
          return disconnect(...args);
        };
        return gain;
      }
      createOscillator() {
        counter.tones++;
        return super.createOscillator();
      }
    };
  });
  await page.goto(url);
  await page.context().setOffline(true);
  assert.equal(await page.locator("#candidate-name").textContent(), "포슬린");
  assert.equal(await page.locator("#audition-reference").getAttribute("data-value"), "white");
  assert.equal(await page.evaluate(() => window.auditionAudio.contexts), 0);

  const canvas = page.locator("#candidate-board");
  assert.equal((await canvas.boundingBox()).y, (await page.locator("#reference-board").boundingBox()).y);
  const stamp = () => canvas.evaluate(el => el.toDataURL());
  const before = await stamp();
  await page.getByRole("button", { name: "릴레이", exact: false }).first().click();
  assert.equal(await page.locator("#candidate-name").textContent(), "릴레이");
  assert.notEqual(await stamp(), before);
  assert.equal(await page.locator("#audition-reference").getAttribute("data-value"), "frame");

  const motion = page.getByRole("button", { name: "보드 동작 보기" });
  const still = await stamp();
  await motion.click();
  await page.waitForFunction(still => document.querySelector("#candidate-board").toDataURL() !== still, still);
  await motion.click();
  assert.equal(await stamp(), still);

  await page.locator("#audition-reference").click();
  await page.getByRole("option").filter({ hasText: "스튜디오" }).click();
  assert.equal(await page.locator("#audition-reference").getAttribute("data-value"), "modern");

  await page.getByRole("button", { name: "A/B 비교" }).click();
  await page.getByRole("button", { name: "게임 오버" }).click();
  const status = page.locator("#play-status");
  await status.filter({ hasText: "릴레이 · 게임 오버 재생 중" }).waitFor();
  await status.filter({ hasText: "스튜디오 · 게임 오버 재생 중" }).waitFor();
  await status.filter({ hasText: "재생 완료" }).waitFor();
  await page.waitForFunction(() => window.auditionAudio.stops === 1);
  const played = await page.evaluate(() => window.auditionAudio);
  assert.deepEqual(played, { contexts: 1, connections: 1, stops: 1, tones: 7 });

  await page.getByRole("button", { name: "연속 재생" }).click();
  await page.getByRole("button", { name: "정지" }).click();
  assert.equal(await status.textContent(), "재생을 멈췄어요.");
  await page.waitForFunction(() => window.auditionAudio.stops === 2);
  await page.getByRole("slider", { name: "음량" }).focus();
  await page.keyboard.press("Home");
  await page.getByRole("button", { name: "하드 드롭" }).click();
  assert.equal(await status.textContent(), "음량이 0이에요.");
  assert.equal(await page.evaluate(() => window.auditionAudio.connections), 2);
  const clearStage = page.locator("#candidate-board");
  const baseline = await clearStage.evaluate(el => el.toDataURL());
  // 릴레이는 두 칸 묶음이 교대로 접힌다. 첫 묶음의 바깥이 먼저 지워진다.
  const sweep = await clearStage.evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    const cell = canvas.height / 9;
    const bx = Math.round(4.4 * cell);
    const pixel = x => Array.from(ctx.getImageData(bx + (x + 0.375) * cell, 4.75 * cell, 1, 1).data);
    const read = () => [pixel(0), pixel(2)];
    const raf = window.requestAnimationFrame;
    let step;
    try {
      window.requestAnimationFrame = callback => {
        step = callback;
        return 0x7fffffff;
      };
      document.querySelector('[data-sound="quad"]').click();
      const start = performance.now();
      const initial = read();
      step(start + 100);
      const middle = read();
      step(start + 320);
      return { initial, middle, end: read() };
    } finally {
      window.requestAnimationFrame = raf;
    }
  });
  assert.notDeepEqual(sweep.initial[0], sweep.middle[0]);
  assert.deepEqual(sweep.middle[0], sweep.end[0]);
  assert.notDeepEqual(sweep.middle[1], sweep.end[1]);
  await page.getByRole("button", { name: "4줄", exact: true }).click();
  assert.notEqual(await clearStage.evaluate(el => el.toDataURL()), baseline);
  await status.filter({ hasText: "스튜디오 · 4줄 재생 중" }).waitFor();
  await status.filter({ hasText: "재생 완료" }).waitFor();
  assert.equal(await clearStage.evaluate(el => el.toDataURL()), baseline);
  assert.equal(await page.evaluate(() => window.auditionAudio.connections), 2);
  const choices = page.locator("#audition-candidates button");
  assert.equal(await choices.count(), 11);
  for (const name of ["프레스", "필름", "우편", "카본", "체스넛", "백야", "먹빛"]) {
    await choices.getByText(name, { exact: true }).click();
    assert.equal(await page.locator("#candidate-name").textContent(), name);
  }
  await page.getByRole("slider", { name: "음량" }).focus();
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "게임 오버" }).click();
  await status.filter({ hasText: "먹빛 · 게임 오버 재생 중" }).waitFor();
  await status.filter({ hasText: "재생 완료" }).waitFor();
  assert.ok((await page.evaluate(() => window.auditionAudio.connections)) > 2);

  const categories = page.locator("#theme-category");
  await categories.getByRole("button", { name: "기존 테마" }).click();
  assert.equal(await choices.count(), 10);
  await page.locator('#audition-candidates button[data-value="sharp"]').click();
  assert.equal(await page.locator("#candidate-name").textContent(), "샤프");
  assert.equal(await page.locator("#audition-reference").getAttribute("data-value"), "sharp");
  await page.getByRole("button", { name: "2줄", exact: true }).click();
  await status.filter({ hasText: "샤프 견본 · 2줄 재생 중" }).waitFor();
  await status.filter({ hasText: "샤프 원본 · 2줄 재생 중" }).waitFor();
  await status.filter({ hasText: "재생 완료" }).waitFor();
  await categories.getByRole("button", { name: "새 테마" }).click();
  assert.equal(await choices.count(), 11);
  assert.equal(await page.locator("#candidate-name").textContent(), "먹빛");
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, [url]);

  for (const [locale, width, height] of [
    ["ko-KR", 360, 800],
    ["en-US", 390, 844],
    ["en-US", 844, 390],
  ]) {
    const mobile = await browser.newPage({
      locale,
      viewport: { width, height },
      reducedMotion: "reduce",
      isMobile: true,
    });
    await mobile.goto(url);
    const layout = await mobile.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      sounds: document.querySelectorAll("[data-sound]").length,
      samples: document.querySelectorAll("[data-motion]").length,
      clipped: [...document.querySelectorAll(".select-value, .btn-label, .choice-card strong")].filter(
        label => label.scrollWidth > label.clientWidth + 1
      ).length,
    }));
    assert.equal(layout.width, layout.viewport, `${locale} ${width} 가로 넘침`);
    assert.equal(layout.sounds, 14);
    assert.equal(layout.samples, 10);
    assert.equal(layout.clipped, 0, `${locale} ${width} 단추 이름 잘림`);
    await mobile.close();
  }
});

test("테마 21종에서 무음으로 재생해도 기본·상황별 연출과 연속 장면이 그려진다", { timeout: 45_000 }, async t => {
  const { browser, url } = await openPreview(t);
  const page = await browser.newPage({ locale: "ko-KR" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // 연출 시간은 fastForward로만 흘린다. 시계가 실시간으로도 흐르면 rAF를 처리하던 중에 들어온
  // fastForward를 Playwright(1.48)가 되감아, 예약한 종료 타이머가 끝내 울리지 않을 수 있다.
  await page.clock.install({ time: 0 });
  await page.goto(url);
  await page.clock.pauseAt(60_000);
  await page.getByRole("slider", { name: "음량" }).focus();
  await page.keyboard.press("Home");
  const samples = [
    ["next", 320],
    ["hold", 530],
    ["spin", 485],
    ["perfect", 900],
    ["combo", 440],
    ["flow", 2900],
    ["danger", 1140],
    ["kick", 540],
    ["cancel", 1080],
    ["record", 1090],
  ];
  const choices = page.locator("#audition-candidates button");
  const canvas = page.locator("#candidate-board");
  const stamp = () => canvas.evaluate(el => el.toDataURL());
  const tested = new Set();
  for (const category of ["새 테마", "기존 테마"]) {
    await page.getByRole("button", { name: category }).click();
    for (const choice of await choices.all()) {
      await choice.evaluate(button => button.click());
      const theme = await choice.getAttribute("data-value");
      tested.add(theme);
      const idle = await stamp();
      for (const [id, at] of samples) {
        await page.locator(`[data-motion="${id}"]`).evaluate(button => button.click());
        const initial = await stamp();
        assert.notEqual(initial, idle, `${theme} ${id} 장면 진입`);
        await page.clock.fastForward(at);
        assert.notEqual(await stamp(), initial, `${theme} ${id} 연출 진행`);
      }
      await page.getByRole("button", { name: "정지" }).evaluate(button => button.click());
      assert.equal(await stamp(), idle, `${theme} 정지 후 복귀`);
    }
  }
  assert.equal(tested.size, 21);

  // 인접한 줄 삭제 메뉴에서도 회전 후의 같은 장면을 즉시 재생한다.
  const spin = page.locator('[data-motion="spin"]');
  await spin.evaluate(button => button.click());
  const setup = await stamp();
  await page.locator('[data-sound="tspin"]').evaluate(button => button.click());
  const impact = await stamp();
  assert.notEqual(impact, setup, "줄 삭제 메뉴는 회전 준비를 건너뛰고 바로 T스핀을 표시한다");
  await page.clock.fastForward(120);
  assert.notEqual(await stamp(), impact, "T스핀 확정 후에도 테마의 연출이 진행된다");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "A/B 비교" }).click();
  await page.locator('[data-motion="kick"]').click();
  assert.equal(await page.locator("#candidate-card").getAttribute("data-playing"), "true");
  await page.clock.fastForward(1480);
  assert.equal(await page.locator("#reference-card").getAttribute("data-playing"), "true");
  await page.clock.fastForward(1480);
  assert.equal(await page.locator("#play-status").textContent(), "재생 완료");
  assert.deepEqual(errors, []);
});
