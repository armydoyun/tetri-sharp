import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN, createGame } from "../../js/core/engine.js";
import { HEIGHT, WIDTH } from "../../js/core/board.js";
import { createRng } from "../../js/core/rng.js";
import { ROTATIONS } from "../../js/rules/rotation/index.js";
import { createBot } from "../../js/ai/bot.js";
import { LEVELS, STYLES, WIN, versusMode } from "../../js/modes/versus.js";
import {
  COUNTS,
  MAX_BADGES,
  STRATEGIES,
  createMelee,
  findMelee,
  meleeMode,
  meleeStatKey,
} from "../../js/modes/melee.js";
import { findMode } from "../../js/modes/index.js";
import { createRun } from "../../js/app/run.js";
import { createAchievements } from "../../js/storage/achievements.js";
import { MODERN } from "../../js/rules/presets.js";
import { createPlayer, createRecorder, sanitizeReplay } from "../../js/replay/replay.js";
import { analyzeReplay } from "../../js/replay/analyze.js";
import { runFingerprint } from "../../js/storage/suspended-run.js";
import { createMeleeStats, sanitizeMeleeStats } from "../../js/storage/melee-stats.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createBackup, parseBackup } from "../../js/storage/backup.js";

const levelById = id => LEVELS.find(level => level.id === id);
const idle = () => ({ held: 0, pressed: 0 });
const lock = o => ({ type: "lock", lines: 0, tspin: "none", perfect: false, b2b: false, combo: -1, ...o });

/** CPU가 아무것도 누르지 않는 판: 상태를 직접 만들어 규칙만 본다 */
const stage = ({ count = 3, seed = 5 } = {}) => {
  const mode = meleeMode(levelById("normal"), count);
  const me = createGame({ rules: MODERN, seed, mode });
  const match = createMelee({ me, mode, seed, source: idle });
  const step = (pressed = 0) => {
    const events = me.step({ held: 0, pressed });
    match.step(events);
    return events;
  };
  const strategy = () => STRATEGIES[me.state.melee.strategy].id;
  /** 대상 바꾸기를 눌러 그 방식으로 */
  const use = id => {
    for (let i = 0; i < STRATEGIES.length && strategy() !== id; i++) step(BTN.TARGET);
    assert.equal(strategy(), id);
  };
  return { mode, me, match, players: match.players, step, use, strategy };
};
/** 아래 rows줄을 채운다 */
const pile = (game, rows) => {
  const { cells } = game.state.board;
  for (let y = HEIGHT - rows; y < HEIGHT; y++) for (let x = 1; x < WIDTH; x++) cells[y * WIDTH + x] = 1;
};

test("생존전 모드: 상대 수·난이도마다 id가 다르고 1:1 대전과 겹치지 않는다", () => {
  const ids = new Set();
  for (const level of LEVELS)
    for (const count of COUNTS) {
      const mode = meleeMode(level, count);
      assert.equal(findMode(mode.id), mode);
      assert.equal(findMelee(mode.id), mode);
      assert.equal(mode.versus, undefined);
      ids.add(mode.id);
      for (const style of STYLES) assert.notEqual(versusMode(level, style.id).id, mode.id);
    }
  assert.equal(ids.size, LEVELS.length * COUNTS.length);
});

test("모두 같은 블록 순서이고 성향은 상대마다 섞인다", () => {
  const { players } = stage({ count: 7 });
  assert.equal(players.length, 8);
  for (const p of players) assert.deepEqual(p.game.state.queue, players[0].game.state.queue);
  assert.equal(new Set(players.slice(1, 4).map(p => p.style)).size, STYLES.length);
});

test("대상 바꾸기: 입력 하나로 네 방식을 차례로 돌고, 다른 모드에서는 무시한다", () => {
  const { step, strategy, me } = stage();
  const seen = [strategy()];
  for (let i = 0; i < 4; i++) {
    const events = step(BTN.TARGET);
    assert.ok(events.some(e => e.type === "target"));
    seen.push(strategy());
    step();
  }
  assert.deepEqual(seen, ["random", "weak", "attackers", "badges", "random"]);
  assert.ok(me.state.melee.target >= 1);

  const solo = createGame({ rules: MODERN, seed: 1, mode: findMode("marathon") });
  const events = solo.step({ held: BTN.TARGET, pressed: BTN.TARGET });
  assert.equal(solo.state.tally.inputs, 0);
  assert.ok(!events.some(e => e.type === "target"));
});

