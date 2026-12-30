// 효과음: 파일 없이 Web Audio로 그때그때 합성한다(한 파일 배포본 용량을 늘리지 않는다).
// 소리 정의(테마마다 한 묶음)는 js/audio/sound-sets.js.
// 엔진 이벤트를 받아 소리를 고른다. 같은 프레임에 같은 소리가 여러 번 나지 않게 한 번만 낸다.
// 소리를 고르는 부분(soundsFor)은 DOM·오디오 없이 돌아서 Node 테스트로 확인한다.
import { SOUND_SETS } from "./sound-sets.js";

const VOLUME_FADE = 0.016;
const SILENCE = 0.0001;
// 소리를 지금보다 이만큼 뒤에 예약한다. 게임 화면을 그리느라 메인 스레드가 늦으면 오디오 시계가 이미 시작 시각을
// 지나 있을 수 있고, 그러면 예약한 상승 곡선의 중간값에서 바로 시작해 "틱" 소리가 난다(5ms로는 휴대폰에서 자주 늦었다).
export const SCHEDULE_AHEAD = 0.02;
// 좌우 연속 이동: 짧은 "딸깍"이 1초에 30~60번 이어지면 "틱틱틱" 잡음처럼 들린다.
// 마지막으로 낸 이동 소리에서 MOVE_SKIP 안이면 건너뛰고, 직전 이동에서 MOVE_SOFT 안이면 작게(MOVE_SOFT_MIX) 낸다.
export const MOVE_SKIP = 0.045;
export const MOVE_SOFT = 0.09;
export const MOVE_SOFT_MIX = 0.4;
// 상승 곡선의 점 개수: 0에서 시작해 기울기 0으로 끝나는 코사인 반 주기
const ATTACK_POINTS = 32;
// 리미터: 크기 LIMIT_KNEE까지는 그대로(선형이라 소리가 바뀌지 않는다), 그 위는 3차 곡선으로 기울기를 줄여
// 입력 1에서 출력 1에 기울기 0으로 닿는다. 1을 넘는 입력도 1(WaveShaper는 -1~1 밖을 끝값으로 둔다) → 모서리가 없다.
const LIMIT_KNEE = 0.7;
/** 리미터 곡선(입력 -1~1) */
export const limiterCurve = (points = 4097) => {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    const size = Math.abs(x);
    // 에르미트 3차: (KNEE, KNEE, 기울기 1) → (1, 1, 기울기 0). 기울기 (1 - t)(3t + 1) ≥ 0이라 늘 오른다
    const t = (size - LIMIT_KNEE) / (1 - LIMIT_KNEE);
    const out = size <= LIMIT_KNEE ? size : LIMIT_KNEE + (1 - LIMIT_KNEE) * (t + t * t - t * t * t);
    curve[i] = Math.sign(x) * out;
  }
  return curve;
};

export { SOUND_NAMES, SOUND_SETS } from "./sound-sets.js";
/** @typedef {import("./sound-kit.js").Part} Part */

/** 판이 끝난 까닭 → 소리: 해냈으면(완주·대전 승리) 목표 달성, 실패면 게임 오버, 나머지(시간 종료·도전 끝)는 끝 알림 */
const finishSound = result => {
  if (result === "clear" || result === "win") return "clearGoal";
  if (result === "fail" || result === "echoBlocked") return "gameOver";
  return "timeUp";
};

/**
 * 이벤트 한 프레임 분량 → 낼 소리 이름들(순서대로, 중복 없음)
 * @param {any[]} events
 * @returns {string[]}
 */
export const soundsFor = events => {
  /** @type {string[]} */
  const out = [];
  const add = name => {
    if (!out.includes(name)) out.push(name);
  };
  let dropped = false;
  for (const e of events) {
    if (e.type === "move") add("move");
    else if (e.type === "rotate") add(e.kick > 0 ? "kick" : "rotate");
    else if (e.type === "hold") add("hold");
    else if (e.type === "hardDrop") {
      dropped = true;
      add("hardDrop");
    } else if (e.type === "lock") {
      const spin = e.spinPiece || e.tspin !== "none";
      if (e.perfect) add("perfect");
      else if (spin && e.lines > 0) add("tspin");
      else if (e.lines >= 4) add("quad");
      else if (e.lines > 0) add(`clear${e.lines}`);
      else if (e.stacked) add(e.stacked >= 4 ? "quad" : `clear${e.stacked}`);
      else if (spin) add("tspinZero");
      else if (!dropped) add("lock");
      if (e.b2b) add("b2b");
      if (e.combo >= 1) add(`combo${Math.min(e.combo, 12)}`);
    } else if (e.type === "echoLock") {
      // 시간차의 과거 블록: 줄을 지우면 삭제 소리, 아니면 고정 소리
      if (e.lines >= 4) add("quad");
      else if (e.lines > 0) add(`clear${e.lines}`);
      else add("lock");
    } else if (e.type === "burstStart") add("b2b");
    else if (e.type === "burstEnd" && e.lines) add(e.lines >= 4 ? "perfect" : "quad");
    else if (e.type === "levelUp") add("levelUp");
    else if (e.type === "garbage") add("garbage");
    else if (e.type === "practice" && !e.reset) add(e.success ? "success" : "miss");
    else if (e.type === "gameOver") add("gameOver");
    else if (e.type === "finish") add(finishSound(e.result));
  }
  return out;
};

