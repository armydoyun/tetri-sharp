// CPU 생존전: 나와 CPU 3명 또는 7명이 같은 블록 순서로 동시에 두고, 마지막까지 남으면 이긴다.
// 공격 줄 수·상쇄·쓰레기가 올라오는 방식은 1:1 CPU 대전(versus.js)과 같고, 공격은 대상 한 명에게 간다.
// 판 전체의 흐름(누구를 노리는지·누가 탈락했는지·순위)은 createMelee 하나에 있다 → 플레이·이어서 하기·다시 보기가 같은 길을 지난다.
// 결정론: 시드와 내 입력만으로 다시 계산된다(CPU의 입력은 봇이 시드로 만든다). DOM·Math.random을 쓰지 않는다.
import { createGame } from "../core/engine.js";
import { createRng } from "../core/rng.js";
import { createBot } from "../ai/bot.js";
import { MODERN } from "../rules/presets.js";
import { ROTATIONS } from "../rules/rotation/index.js";
import { LEVELS, STYLES, WIN, applyBattleLock, setupBattleGarbage } from "./versus.js";
import { formatTime } from "./format.js";
import { t } from "../i18n/index.js";

/** 고를 수 있는 상대 수 */
export const COUNTS = Object.freeze([3, 7]);

/** 내 대상 방식. "대상 바꾸기"를 누를 때마다 이 순서로 돈다. CPU는 늘 살아 있는 상대 중에서 무작위다. */
export const STRATEGIES = Object.freeze([
  Object.freeze({ id: "random", name: t("무작위") }),
  Object.freeze({ id: "weak", name: t("위태로운 상대") }),
  Object.freeze({ id: "attackers", name: t("나를 공격한 상대") }),
  Object.freeze({ id: "badges", name: t("배지 많은 상대") }),
]);

/** 배지 하나마다 보내는 공격 +25%, 최대 4개(2배) */
export const MAX_BADGES = 4;
/** 배지 몇 개가 공격 한 배인가(하나마다 1/4) */
export const BADGES_PER_DOUBLE = 4;
/** 판을 보고 고르는 대상 방식은 이 프레임마다 다시 본다(표시가 매 프레임 흔들리지 않게) */
const REVIEW_FRAMES = 30;

const setupMelee = (state, rng) => {
  setupBattleGarbage(state, rng);
  /** 배지로 늘어난 공격 중 아직 한 줄이 안 된 몫(1/4줄) */
  state.garbage.quarter = 0;
  state.melee = {
    /** STRATEGIES 번호 */
    strategy: 0,
    switched: false,
    /** 노리는 상대 번호(1부터, 나는 0) */
    target: /** @type {number | null} */ (null),
    kos: 0,
    badges: 0,
    alive: 0,
    total: 0,
    /** 끝난 순위(진행 중이면 null) */
    rank: /** @type {number | null} */ (null),
  };
};

const meleeLock = (state, ev, events) => {
  const g = state.garbage;
  const before = g.outgoing;
  applyBattleLock(state, ev, events);
  const sent = g.outgoing - before;
  if (!sent || !state.melee.badges) return false;
  // 상쇄하고 남아 실제로 보내는 줄에만 더한다. 1/4줄 단위로 모아 소수점을 버리지 않는다
  g.quarter += sent * state.melee.badges;
  const bonus = Math.floor(g.quarter / BADGES_PER_DOUBLE);
  g.quarter -= bonus * BADGES_PER_DOUBLE;
  g.sent += bonus;
  g.outgoing += bonus;
  const attack = events.find(e => e.type === "attack");
  attack.lines += bonus;
  attack.badge = bonus;
  return false;
};

const meleeTarget = (state, events) => {
  state.melee.strategy = (state.melee.strategy + 1) % STRATEGIES.length;
  state.melee.switched = true;
  events.push({ type: "target", strategy: STRATEGIES[state.melee.strategy].id });
};

const cache = new Map();

