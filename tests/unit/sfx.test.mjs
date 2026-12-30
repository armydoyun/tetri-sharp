import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVE_SOFT_MIX, SOUND_NAMES, SOUND_SETS, createSfx, soundsFor } from "../../js/audio/sfx.js";
import { THEMES } from "../../js/render/themes.js";
import { createGame } from "../../js/core/engine.js";
import { MODERN } from "../../js/rules/presets.js";
import { DEFAULT_SETTINGS, sanitizeSettings } from "../../js/storage/settings.js";

test("이벤트 → 소리: 같은 프레임의 같은 소리는 한 번만", () => {
  assert.deepEqual(soundsFor([{ type: "move" }, { type: "move" }, { type: "rotate", kick: 0 }]), ["move", "rotate"]);
  assert.deepEqual(soundsFor([{ type: "rotate", kick: 2 }]), ["kick"]);
});

test("하드 드롭으로 고정하면 고정 소리 대신 하드 드롭 소리", () => {
  const lock = { type: "lock", lines: 0, tspin: "none", perfect: false, b2b: false, combo: -1 };
  assert.deepEqual(soundsFor([{ type: "hardDrop" }, lock]), ["hardDrop"]);
  assert.deepEqual(soundsFor([lock]), ["lock"]);
});

test("줄 삭제 종류마다 다른 소리, B2B·콤보는 덧붙인다", () => {
  const lock = o => ({ type: "lock", lines: 0, tspin: "none", perfect: false, b2b: false, combo: -1, ...o });
  assert.deepEqual(soundsFor([lock({ lines: 2 })]), ["clear2"]);
  assert.deepEqual(soundsFor([lock({ lines: 4, b2b: true, combo: 3 })]), ["quad", "b2b", "combo3"]);
  assert.deepEqual(soundsFor([lock({ lines: 2, tspin: "full" })]), ["tspin"]);
  assert.deepEqual(soundsFor([lock({ lines: 1, perfect: true })]), ["perfect"]);
  assert.deepEqual(soundsFor([lock({ combo: 40, lines: 1 })]), ["clear1", "combo12"]);
});

test("승리는 완주와 같은 소리, 실패는 게임 오버 소리", () => {
  const sound = result => soundsFor([{ type: "finish", result }]);
  for (const result of ["clear", "win"]) assert.deepEqual(sound(result), ["clearGoal"], result);
  for (const result of ["fail", "echoBlocked"]) assert.deepEqual(sound(result), ["gameOver"], result);
  for (const result of ["timeUp", "comboBreak", "rewind"]) assert.deepEqual(sound(result), ["timeUp"], result);
});

test("고르는 소리는 모두 정의돼 있다", () => {
  const lock = o => ({ type: "lock", lines: 0, tspin: "none", perfect: false, b2b: false, combo: -1, ...o });
  const all = [
    ...[0, 1, 2, 3, 4].map(lines => lock({ lines })),
    lock({ tspin: "mini" }),
    { type: "hold" },
    { type: "levelUp" },
    { type: "garbage" },
    { type: "practice", success: true },
    { type: "practice", success: false },
    { type: "gameOver" },
    { type: "finish", result: "clear" },
    { type: "finish", result: "timeUp" },
  ];
  for (const e of all) for (const name of soundsFor([e])) assert.ok(SOUND_NAMES.includes(name), name);
});

test("엔진은 좌우 이동마다 move 이벤트를 낸다", () => {
  const game = createGame({ rules: MODERN, seed: 3 });
  game.step();
  const events = game.step({ held: 1, pressed: 1 });
  assert.ok(events.some(e => e.type === "move"));
});

test("효과음 크기 설정: 기본은 음소거(0), 0~100으로 맞춘다", () => {
  assert.equal(DEFAULT_SETTINGS.volume, 0);
  assert.equal(sanitizeSettings({}).volume, 0);
  assert.equal(sanitizeSettings({ volume: 0 }).volume, 0);
  assert.equal(sanitizeSettings({ volume: 400 }).volume, 100);
  assert.equal(sanitizeSettings({ volume: "x" }).volume, 0);
});

