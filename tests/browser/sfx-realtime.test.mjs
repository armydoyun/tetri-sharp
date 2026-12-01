// 실시간 Web Audio에서 효과음의 시작이 튀지 않는지 녹음해서 본다.
// 오프라인 렌더링(OfflineAudioContext)은 렌더링 전에 노드가 모두 붙어 있어, 재생 중에 새로 붙는 노드의 처음 게인 값(1)이
// 시작 블록의 남은 칸에 새어 나가던 "틱"을 재현하지 못했다.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";

test("실시간 효과음: 소리는 무음에서 매끄럽게 시작한다(시작 블록에 원음이 새지 않는다)", async t => {
  const { outputFiles } = await build({
    stdin: { contents: 'export { createSfx } from "./js/audio/sfx.js";', resolveDir: process.cwd() },
    bundle: true,
    format: "iife",
    globalName: "audioTest",
    write: false,
  });
  const options = launchOptions(chromium);
  const browser = await chromium.launch({
    ...options,
    args: [...(options.args ?? []), "--autoplay-policy=no-user-gesture-required"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });

  const result = await page.evaluate(async () => {
    /** @type {Record<string, { onsets: number[], state: string }>} */
    const out = {};
    // 잡음 소리가 많은 묶음일수록 잘 드러났다(우편·벨벳)
    for (const set of ["post", "velvet"]) {
      const chunks = [];
      const Real = window.AudioContext;
      let context = null;
      window.AudioContext = class extends Real {
        constructor() {
          super();
          context = this;
          // 출력 앞에 녹음 탭을 끼운다
          const tap = super.createGain();
          const recorder = this.createScriptProcessor(1024, 1, 1);
          recorder.onaudioprocess = event => chunks.push(Array.from(event.inputBuffer.getChannelData(0)));
          tap.connect(recorder);
          recorder.connect(super.destination);
          Object.defineProperty(this, "destination", { get: () => tap });
        }
      };
      const sfx = window.audioTest.createSfx({ getVolume: () => 100, getSet: () => set });
      for (let i = 0; i < 12; i++) {
        sfx.play(["move", "rotate", "hardDrop", "lock", "kick", "hold"][i % 6]);
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      window.AudioContext = Real;
      const data = chunks.flat();
      const rate = context?.sampleRate ?? 48000;
      // 1ms 넘는 무음 뒤 소리가 시작하는 곳마다: 첫 세 샘플 크기 / 그 뒤 12ms의 정점
      const onsets = [];
      let quiet = 0;
      for (let i = 0; i < data.length - 2; i++) {
        if (Math.abs(data[i]) < 1e-6) {
          quiet++;
          continue;
        }
        if (quiet >= rate / 1000) {
          let peak = 0;
          for (let k = i; k < Math.min(data.length, i + rate * 0.012); k++) peak = Math.max(peak, Math.abs(data[k]));
          onsets.push(Math.max(Math.abs(data[i]), Math.abs(data[i + 1]), Math.abs(data[i + 2])) / (peak || 1));
        }
        quiet = 0;
      }
      out[set] = { onsets, state: context?.state ?? "none" };
      await context?.close();
    }
    return out;
  });

  for (const [set, { onsets, state }] of Object.entries(result)) {
    if (state !== "running" && !onsets.length) return t.skip(`실시간 오디오를 시작할 수 없는 환경(${state})`);
    assert.ok(onsets.length >= 6, `${set}: 소리 시작 ${onsets.length}개`);
    const abrupt = onsets.filter(ratio => ratio > 0.05);
    assert.deepEqual(abrupt, [], `${set}: 첫 샘플부터 정점의 5%를 넘게 시작한 소리`);
  }
});