/**
 * @param {{ getVolume: () => number, getSet?: () => string, sets?: Record<string, Record<string, Part[]>> }} options
 * getVolume: 0~100, 0이면 소리 없음. getSet: 지금 쓸 묶음 id
 */
export const createSfx = ({ getVolume, getSet = () => "modern", sets = SOUND_SETS }) => {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {GainNode | null} */
  let master = null;
  /** @type {AudioBuffer | null} */
  let noise = null;
  /** @type {AudioNode | null} */
  let limiter = null;
  // 오디오 시계로 잰 마지막 이동(소리를 냈든 안 냈든)과 마지막으로 낸 이동 소리
  let lastMove = -Infinity;
  let lastMoveSound = -Infinity;
  let volumeRamp = { from: 0, to: 0, start: 0, end: 0 };

  const linearVolume = () => (getVolume() / 100) ** 2;
  const rampVolume = level => {
    if (!master || level === volumeRamp.to) return;
    const now = ctx.currentTime;
    const { from, to, start, end } = volumeRamp;
    const current = now >= end ? to : from + (to - from) * ((now - start) / (end - start));
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(current, now);
    master.gain.linearRampToValueAtTime(level, now + VOLUME_FADE);
    volumeRamp = { from: current, to: level, start: now, end: now + VOLUME_FADE };
  };

  const ensure = () => {
    if (!ctx) {
      const AC = globalThis.AudioContext ?? /** @type {any} */ (globalThis).webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch {
        return null;
      }
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
      const data = noise.getChannelData(0);
      // 소리 고르기와 상관없는 잡음이라 Math.random을 써도 결정론에 영향이 없다.
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // 여러 프레임의 소리가 겹쳐 1을 넘으면 출력이 잘려 "틱" 소리가 난다 → 끝에 부드러운 리미터를 둔다.
    // 브라우저 압축기(DynamicsCompressor)는 작은 소리에도 보정 게인을 걸어 모든 소리를 바꾸므로 쓰지 않는다.
    if (!limiter && ctx.createWaveShaper) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = limiterCurve();
      shaper.connect(ctx.destination);
      limiter = shaper;
    }
    if (!master) {
      master = ctx.createGain();
      const level = linearVolume();
      master.gain.value = level;
      volumeRamp = { from: level, to: level, start: ctx.currentTime, end: ctx.currentTime };
      master.connect(limiter ?? ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };

  // 오르기: 0에서 코사인 반 주기로 올라 기울기 0으로 정점에 닿는다(모서리가 없어 "틱"이 나지 않는다).
  // 지수 램프로 아주 작은 값에서 올리면 상승이 끝 0.3ms에 몰려 계단처럼 튀었다.
  // 내리기: 지수 램프는 0으로 갈 수 없으므로 끝만 짧은 선형 램프로 무음에 연결한다.
  // 오르기와 내리기는 게인 노드를 나눈다. 예약하는 동안 메인 스레드가 밀려 오디오 시계가 시작 시각을 지나면
  // 브라우저가 상승 곡선을 지금 시각으로 미루는데, 한 노드에 두면 뒤의 램프가 그 곡선과 겹쳐 NotSupportedError가 났다
  // (조각이 11ms인 필름 묶음이 가장 쉽게 걸렸고, 게임 루프 안에서 난 예외라 화면이 멈춘다).
  /**
   * @param {AudioContext} ac
   * @returns {{ input: GainNode, output: GainNode }} 소리를 input에 잇고 output을 다음 노드에 잇는다
   */
  const envelope = (ac, start, tail, attack, peak) => {
    const rise = Math.min(attack, tail / 2);
    const release = Math.min(0.004, tail / 4);
    const floor = Math.min(SILENCE, peak / 10);
    const curve = new Float32Array(ATTACK_POINTS);
    for (let i = 0; i < ATTACK_POINTS; i++) curve[i] = (peak * (1 - Math.cos((Math.PI * i) / (ATTACK_POINTS - 1)))) / 2;
    const input = ac.createGain();
    // 게인 노드의 처음 값은 1이다. 엔벨로프는 시작 시각부터 0에서 오르지만, 실시간 재생 중에 새로 붙은 노드는
    // 시작 시각이 든 오디오 블록(128샘플)의 남은 칸에 처음 값 1을 써서 원음이 최대 크기로 0.3ms쯤 새어 나갔다
    // ("틱". 잡음처럼 첫 샘플부터 큰 소리일수록 컸다). 만들자마자 0으로 둔다.
    // `gain.value = 0`은 지금 시각에 이벤트를 넣어, 오디오 시계가 시작 시각을 지난 뒤면 시작 곡선과 겹쳐 오류가 난다.
    // 0초에 두면 늘 시작 곡선보다 앞이다.
    input.gain.setValueAtTime(0, 0);
    input.gain.setValueCurveAtTime(curve, start, rise);
    // 상승 곡선이 정점을 정하므로 여기서는 1에서 줄인다.
    const output = ac.createGain();
    output.gain.setValueAtTime(1, start + rise);
    output.gain.exponentialRampToValueAtTime(floor / peak, start + tail - release);
    output.gain.linearRampToValueAtTime(0, start + tail);
    input.connect(output);
    return { input, output };
  };

  /** 조각 하나: 소리(또는 잡음) → [배음] → 엔벨로프 → [필터] → 전체 크기 */
  const voice = (ac, out, /** @type {Part} */ p, t0, mix) => {
    const start = t0 + p.at;
    const tail = p.decay === "slow" ? p.dur * 1.6 : p.dur;
    const env = envelope(ac, start, tail, p.attack ?? 0.005, Math.max(0.0002, p.gain * mix));
    /** @type {AudioNode} */
    let last = env.output;
    if (p.filter && ac.createBiquadFilter) {
      const f = ac.createBiquadFilter();
      f.type = p.filter;
      f.frequency.setValueAtTime(p.ff ?? 1000, start);
      if (p.fto) f.frequency.exponentialRampToValueAtTime(p.fto, start + p.dur);
      if (p.q) f.Q.value = p.q;
      last.connect(f);
      last = f;
    }
    last.connect(out);
    const source = (ratio, level) => {
      /** @type {AudioScheduledSourceNode} */
      let src;
      if (p.wave === "noise") {
        const b = ac.createBufferSource();
        b.buffer = noise;
        src = b;
      } else {
        const o = ac.createOscillator();
        o.type = p.wave;
        o.frequency.setValueAtTime(p.f * ratio, start);
        if (p.to) o.frequency.exponentialRampToValueAtTime(p.to * ratio, start + p.dur);
        src = o;
      }
      if (level === 1) src.connect(env.input);
      else {
        // 배음은 더 빨리 사라진다(마림바·종의 울림)
        const g = envelope(ac, start, tail * (p.decay === "fast" ? 0.35 : 0.6), 0.003, level);
        src.connect(g.input);
        g.output.connect(env.input);
      }
      src.start(start);
      src.stop(start + tail + 0.03);
    };
    source(1, 1);
    for (const [ratio, level] of p.partials ?? []) source(ratio, level);
  };

  /**
   * @param {string} name
   * @param {number} [mix] 같은 프레임의 다른 소리와 섞을 때의 비율
   * @param {{ set?: string, delay?: number }} [options] set: 이번만 다른 묶음
   */
  const play = (name, mix = 1, options = {}) => {
    const volume = getVolume();
    const set = sets[options.set ?? getSet()] ?? SOUND_SETS.modern;
    const parts = set[name];
    if (!parts || volume <= 0) return false;
    const ac = ensure();
    if (!ac || !master) return false;
    rampVolume(linearVolume());
    const t0 = ac.currentTime + SCHEDULE_AHEAD + (options.delay ?? 0);
    for (const p of parts) voice(ac, master, p, t0, mix);
    return true;
  };

  return {
    play,
    setVolume() {
      rampVolume(linearVolume());
    },
    stop() {
      if (!master) return;
      const output = master;
      rampVolume(0);
      master = null;
      // 오디오 시계가 페이드 끝에 도달한 뒤에만 이전 출력과 예약된 소리를 떼어 낸다.
      const cleanup = ctx.createBufferSource();
      cleanup.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      cleanup.connect(output);
      cleanup.onended = () => output.disconnect();
      cleanup.start(ctx.currentTime + VOLUME_FADE);
    },
    /** 묶음 하나를 짧게 들려준다(설정의 테마 미리보기): 이동·회전·하드 드롭·2줄 */
    preview(set) {
      for (const [at, name] of /** @type {const} */ ([
        [0, "move"],
        [0.13, "move"],
        [0.3, "rotate"],
        [0.55, "hardDrop"],
        [0.55, "clear2"],
      ]))
        play(name, name === "clear2" ? 1 : 0.6, { set, delay: at });
    },
    /** 엔진 이벤트 한 프레임 분량을 소리로 */
    events(events) {
      if (!events.length || getVolume() <= 0) return;
      const clearing = events.some(
        event =>
          (event.type === "lock" && (event.lines > 0 || event.stacked)) || (event.type === "burstEnd" && event.lines)
      );
      for (const name of soundsFor(events)) {
        // 줄 삭제 멜로디가 같은 프레임의 조작·착지 소리에 묻히지 않게 한다.
        const movement = name === "move" || name === "rotate" || name === "kick" || name === "hardDrop";
        let mix = clearing && movement ? 0.42 : 1;
        if (name === "move") {
          const now = ensure()?.currentTime ?? 0;
          const repeated = now - lastMove < MOVE_SOFT;
          lastMove = now;
          if (now - lastMoveSound < MOVE_SKIP) continue;
          if (repeated) mix *= MOVE_SOFT_MIX;
          lastMoveSound = now;
        }
        play(name, mix);
      }
    },
  };
};