/** 난이도·상대 수 → 모드 객체(같은 조합은 같은 객체). 나와 CPU가 같은 모드 객체를 쓰고 상태만 따로 가진다. */
export const meleeMode = (level, count) => {
  const key = `${level.id}|${count}`;
  if (cache.has(key)) return cache.get(key);
  const mode = Object.freeze({
    id: `melee-${count}-${level.id}`,
    name: t("생존전 · {level} · 상대 {count}명", { level: level.name, count }),
    description: t("마지막까지 남으면 승리"),
    rules: MODERN,
    melee: Object.freeze({ ...level, count }),
    hud: Object.freeze(["time", "attack", "lines", "pieces", "pps"]),
    setup: setupMelee,
    onLock: meleeLock,
    onTarget: meleeTarget,
    check: () => null,
    hudLines: state => ({ label: t("받을 쓰레기"), value: String(state.garbage.pending) }),
    hudTime: state => ({ label: t("시간"), frames: state.frame }),
    summary: state => ({
      title: state.over === WIN ? t("승리!") : t("{n}위", { n: state.melee.rank ?? state.melee.alive }),
      metric: formatTime(state.frame),
    }),
    record: Object.freeze({ metric: "frames", order: "asc" }),
    formatRecord: e => formatTime(e.frames),
    isRecordable: () => false,
  });
  cache.set(key, mode);
  return mode;
};

export const findMelee = id => {
  for (const level of LEVELS)
    for (const count of COUNTS) {
      const mode = meleeMode(level, count);
      if (mode.id === id) return mode;
    }
  return null;
};

/** 전적 열쇠: "상대 수-난이도" */
export const meleeStatKey = (count, levelId) => `${count}-${levelId}`;

/** 위태로움: 쌓인 높이 + 받을 쓰레기 */
const danger = game => {
  const { board, garbage } = game.state;
  const first = board.cells.findIndex(v => v !== 0);
  return (first < 0 ? 0 : board.height - Math.floor(first / board.width)) + garbage.pending;
};

/**
 * 생존전 한 판. me(내 엔진)의 step() 뒤에 step()을 부르면 CPU들이 한 프레임 두고, 공격 전달·탈락·대상이 정리된다.
 * @param {{
 *   me: ReturnType<typeof createGame>, mode: any, seed: number,
 *   source?: (index: number) => { held: number, pressed: number },
 * }} options  source: CPU의 입력을 기록에서 읽을 때(다시 보기). 없으면 봇이 둔다.
 */
