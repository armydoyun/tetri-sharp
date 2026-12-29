import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";

test("Web Audio 효과음: 소리 조각의 끝, 음량 변경, 정지를 무음까지 이어서 렌더링한다", async t => {
  const { outputFiles } = await build({
    stdin: {
      contents: 'export { createSfx, SOUND_SETS, SCHEDULE_AHEAD } from "./js/audio/sfx.js";',
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "iife",
    globalName: "audioTest",
    write: false,
  });
  const browser = await chromium.launch(launchOptions(chromium));
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });

  const result = await page.evaluate(async () => {
    const rate = 48000;
    const duration = 0.14;
    // 소리는 지금보다 SCHEDULE_AHEAD 뒤에 시작한다
    const at = window.audioTest.SCHEDULE_AHEAD;
    const sample = seconds => Math.ceil(seconds * rate);
    const createContext = () => new OfflineAudioContext(1, sample(1), rate);
    const render = async change => {
      let volume = 100;
      const ctx = createContext();
      window.AudioContext = function () {
        return ctx;
      };
      const sfx = window.audioTest.createSfx({
        getVolume: () => volume,
        // 리미터가 누르기 시작하는 크기(0.7) 아래로 흘려 게인 곡선만 본다
        sets: { modern: { probe: [{ at: 0, f: 0, wave: "noise", gain: 0.5, dur: duration }] } },
      });
      // 일정한 입력을 흘려 잡음 파형의 영향을 빼고 게인 곡선만 관찰한다.
      const random = Math.random;
      Math.random = () => 1;
      try {
        sfx.play("probe");
      } finally {
        Math.random = random;
      }
      let changedAt = null;
      let retargetedAt = null;
      if (change) {
        void ctx.suspend(at + 0.011).then(() => {
          changedAt = ctx.currentTime;
          if (change === "stop") sfx.stop();
          else {
            volume = 0;
            sfx.setVolume();
          }
          void ctx.resume();
        });
      }
      if (change === "retarget") {
        void ctx.suspend(at + 0.019).then(() => {
          retargetedAt = ctx.currentTime;
          volume = 60;
          sfx.setVolume();
          void ctx.resume();
        });
      }
      const rendered = await ctx.startRendering();
      return { samples: rendered.getChannelData(0), changedAt, retargetedAt };
    };
    const steady = await render(null);
    const mute = await render("mute");
    const stopped = await render("stop");
    const retargeted = await render("retarget");
    const pivot = sample(retargeted.retargetedAt);
    const settled = sample(retargeted.retargetedAt + 0.018);
    const measure = ({ samples, changedAt }) => {
      const i = sample(changedAt);
      return {
        input: steady.samples[i - 1],
        before: samples[i - 1],
        after: samples[i],
        faded: samples[sample(changedAt + 0.008)] / steady.samples[sample(changedAt + 0.008)],
        rest: Math.max(...samples.subarray(sample(changedAt + 0.018), sample(at + 0.095)).map(Math.abs)),
      };
    };
    const peaks = {};
    for (const name of Object.keys(window.audioTest.SOUND_SETS)) {
      const ctx = createContext();
      window.AudioContext = function () {
        return ctx;
      };
      const sfx = window.audioTest.createSfx({ getVolume: () => 100, getSet: () => name });
      sfx.events([
        { type: "hardDrop" },
        { type: "lock", lines: 4, tspin: "none", b2b: true, combo: 12 },
        { type: "levelUp" },
        { type: "finish", result: "clear" },
      ]);
      const data = (await ctx.startRendering()).getChannelData(0);
      peaks[name] = data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
    }
    return {
      onset: steady.samples[sample(at)],
      retargetJump: Math.abs(retargeted.samples[pivot] - retargeted.samples[pivot - 1]),
      retargetGain: retargeted.samples[settled] / steady.samples[settled],
      tail: Math.max(...steady.samples.subarray(sample(at + duration + 0.001), sample(at + 0.165)).map(Math.abs)),
      mute: measure(mute),
      stopped: measure(stopped),
      peaks,
    };
  });

  assert.ok(Math.abs(result.onset) < 0.000001);
  assert.ok(result.retargetJump < 0.01);
  assert.ok(Math.abs(result.retargetGain - 0.36) < 0.001, `retargetGain ${result.retargetGain}`);
  assert.equal(result.tail, 0, "소리 조각이 끝나면 게인은 정확히 0");
  for (const [action, signal] of Object.entries({ mute: result.mute, stop: result.stopped })) {
    assert.ok(signal.input > 0.1, `${action}: ${JSON.stringify(signal)}`);
    assert.ok(Math.abs(signal.after - signal.before) < 0.01, `${action}: ${JSON.stringify(signal)}`);
    assert.ok(signal.faded > 0.35 && signal.faded < 0.65, action);
    assert.equal(signal.rest, 0, action);
  }
  for (const [theme, peak] of Object.entries(result.peaks)) {
    assert.ok(peak > 0.01 && peak < 1, `${theme}: peak ${peak}`);
  }
});