test("내 대상: 위태로운 상대·나를 공격한 상대·배지 많은 상대", () => {
  const { players, step, use, me } = stage({ count: 3 });
  const target = () => me.state.melee.target;

  pile(players[2].game, 9);
  use("weak");
  assert.equal(target(), 2);
  // 받을 쓰레기도 위태로움에 든다
  players[3].game.state.garbage.pending = 12;
  for (let i = 0; i < 31; i++) step();
  assert.equal(target(), 3);

  players[1].kos = 2;
  use("badges");
  assert.equal(target(), 1);

  // CPU 3이 나를 공격하면 곧 그쪽을 노린다
  use("attackers");
  players[3].target = 0;
  players[3].game.state.garbage.outgoing = 2;
  step();
  assert.equal(me.state.garbage.pending, 2);
  for (let i = 0; i < 31; i++) step();
  assert.equal(target(), 3);
});

test("공격은 대상 한 명에게만 가고, CPU의 대상은 살아 있는 상대다", () => {
  const { players, step, me } = stage({ count: 7 });
  const target = me.state.melee.target;
  me.state.garbage.outgoing = 4;
  step();
  assert.deepEqual(
    players.slice(1).map(p => p.game.state.garbage.pending),
    players.slice(1).map(p => (p.index === target ? 4 : 0))
  );
  for (const p of players) {
    assert.ok(p.target !== null && p.target !== p.index);
    assert.ok(players[p.target].alive);
  }
});

test("배지: 하나마다 보내는 공격 +25%, 1/4줄은 모았다가 더하고 4개가 끝", () => {
  const { mode, me } = stage();
  const g = me.state.garbage;
  const send = () => {
    const events = [];
    mode.onLock(me.state, lock({ lines: 2 }), events); // 2줄 = 공격 1줄
    return events.find(e => e.type === "attack").lines;
  };
  assert.equal(send(), 1);
  me.state.melee.badges = 1;
  assert.deepEqual([send(), send(), send(), send()], [1, 1, 1, 2]);
  me.state.melee.badges = MAX_BADGES;
  assert.equal(send(), 2);
  // 상쇄한 줄에는 붙지 않는다
  g.pending = 1;
  assert.equal(send(), 0);
});

test("KO: 마지막으로 공격한 사람이 배지를 얻고 4개에서 멈춘다. 공격한 적이 없으면 아무도 얻지 않는다", () => {
  const { players, step, me } = stage({ count: 7 });
  const kill = (victim, attacker) => {
    players[victim].lastAttacker = attacker;
    players[victim].game.state.over = "blockOut";
    return step();
  };
  const events = kill(7, 0);
  assert.deepEqual(
    events.filter(e => e.type === "ko"),
    [{ type: "ko", by: 0, who: 7 }]
  );
  assert.equal(me.state.melee.kos, 1);
  assert.equal(me.state.melee.badges, 1);
  assert.equal(me.state.melee.alive, 7);
  assert.equal(players[7].rank, 8);

  const none = kill(6, null);
  assert.ok(!none.some(e => e.type === "ko"));
  for (const victim of [5, 4, 3, 2]) kill(victim, 0);
  assert.equal(me.state.melee.kos, 5);
  assert.equal(me.state.melee.badges, MAX_BADGES);
});

test("순위: 내가 막히면 그때 남은 인원이 순위이고, 같은 프레임에 함께 막히면 내가 아래다", () => {
  const solo = stage({ count: 7 });
  solo.players[7].game.state.over = "blockOut";
  solo.step();
  solo.me.state.over = "blockOut";
  solo.match.step([]);
  assert.equal(solo.me.state.melee.rank, 7);

  const tied = stage({ count: 3 });
  const events = tied.me.step(idle());
  tied.me.state.over = "lockOut";
  tied.players[2].game.state.over = "blockOut";
  tied.match.step(events);
  assert.equal(tied.me.state.melee.rank, 4);
  assert.equal(tied.mode.summary(tied.me.state).title, "4위");
});

