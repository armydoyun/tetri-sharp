// 분량을 고르는 모드(스프린트 20·40·100줄, 파내기 5·10·18·100줄): 시작 → 완료 → 기록 → 리플레이·공유 코드.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../../js/core/engine.js";
import { createBot } from "../../js/ai/bot.js";
import { MODERN } from "../../js/rules/presets.js";
import { ROTATIONS } from "../../js/rules/rotation/index.js";
import { AMOUNT_FAMILIES, DIG, DIG_100, DIG_18, DIG_5, findMode, garbageRows } from "../../js/modes/index.js";
import { rankOf } from "../../js/modes/ranks.js";
import { createRecorder, createReplayStore, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import { createRecords, recordKey } from "../../js/storage/records.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createModeAmounts, sanitizeModeAmounts } from "../../js/storage/mode-amounts.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";

const MODES = [...AMOUNT_FAMILIES.sprint, ...AMOUNT_FAMILIES.dig];

const play = (mode, seed) => {
  const game = createGame({ rules: MODERN, seed, mode });
  const bot = createBot({
    game,
    rotation: ROTATIONS.srs,
    level: { pps: 30, mistake: 0, hold: true, lookahead: true },
    seed,
  });
  const recorder = createRecorder({ seed, mode, rules: MODERN, handling: game.handling });
  while (!game.state.over && game.state.frame < 100000) {
    const input = bot.input();
    recorder.input(input.held, input.pressed);
    game.step(input);
  }
  return { game, replay: recorder.finish(game.state) };
};

test("일곱 분량 모두 끝까지 가고, 기록표·리플레이·공유 코드가 분량마다 따로다", async () => {
  const store = createStore(memoryBackend());
  const records = createRecords(store);
  const replays = createReplayStore(store, findMode);
  for (const mode of MODES) {
    const { game, replay } = play(mode, 11);
    assert.equal(game.state.over, "clear", mode.id);
    assert.equal(mode.race.progress(game.state).value, mode.goal, mode.id);
    assert.equal(findMode(mode.id), mode);

    const s = game.state;
    records.add(mode, MODERN, {
      frames: s.frame,
      lines: s.stats.lines,
      pieces: s.stats.pieces,
      score: s.score,
      level: s.level,
      date: "2026-12-29T00:00:00.000Z",
    });
    replays.saveRanked(recordKey(mode, MODERN), replay, records.list(mode, MODERN));

    const code = await encodeReplayCode(replay);
    const restored = sanitizeReplay(await decodeReplayCode(code), findMode);
    assert.ok(restored, `${mode.id}: 공유 코드 ${code.length}자`);
    assert.equal(verifyReplay(restored, findMode).ok, true, mode.id);
  }
  for (const mode of MODES) {
    assert.equal(records.list(mode, MODERN).length, 1, mode.id);
    assert.equal(replays.forEntry(recordKey(mode, MODERN), records.best(mode, MODERN))?.mode, mode.id);
  }
  // 백업에도 분량별 기록·리플레이와 고른 분량이 담긴다
  createModeAmounts(store).select("sprint", "sprint100");
  createModeAmounts(store).select("dig", "dig18");
  const fresh = createStore(memoryBackend());
  assert.ok(restoreBackup(fresh, parseBackup(createBackup(store), findMode)));
  for (const mode of MODES) {
    assert.equal(createRecords(fresh).list(mode, MODERN).length, 1, mode.id);
    assert.equal(createReplayStore(fresh, findMode).ranked(recordKey(mode, MODERN)).length, 1, mode.id);
  }
  assert.equal(createModeAmounts(fresh).selected("sprint").id, "sprint100");
  assert.equal(createModeAmounts(fresh).selected("dig").id, "dig18");
});

test("긴 파내기: 판에는 10줄까지만 깔리고, 파낸 만큼 올라오며 같은 시드는 같은 판이다", () => {
  for (const mode of [DIG_5, DIG, DIG_18, DIG_100]) {
    const game = createGame({ rules: MODERN, seed: 5, mode });
    assert.equal(garbageRows(game.state.board), Math.min(mode.goal, 10), mode.id);
    assert.equal(mode.hudLines(game.state).value, String(mode.goal));
  }
  const a = play(DIG_18, 5);
  const b = play(DIG_18, 5);
  assert.equal(a.game.state.frame, b.game.state.frame);
  assert.deepEqual(a.game.state.board.cells, b.game.state.board.cells);
  // 10줄 파내기의 처음 판은 18줄의 처음 판과 같다(같은 생성 규칙)
  assert.deepEqual(
    createGame({ rules: MODERN, seed: 5, mode: DIG }).state.board.cells,
    createGame({ rules: MODERN, seed: 5, mode: DIG_18 }).state.board.cells
  );
});

test("랭크: 스프린트는 줄 수에 비례하고, 파내기 5·18·100줄에는 없다", () => {
  const entry = frames => ({ frames, lines: 0, pieces: 0 });
  assert.equal(rankOf(findMode("sprint20"), entry(25 * 60)), "S");
  assert.equal(rankOf(findMode("sprint40"), entry(50 * 60)), "S");
  assert.equal(rankOf(findMode("sprint100"), entry(125 * 60)), "S");
  assert.equal(rankOf(findMode("dig5"), entry(60)), null);
  assert.equal(rankOf(findMode("dig18"), entry(60)), null);
  assert.equal(rankOf(findMode("dig100"), entry(60)), null);
});

test("고른 분량: 처음은 40줄·10줄이고 모르는 값은 버린다", () => {
  const amounts = createModeAmounts(createStore(memoryBackend()));
  assert.equal(amounts.selected("sprint").id, "sprint40");
  assert.equal(amounts.selected("dig").id, "dig");
  assert.deepEqual(
    AMOUNT_FAMILIES.dig.map(m => m.id),
    ["dig5", "dig", "dig18", "dig100"]
  );
  assert.deepEqual(sanitizeModeAmounts({ sprint: "dig18", dig: "dig100", other: "x" }), { dig: "dig100" });
});