test("같은 프레임의 클리어는 조작과 하드 드롭보다 앞에 들리도록 섞는다", () => {
  const previous = globalThis.AudioContext;
  const peaks = [];
  // 두 프레임은 떨어진 순간이다(같은 순간의 연속 이동은 소리를 건너뛴다)
  const clock = { now: 0 };
  const parameter = {
    setValueAtTime() {},
    setValueCurveAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  const source = { connect() {}, start() {}, stop() {}, frequency: parameter };
  globalThis.AudioContext = class {
    get currentTime() {
      return clock.now;
    }
    sampleRate = 10;
    createBuffer() {
      return { getChannelData: () => new Float32Array(2) };
    }
    createGain() {
      return {
        connect() {},
        gain: {
          ...parameter,
          // 정점은 오르기 곡선의 끝값이다
          setValueCurveAtTime(curve) {
            peaks.push(curve[curve.length - 1]);
          },
        },
      };
    }
    createOscillator() {
      return { ...source };
    }
    createBufferSource() {
      return { ...source };
    }
    createBiquadFilter() {
      return { connect() {}, frequency: parameter, Q: { value: 0 }, type: "" };
    }
  };
  try {
    const sfx = createSfx({ getVolume: () => 100 });
    sfx.events([{ type: "move" }, { type: "rotate" }, { type: "hardDrop" }]);
    const actionPeaks = peaks.splice(0);
    clock.now = 1;
    sfx.events([{ type: "move" }, { type: "rotate" }, { type: "hardDrop" }, { type: "lock", lines: 1, tspin: "none" }]);
    assert.ok(actionPeaks.every((peak, i) => peaks[i] < peak));
    assert.ok(peaks.at(-1) > Math.max(...peaks.slice(0, -1)));
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
});

test("효과음 묶음: 테마마다 하나, 모든 묶음이 모든 소리를 갖고 서로 다르다", () => {
  assert.deepEqual(Object.keys(SOUND_SETS).sort(), Object.keys(THEMES).sort());
  for (const [id, set] of Object.entries(SOUND_SETS))
    for (const name of SOUND_NAMES) assert.ok(set[name]?.length, `${id}.${name}`);
  // 같은 사건이라도 묶음마다 음색이 다르다(이동·착지·1줄 셋을 묶어 비교)
  const sig = set => JSON.stringify([set.move, set.lock, set.clear1]);
  assert.equal(new Set(Object.values(SOUND_SETS).map(sig)).size, Object.keys(SOUND_SETS).length);
  // 고전 게임기 느낌(네모파·톱니파)은 쓰지 않는다
  for (const [id, set] of Object.entries(SOUND_SETS))
    for (const [name, parts] of Object.entries(set))
      for (const p of parts) assert.ok(!["square", "sawtooth"].includes(p.wave), `${id}.${name} ${p.wave}`);
});

test("효과음 묶음: 크기가 고르다(조각 하나 0.4 이하), 쓰레기 경고·게임 오버는 어느 묶음에서나 또렷하다", () => {
  const loud = parts => Math.max(...parts.map(p => p.gain * (1 + (p.partials ?? []).reduce((s, [, g]) => s + g, 0))));
  for (const [id, set] of Object.entries(SOUND_SETS)) {
    for (const [name, parts] of Object.entries(set)) assert.ok(loud(parts) <= 0.4, `${id}.${name} ${loud(parts)}`);
    for (const name of ["garbage", "gameOver"]) assert.ok(loud(set[name]) >= 0.15, `${id}.${name} ${loud(set[name])}`);
    assert.ok(loud(set.move) < loud(set.clear1), `${id}: 이동 < 1줄`);
  }
});

test("샤프 묶음은 스튜디오 묶음을 반음 올린 것이다", () => {
  const ratio = SOUND_SETS.sharp.clear1[0].f / SOUND_SETS.modern.clear1[0].f;
  assert.ok(Math.abs(ratio - Math.pow(2, 1 / 12)) < 1e-9);
});

test("효과음 설정: 테마 키만 받고 나머지는 테마 따라가기", () => {
  assert.equal(sanitizeSettings({ sound: "wood" }).sound, "theme");
  assert.equal(sanitizeSettings({ sound: "retro" }).sound, "retro");
  assert.equal(sanitizeSettings({ sound: "없음" }).sound, "theme");
});

test("좌우로 빠르게 이어지는 이동은 소리를 건너뛰거나 작게 내고, 한 칸 이동은 그대로 낸다", () => {
  const previous = globalThis.AudioContext;
  const clock = { now: 0 };
  /** @type {number[]} 소리마다 오르기 곡선의 정점 */
  const peaks = [];
  const parameter = {
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
    setValueCurveAtTime(curve) {
      // 오르기 곡선(정점에서 끝난다)만 센다
      if (curve[curve.length - 1] > 0) peaks.push(curve[curve.length - 1]);
    },
  };
  const source = { connect() {}, start() {}, stop() {}, frequency: parameter };
  globalThis.AudioContext = class {
    get currentTime() {
      return clock.now;
    }
    sampleRate = 10;
    createBuffer() {
      return { getChannelData: () => new Float32Array(2) };
    }
    createGain() {
      return { connect() {}, gain: { ...parameter } };
    }
    createOscillator() {
      return { ...source };
    }
    createBufferSource() {
      return { ...source };
    }
    createBiquadFilter() {
      return { connect() {}, frequency: parameter, Q: { value: 0 }, type: "" };
    }
  };
  try {
    const sfx = createSfx({ getVolume: () => 100 });
    const full = SOUND_SETS.modern.move[0].gain;
    // 매 프레임(16.7ms) 이동 10번: 45ms 안의 이동은 건너뛰고, 이어지는 이동은 작게
    for (let i = 0; i < 10; i++) {
      clock.now = i / 60;
      sfx.events([{ type: "move" }]);
    }
    assert.equal(peaks.length, 4, JSON.stringify(peaks));
    // 오디오 값은 32비트 실수라 근삿값으로 비교한다
    assert.ok(Math.abs(peaks[0] - full) < 1e-6, "첫 이동은 그대로");
    for (const peak of peaks.slice(1)) assert.ok(Math.abs(peak - full * MOVE_SOFT_MIX) < 1e-6, `${peak}`);
    // 잠시 쉬었다가 한 칸: 그대로
    peaks.length = 0;
    clock.now += 0.3;
    sfx.events([{ type: "move" }]);
    assert.equal(peaks.length, 1);
    assert.ok(Math.abs(peaks[0] - full) < 1e-6, `${peaks[0]}`);
  } finally {
    globalThis.AudioContext = previous;
  }
});