test("테두리 깜빡임 시각: 나와 주고받은 상대와 탈락한 상대에만 남고, CPU끼리의 공격은 남기지 않는다", () => {
  const { players, step, me } = stage({ count: 7 });
  const hits = () => players.slice(1).filter(p => p.hitFrame !== null);
  players[2].target = 3;
  players[2].game.state.garbage.outgoing = 2;
  step();
  assert.deepEqual(hits(), []);

  me.state.garbage.outgoing = 4;
  const [to] = [players[players[0].target]];
  step();
  assert.deepEqual(hits(), [to]);
  assert.equal(to.hitFrame, me.state.frame);

  const from = players.slice(1).find(p => p !== to);
  from.target = 0;
  from.game.state.garbage.outgoing = 1;
  step();
  assert.equal(from.hitFrame, me.state.frame);

  const dead = players.slice(1).find(p => p !== to && p !== from);
  dead.game.state.over = "blockOut";
  step();
  assert.equal(dead.hitFrame, me.state.frame);
});

test("마지막까지 남으면 승리(1위)", () => {
  const { players, me, mode, step } = stage({ count: 3 });
  step();
  for (const p of players.slice(1)) p.game.state.over = "blockOut";
  const events = step();
  assert.equal(me.state.over, WIN);
  assert.equal(me.state.melee.rank, 1);
  assert.equal(me.state.melee.alive, 1);
  assert.ok(events.some(e => e.type === "finish" && e.result === WIN));
  assert.equal(mode.summary(me.state).title, "승리!");
});

test("한 프레임에 자리를 새로 계산하는 봇은 하나뿐이다", () => {
  const mode = meleeMode(levelById("master"), 7);
  const me = createGame({ rules: MODERN, seed: 3, mode });
  const match = createMelee({ me, mode, seed: 3 });
  const pending = () => match.players.filter(p => p.bot?.pending).length;
  // 첫 걸음에 피스가 나오고, 그 뒤로 걸음마다 하나씩 생각한다
  match.step(me.step(idle()));
  assert.equal(pending(), 7);
  for (let left = 6; left >= 0; left--) {
    match.step(me.step(idle()));
    assert.equal(pending(), left);
  }
});

/**
 * 내 자리도 봇이 두어 한 판을 끝까지 돌린다(내 입력과 CPU 입력을 따로 적는다).
 * 나는 최강, 상대는 쉬움+ → 공격·KO·승리까지 지난다.
 */
const playMatch = (seed = 11) => {
  const mode = meleeMode(levelById("easy-plus"), 3);
  const me = createGame({ rules: MODERN, seed, mode });
  const match = createMelee({ me, mode, seed });
  const recorder = createRecorder({ seed, mode, rules: MODERN, handling: me.handling });
  const cpuRecorders = match.cpus.map(cpu => createRecorder({ seed, mode, rules: MODERN, handling: cpu.handling }));
  const bot = createBot({ game: me, rotation: ROTATIONS[MODERN.rotation], level: levelById("master"), seed: 99 });
  const rng = createRng(4);
  const kos = [];
  while (!me.state.over && me.state.frame < 60 * 600) {
    const input = bot.input();
    // 가끔 대상 방식을 바꾼다(입력 기록에 함께 남는다)
    if (rng.int(600) === 0) input.pressed |= BTN.TARGET;
    recorder.input(input.held, input.pressed);
    const events = me.step(input);
    match.step(events, (i, cpu) => cpuRecorders[i].input(cpu.held, cpu.pressed));
    kos.push(...events.filter(e => e.type === "ko"));
  }
  const replay = recorder.finish(me.state);
  replay.cpus = cpuRecorders.map((r, i) => r.finish(match.cpus[i].state));
  return { mode, me, match, replay, kos };
};

const boards = players =>
  runFingerprint(
    players[0].game,
    players.slice(1).map(p => p.game)
  );

test("결정론: 시드와 내 입력만으로 다시 계산해도, 적어 둔 CPU 입력으로 감아도 같은 판이다", () => {
  const { me, match, replay, kos } = playMatch();
  assert.equal(me.state.over, WIN);
  assert.ok(kos.length >= 1, "KO가 한 번은 있다");
  assert.ok(me.state.garbage.sent > 0);

  const run = source => {
    const player = createPlayer(source, findMode);
    while (!player.done) player.step();
    return player;
  };
  const { cpus: _cpus, ...inputsOnly } = replay;
  for (const source of [replay, inputsOnly]) {
    const player = run(source);
    assert.equal(boards(player.melee.players), boards(match.players));
    assert.deepEqual(player.game.state.melee, me.state.melee);
    assert.deepEqual(
      player.melee.players.map(p => [p.rank, p.kos]),
      match.players.map(p => [p.rank, p.kos])
    );
  }
  const analysis = analyzeReplay(replay, findMode);
  assert.ok(analysis.length > 0);
  assert.equal(analysis.markers.filter(m => m.label.startsWith("KO")).length, kos.filter(e => e.by === 0).length);
});

