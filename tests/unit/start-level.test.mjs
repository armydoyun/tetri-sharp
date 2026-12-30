// 시작 레벨(마라톤·무한 1·5·10·15): 레벨 진행, 따로 남는 기록, 리플레이·공유·백업, 업적.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN, createGame } from "../../js/core/engine.js";
import { createBot } from "../../js/ai/bot.js";
import { MODERN } from "../../js/rules/presets.js";
import { ROTATIONS } from "../../js/rules/rotation/index.js";
import { AMOUNT_FAMILIES, START_LEVELS, findMode, guidelineGravity } from "../../js/modes/index.js";
import { rankOf } from "../../js/modes/ranks.js";
import { createRecorder, createReplayStore, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import { createRecords, recordKey } from "../../js/storage/records.js";
import { createTrend } from "../../js/storage/trend.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createModeAmounts } from "../../js/storage/mode-amounts.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { createAchievements } from "../../js/storage/achievements.js";

const FAMILIES = ["marathon", "endless"];
const levelAt = (mode, lines) => mode.levelFor({ stats: { lines } });

test("레벨 1은 지금 식별자 그대로이고, 나머지는 레벨마다 다른 모드다", () => {
  assert.deepEqual([...START_LEVELS], [1, 5, 10, 15]);
  for (const family of FAMILIES) {
    assert.deepEqual(
      AMOUNT_FAMILIES[family].map(m => m.id),
      [family, `${family}5`, `${family}10`, `${family}15`]
    );
    for (const mode of AMOUNT_FAMILIES[family]) assert.equal(findMode(mode.id), mode);
  }
});

test("10×(시작 레벨−1)줄까지 시작 레벨에 머물고, 그 뒤는 지금 방식이다", () => {
  for (const family of FAMILIES) {
    const plain = AMOUNT_FAMILIES[family][0];
    for (const mode of AMOUNT_FAMILIES[family]) {
      const start = mode.amount;
      for (const lines of [0, 10 * (start - 1), 10 * start - 1])
        assert.equal(levelAt(mode, Math.max(0, lines)), start, `${mode.id} ${lines}줄`);
      for (let lines = 10 * (start - 1); lines <= 300; lines += 7)
        assert.equal(levelAt(mode, lines), levelAt(plain, lines), `${mode.id} ${lines}줄`);
      const game = createGame({ rules: MODERN, seed: 1, mode });
      assert.equal(game.state.level, start, mode.id);
      assert.equal(mode.gravityFor(game.state), guidelineGravity(start));
    }
  }
});

const play = (mode, seed, pieces = 60) => {
  const game = createGame({ rules: MODERN, seed, mode });
  const bot = createBot({
    game,
    rotation: ROTATIONS.srs,
    level: { pps: 30, mistake: 0, hold: true, lookahead: true },
    seed,
  });
  const recorder = createRecorder({ seed, mode, rules: MODERN, handling: game.handling });
  // 봇이 몇 피스를 둔 뒤 하드 드롭만 눌러 판을 끝낸다(검증은 끝난 판을 본다)
  while (!game.state.over && game.state.frame < 20000) {
    const input =
      game.state.stats.pieces < pieces ? bot.input() : { held: 0, pressed: game.state.frame % 2 ? BTN.HARD : 0 };
    recorder.input(input.held, input.pressed);
    game.step(input);
  }
  return { game, replay: JSON.parse(JSON.stringify(recorder.finish(game.state))) };
};

test("리플레이·공유 코드·기록·추이·백업이 시작 레벨 그대로이고 레벨 1과 섞이지 않는다", async () => {
  const store = createStore(memoryBackend());
  const records = createRecords(store);
  const trend = createTrend(store);
  const replays = createReplayStore(store, findMode);
  const modes = FAMILIES.map(family => findMode(`${family}5`));
  for (const mode of modes) {
    const { game, replay } = play(mode, 7);
    const { state } = game;
    assert.equal(replay.mode, mode.id);
    assert.ok(state.stats.lines > 0, mode.id);
    const shared = sanitizeReplay(await decodeReplayCode(await encodeReplayCode(replay, "친구")), findMode);
    assert.equal(shared.mode, mode.id);
    assert.equal(verifyReplay(shared, findMode).ok, true, mode.id);
    const entry = {
      frames: state.frame,
      lines: state.stats.lines,
      pieces: state.stats.pieces,
      score: state.score,
      level: state.level,
      date: new Date().toISOString(),
    };
    records.add(mode, MODERN, entry);
    trend.add(mode, MODERN, entry);
    replays.saveRanked(recordKey(mode, MODERN), replay, records.list(mode, MODERN));
  }
  createModeAmounts(store).select("marathon", "marathon10");
  createModeAmounts(store).select("endless", "endless15");

  const fresh = createStore(memoryBackend());
  assert.ok(restoreBackup(fresh, parseBackup(createBackup(store), findMode)));
  for (const mode of modes) {
    assert.equal(createRecords(fresh).list(mode, MODERN).length, 1, mode.id);
    assert.equal(createTrend(fresh).list(mode, MODERN).length, 1, mode.id);
    assert.equal(createReplayStore(fresh, findMode).ranked(recordKey(mode, MODERN)).length, 1, mode.id);
    assert.equal(createRecords(fresh).list(findMode(mode.family), MODERN).length, 0, "레벨 1 표는 그대로");
  }
  assert.equal(createModeAmounts(fresh).selected("marathon").id, "marathon10");
  assert.equal(createModeAmounts(fresh).selected("endless").id, "endless15");
});

test("높은 시작 레벨은 랭크·모드 업적을 주지 않는다(점수는 레벨을 곱해 쉬워진다)", () => {
  const achievements = createAchievements(createStore(memoryBackend()));
  for (const family of FAMILIES)
    for (const mode of AMOUNT_FAMILIES[family].slice(1)) {
      assert.equal(rankOf(mode, { score: 1e7, lines: 1e4 }), null, mode.id);
      const state = { over: "clear", frame: 36000, score: 1e7, level: 20, stats: { lines: 150, pieces: 400 } };
      const fresh = achievements.evaluate({
        mode,
        state,
        real: true,
        won: false,
        puzzlesCleared: new Set(),
        puzzles: [],
      });
      assert.deepEqual(
        fresh.filter(a => a.group === "modes").map(a => a.id),
        [],
        mode.id
      );
    }
});