export const createMelee = ({ me, mode, seed, source }) => {
  const { count } = mode.melee;
  const rng = createRng((seed ^ 0x3c6ef372) >>> 0);
  const rotation = ROTATIONS[me.rules.rotation];
  // 성향은 상대마다 돌아가며 섞는다(시작하는 성향은 시드마다 다르다)
  const offset = seed % STYLES.length;
  const players = [me, ...Array.from({ length: count }, () => createGame({ rules: me.rules, seed, mode }))].map(
    (game, index) => {
      const style = index ? STYLES[(offset + index) % STYLES.length].id : null;
      return {
        index,
        game,
        style,
        alive: true,
        rank: /** @type {number | null} */ (null),
        kos: 0,
        target: /** @type {number | null} */ (null),
        /** 마지막으로 내게 쓰레기를 보낸 사람(KO를 가져간다) */
        lastAttacker: /** @type {number | null} */ (null),
        /** 나와 공격을 주고받았거나 탈락한 마지막 프레임(작은 판 테두리 깜빡임). 판 진행에는 쓰지 않는다 */
        hitFrame: /** @type {number | null} */ (null),
        bot:
          index && !source
            ? createBot({ game, rotation, level: { ...mode.melee, style }, seed: (seed + index * 0x9e37) >>> 0 })
            : null,
      };
    }
  );
  const [own, ...cpus] = players;
  const state = me.state.melee;

  const aliveCount = () => players.reduce((n, p) => n + (p.alive ? 1 : 0), 0);
  const living = i => i !== null && players[i].alive;

  /** 점수가 가장 높은 상대. 지금 대상이 함께 1등이면 바꾸지 않는다 */
  const best = (p, list, score) => {
    const top = Math.max(...list.map(score));
    const tied = list.filter(o => score(o) === top);
    return tied.some(o => o.index === p.target) ? p.target : tied[0].index;
  };
  const anyOf = list => list[rng.int(list.length)].index;

  /** p의 대상을 다시 고른다 */
  const choose = p => {
    const others = players.filter(o => o.alive && o !== p);
    if (!others.length) p.target = null;
    else if (p !== own) p.target = anyOf(others);
    else {
      const strategy = STRATEGIES[state.strategy].id;
      if (strategy === "weak") p.target = best(p, others, o => danger(o.game));
      else if (strategy === "badges") p.target = best(p, others, o => o.kos);
      else if (strategy === "attackers" && living(p.lastAttacker)) p.target = p.lastAttacker;
      else if (strategy === "random" || !living(p.target)) p.target = anyOf(others);
    }
  };

  /** 이번 프레임에 보낸 줄을 대상의 받을 쓰레기로 옮긴다 */
  const deliver = () => {
    for (const p of players) {
      const g = p.game.state.garbage;
      if (!p.alive || !g.outgoing || p.target === null) continue;
      const to = players[p.target];
      to.game.state.garbage.pending += g.outgoing;
      to.lastAttacker = p.index;
      if (p === own) to.hitFrame = me.state.frame;
      else if (to === own) p.hitFrame = me.state.frame;
      g.outgoing = 0;
      // 무작위는 한 번 보낼 때마다 대상을 새로 고른다
      if (p !== own || STRATEGIES[state.strategy].id === "random") choose(p);
    }
  };

  /** 막힌 사람을 내보내고 KO·순위를 매긴다. 같은 프레임에 막히면 같은 순위(남은 사람 중 가장 낮은 자리) */
  const eliminate = events => {
    const dead = players.filter(p => p.alive && p.game.state.over);
    if (!dead.length) return;
    const before = aliveCount();
    for (const p of dead) {
      p.alive = false;
      p.rank = before;
      p.hitFrame = me.state.frame;
    }
    for (const p of dead) {
      if (p.lastAttacker === null) continue;
      const by = players[p.lastAttacker];
      by.kos += 1;
      by.game.state.melee.kos = by.kos;
      by.game.state.melee.badges = Math.min(MAX_BADGES, by.kos);
      events.push({ type: "ko", by: by.index, who: p.index });
    }
    state.alive = aliveCount();
    if (!own.alive) state.rank = own.rank;
    else if (state.alive === 1) {
      own.rank = 1;
      state.rank = 1;
      events.push(...me.finishAs(WIN));
    }
  };

  const retarget = () => {
    for (const p of players) if (p.alive && !living(p.target)) choose(p);
    const strategy = STRATEGIES[state.strategy].id;
    if (own.alive && (state.switched || (strategy !== "random" && me.state.frame % REVIEW_FRAMES === 0))) choose(own);
    state.switched = false;
    state.target = own.alive ? own.target : null;
  };

  state.total = players.length;
  state.alive = players.length;
  for (const p of players) choose(p);
  state.target = own.target;

  return {
    players,
    cpus: cpus.map(p => p.game),
    /**
     * me.step() 다음에 부른다. events에는 KO·승리(finish)가 더해진다.
     * @param {any[]} events  me.step()이 돌려준 이번 프레임의 일
     * @param {(index: number, input: { held: number, pressed: number }) => void} [onInput]  CPU의 입력(기록용)
     */
    step(events, onInput) {
      // 봇이 자리를 찾는 일(think)은 한 프레임에 한 명만: 여럿이 겹치면 한 프레임이 길어진다
      let budget = 1;
      for (let k = 0; k < cpus.length; k++) {
        const i = (k + me.state.frame) % cpus.length;
        const p = cpus[i];
        if (!p.alive) continue;
        let input;
        if (source) input = source(i);
        else {
          const wants = p.bot.pending;
          input = p.bot.input(budget > 0);
          if (wants && budget) budget -= 1;
        }
        onInput?.(i, input);
        p.game.step(input);
      }
      deliver();
      eliminate(events);
      retarget();
    },
  };
};