test("생존전 리플레이는 파일·링크로 받지 않는다(1:1 대전과 같다)", () => {
  const mode = meleeMode(levelById("easy"), 3);
  const me = createGame({ rules: MODERN, seed: 1, mode });
  const replay = createRecorder({ seed: 1, mode, rules: MODERN, handling: me.handling }).finish(me.state);
  assert.equal(sanitizeReplay(replay, findMode), null);
});

test("전적: 상대 수·난이도마다 판 수·최고 순위·최다 KO", () => {
  const stats = createMeleeStats(createStore(memoryBackend()));
  const key = meleeStatKey(7, "hard-plus");
  stats.add(key, { rank: 5, kos: 2 });
  stats.add(key, { rank: 2, kos: 0 });
  stats.add(meleeStatKey(3, "easy"), { rank: 1, kos: 3 });
  assert.deepEqual(stats.read(), {
    "7-hard-plus": { played: 2, bestRank: 2, bestKo: 2 },
    "3-easy": { played: 1, bestRank: 1, bestKo: 3 },
  });
  assert.deepEqual(
    sanitizeMeleeStats({
      "3-easy": { played: 1, bestRank: 99, bestKo: -2 },
      "5-easy": { played: 1, bestRank: 1, bestKo: 0 },
      "3-hard": { played: "1", bestRank: 1, bestKo: 0 },
      x: null,
    }),
    { "3-easy": { played: 1, bestRank: 4, bestKo: 0 } }
  );
});

test("백업: 생존전 전적과 고른 방식·상대 수를 담는다", () => {
  const data = {
    "versus:melee": { "3-easy": { played: 2, bestRank: 1, bestKo: 3 } },
    "versus:format": "melee",
    "versus:count": 7,
  };
  const store = createStore(memoryBackend());
  for (const [key, value] of Object.entries(data)) store.set(key, value);
  const parsed = parseBackup(JSON.parse(JSON.stringify(createBackup(store))), findMode);
  assert.deepEqual(parsed.data["versus:melee"], data["versus:melee"]);
  assert.equal(parsed.data["versus:format"], "melee");
  assert.equal(parsed.data["versus:count"], 7);
});

test("업적 누적: 생존전 승리는 판으로 세지만 CPU 대전 승리(wins)에는 더하지 않는다", t => {
  // createRun은 만들 때 화면 요소를 찾아 듣기만 붙인다
  globalThis.document = /** @type {any} */ ({ getElementById: () => ({ addEventListener() {} }) });
  t.after(() => delete globalThis.document);
  const session = /** @type {any} */ ({ rules: MODERN });
  const { achievementContext } = createRun(
    /** @type {any} */ ({
      session,
      panels: { confirm: { querySelectorAll: () => [] } },
      sceneView: () => ({ current: null }),
      puzzleProgress: () => ({ cleared: () => new Set() }),
    })
  );
  const achievements = createAchievements(createStore(memoryBackend()));
  const win = (mode, me) => {
    session.mode = mode;
    me.finishAs(WIN);
    // 일찍 끝난 판은 누적에서 빠지므로 넉넉히 둔 것으로 친다
    me.state.frame = 60 * 60;
    me.state.stats.pieces = 50;
    achievements.evaluate(achievementContext(me.state));
  };

  const melee = meleeMode(levelById("easy"), 3);
  win(melee, createGame({ rules: MODERN, seed: 1, mode: melee }));
  assert.equal(achievements.totals().games, 1);
  assert.equal(achievements.totals().wins, 0);

  const duel = versusMode(levelById("easy"), STYLES[0].id);
  win(duel, createGame({ rules: MODERN, seed: 1, mode: duel }));
  assert.equal(achievements.totals().games, 2);
  assert.equal(achievements.totals().wins, 1);
});