test("Web Audio 효과음: 소리는 0에서 매끄럽게 오르고, 겹친 소리도 리미터로 1을 넘지 않는다", async t => {
  const { outputFiles } = await build({
    stdin: {
      contents: 'export { createSfx, SOUND_SETS } from "./js/audio/sfx.js";',
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "iife",
    globalName: "audioTest",
    write: false,
  });
  const browser = await chromium.launch(launchOptions(chromium));
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const rate = 48000;
    // 오르기: 일정한 입력(크기 0.5)을 흘려 시작 10ms의 게인 곡선을 본다. 예전 지수 램프는 끝에서 계단처럼 튀었다
    // (한 샘플 점프 0.023, 꺾임 0.024)
    const ctx = new OfflineAudioContext(1, rate / 4, rate);
    window.AudioContext = function () {
      return ctx;
    };
    const probe = window.audioTest.createSfx({
      getVolume: () => 100,
      sets: { modern: { probe: [{ at: 0, f: 0, wave: "noise", gain: 0.5, dur: 0.1 }] } },
    });
    const random = Math.random;
    Math.random = () => 1;
    try {
      probe.play("probe");
    } finally {
      Math.random = random;
    }
    const d = (await ctx.startRendering()).getChannelData(0);
    const start = d.findIndex(x => x !== 0);
    let jump = 0;
    let bend = 0;
    for (let i = Math.max(1, start - 2); i < start + Math.round(0.01 * rate); i++) {
      jump = Math.max(jump, Math.abs(d[i] - d[i - 1]));
      bend = Math.max(bend, Math.abs(d[i + 1] - 2 * d[i] + d[i - 1]));
    }
    // 겹침: 빠른 플레이(4줄·B2B·콤보 뒤 50ms마다 조작과 줄 삭제)에서 묶음마다 가장 큰 크기
    const peaks = {};
    for (const set of Object.keys(window.audioTest.SOUND_SETS)) {
      const busy = new OfflineAudioContext(1, rate, rate);
      window.AudioContext = function () {
        return busy;
      };
      // 멈춘 지점은 시험만 푼다. 효과음의 ensure()는 "suspended"를 보면 resume()를 부르는데(자동 재생 정책용),
      // 오프라인 렌더에서는 예약하는 도중에 렌더가 풀려 달아나 뒤의 소리가 빠진다.
      const release = busy.resume.bind(busy);
      busy.resume = () => Promise.resolve();
      const sfx = window.audioTest.createSfx({ getVolume: () => 100, getSet: () => set });
      const frames = [
        [{ type: "hardDrop" }, { type: "lock", lines: 4, tspin: "none", b2b: true, combo: 5 }],
        [{ type: "move" }],
        [{ type: "rotate" }],
        [{ type: "move" }],
        [{ type: "hardDrop" }, { type: "lock", lines: 3, tspin: "none", combo: 6 }],
        [{ type: "levelUp" }, { type: "move" }],
        [{ type: "hardDrop" }, { type: "lock", lines: 2, tspin: "none", combo: 7 }],
      ];
      frames.forEach((events, i) => {
        void busy.suspend(i * 0.05 + 0.01).then(() => {
          sfx.events(events);
          void release();
        });
      });
      const data = (await busy.startRendering()).getChannelData(0);
      peaks[set] = data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
    }
    return { jump, bend, peaks };
  });
  assert.ok(result.jump < 0.006, `한 샘플 점프 ${result.jump}`);
  assert.ok(result.bend < 0.004, `꺾임 ${result.bend}`);
  for (const [set, peak] of Object.entries(result.peaks)) assert.ok(peak > 0.01 && peak < 1, `${set}: ${peak}`);
});

test("Web Audio 효과음: 예약하는 동안 오디오 시계가 시작 시각을 지나도 오류 없이 낸다", async t => {
  const { outputFiles } = await build({
    stdin: {
      contents: 'export { createSfx, SOUND_SETS } from "./js/audio/sfx.js";',
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "iife",
    globalName: "audioTest",
    write: false,
  });
  const browser = await chromium.launch(launchOptions(chromium));
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const rate = 48000;
    const failures = [];
    let quietest = 1;
    let loudest = 0;
    // 메인 스레드가 밀린 상황: 효과음이 읽는 시계를 실제보다 늦춰 시작 시각이 이미 지나 있게 한다.
    for (const late of [0.025, 0.028, 0.05]) {
      for (const [set, sounds] of Object.entries(window.audioTest.SOUND_SETS)) {
        const ctx = new OfflineAudioContext(1, rate, rate);
        const now = () => ctx.currentTime;
        const stale = new Proxy(ctx, {
          get: (target, key) => {
            if (key === "currentTime") return now() - late;
            if (key === "resume") return () => Promise.resolve();
            const value = Reflect.get(target, key, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
        window.AudioContext = function () {
          return stale;
        };
        const sfx = window.audioTest.createSfx({ getVolume: () => 100, getSet: () => set });
        void ctx.suspend(0.2).then(() => {
          for (const name of Object.keys(sounds)) {
            try {
              sfx.play(name);
            } catch (error) {
              failures.push(`${set}.${name} (${late}s): ${error.name}`);
            }
          }
          void ctx.resume();
        });
        const data = (await ctx.startRendering()).getChannelData(0);
        const peak = data.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
        quietest = Math.min(quietest, peak);
        loudest = Math.max(loudest, peak);
      }
    }
    return { failures, quietest, loudest };
  });
  assert.deepEqual(result.failures.slice(0, 5), [], `${result.failures.length}개 소리가 오류`);
  assert.ok(result.quietest > 0.01 && result.loudest <= 1, `peak ${result.quietest}~${result.loudest}`);
});
