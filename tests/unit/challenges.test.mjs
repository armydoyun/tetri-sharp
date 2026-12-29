// 콤보 레이스 · TSD 도전: 시작 모양, 끝나는 경계, 기록 값, 리플레이·공유 코드·백업, 규칙에 따른 처리.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../../js/core/engine.js";
import { get, set } from "../../js/core/board.js";
import { GARBAGE } from "../../js/core/pieces.js";
import { MODERN, RETRO, ARCADE } from "../../js/rules/presets.js";
import { makeCustomRules } from "../../js/rules/sanitize.js";
import { COMBO, TSD, MODES, findMode } from "../../js/modes/index.js";
import { WELL } from "../../js/modes/challenges.js";
import { rankOf, RANK_STEPS } from "../../js/modes/ranks.js";
import { isShortGame } from "../../js/app/result-model.js";
import { createRecorder, createReplayStore, sanitizeReplay, verifyReplay } from "../../js/replay/replay.js";
import { decodeReplayCode, encodeReplayCode } from "../../js/replay/share.js";
import { createRecords, recordKey } from "../../js/storage/records.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { COMBO_MOVES, SEED, TSD_BREAK_MOVES, TSD_MOVES, play, startGame } from "../helpers/challenge-play.mjs";

const rows = board => board.height;
const wellRow = (board, y) => Array.from({ length: 4 }, (_, i) => (get(board, WELL[0] + i, y) ? "#" : ".")).join("");

/** 지금 피스를 그 자리에서 하드 드롭 */
const drop = game => {
  game.step({ held: BTN.HARD, pressed: BTN.HARD });
  game.step();
};

/** 다음에 나올 피스를 정하고 판의 아랫줄들을 깐다(위→아래 문자열, #=채움) */
const arrange = (game, type, lines, { x0 = 0 } = {}) => {
  const { board } = game.state;
  lines.forEach((line, i) => {
    const y = board.height - lines.length + i;
    [...line].forEach((ch, x) => set(board, x0 + x, y, ch === "#" ? GARBAGE : 0));
  });
  game.state.active.type = type;
};

test("두 모드는 다른 모드 목록에 있고 랭크는 없다", () => {
  for (const mode of [COMBO, TSD]) {
    assert.ok(MODES.includes(mode));
    assert.equal(findMode(mode.id), mode);
    assert.equal(RANK_STEPS[mode.id], undefined);
    assert.equal(rankOf(mode, { combo: 99, tsd: 99, frames: 1 }), null);
  }
});

test("콤보 레이스 시작: 4칸 우물 바깥은 벽, 맨 아랫줄에 세 칸(빈칸 자리는 시드마다)", () => {
  const holes = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const { state } = startGame(COMBO, seed);
    for (let y = 0; y < rows(state.board); y++)
      for (let x = 0; x < 10; x++)
        if (x < WELL[0] || x > WELL[1]) assert.equal(get(state.board, x, y), GARBAGE, `${x},${y}`);
    const bottom = wellRow(state.board, rows(state.board) - 1);
    assert.equal(bottom.split("#").length - 1, 3);
    assert.equal(wellRow(state.board, rows(state.board) - 2), "....");
    holes.add(bottom.indexOf("."));
  }
  assert.equal(holes.size, 4);
  assert.deepEqual(wellRow(startGame(COMBO, 7).state.board, 39), wellRow(startGame(COMBO, 7).state.board, 39));
});

test("콤보 레이스: 지운 줄만큼 벽이 다시 채워지고 콤보가 이어진다", () => {
  const game = play(startGame(COMBO, SEED), COMBO_MOVES);
  const { state } = game;
  assert.equal(state.over, null);
  assert.equal(state.challenge.count, 4);
  assert.ok(state.stats.lines >= 4);
  assert.equal(COMBO.hudLines(state).value, "3");
  for (let y = 0; y < rows(state.board); y++) assert.equal(get(state.board, 0, y), GARBAGE, `벽 ${y}`);
});

test("콤보 레이스: 첫 줄 전에는 두 번까지 그냥 놓고, 세 번째에 못 지우면 끝", () => {
  const game = startGame(COMBO, 3);
  game.step();
  for (const n of [1, 2]) {
    arrange(game, "O", [], {});
    drop(game);
    assert.equal(game.state.over, null, `${n}번째`);
  }
  arrange(game, "O", [], {});
  drop(game);
  assert.equal(game.state.over, "comboBreak");
  assert.equal(COMBO.summary(game.state).detail, "세 번째 피스까지 첫 줄을 지우지 못했어요.");
  assert.equal(COMBO.isRecordable(game.state), false);
});

test("콤보 레이스: 세 번째 피스로 첫 줄을 지우면 이어지고, 그 뒤에는 한 번만 못 지워도 끝", () => {
  const game = startGame(COMBO, 3);
  game.step();
  for (let i = 0; i < 2; i++) drop(game);
  const clearOne = () => {
    // 우물의 맨 위 쌓인 줄과 상관없게: 판의 우물을 비우고 I 자리(가로 4칸)를 연다
    for (let y = 20; y < 40; y++) for (let x = WELL[0]; x <= WELL[1]; x++) set(game.state.board, x, y, 0);
    arrange(game, "I", [], {});
    drop(game);
  };
  clearOne();
  assert.equal(game.state.over, null);
  assert.equal(game.state.challenge.count, 1);
  assert.equal(COMBO.isRecordable(game.state), false, "한 번 지운 것은 0콤보");
  clearOne();
  assert.equal(COMBO.isRecordable(game.state), true);
  arrange(game, "O", [], {});
  drop(game);
  assert.equal(game.state.over, "comboBreak");
  assert.equal(COMBO.summary(game.state).metric, "1콤보");
  assert.equal(COMBO.summary(game.state).detail, "줄을 지우지 못해 콤보가 끊겼어요.");
});

test("콤보 레이스: 콤보를 매기지 않는 점수표(레트로)에서도 센다", () => {
  const game = startGame(COMBO, 5, RETRO);
  game.step();
  for (let i = 0; i < 40 && !game.state.active; i++) game.step();
  for (let n = 0; n < 2; n++) {
    for (let y = 20; y < 40; y++) for (let x = WELL[0]; x <= WELL[1]; x++) set(game.state.board, x, y, 0);
    game.state.active.type = "I";
    // 하드 드롭이 없는 규칙: 바닥까지 내려 고정시킨다
    const before = game.state.stats.pieces;
    while (game.state.stats.pieces === before && !game.state.over) game.step({ held: BTN.SOFT });
    for (let i = 0; i < 60 && !game.state.active; i++) game.step();
  }
  assert.equal(game.state.challenge.count, 2);
});

test("TSD 도전: 빈 판에서 시작하고, T-spin 더블은 세고 TSD가 아닌 삭제에서 끝난다", () => {
  const game = startGame(TSD, SEED);
  assert.ok(game.state.board.cells.every(v => v === 0));
  play(game, TSD_MOVES);
  assert.equal(game.state.over, null);
  assert.equal(game.state.challenge.count, 1);
  play(game, TSD_BREAK_MOVES);
  assert.equal(game.state.over, "tsdBreak");
  assert.equal(game.state.challenge.count, 1);
  assert.equal(TSD.summary(game.state).metric, "TSD 1번");
});

/** T를 오른쪽(1)으로 눕혀 내려놓은 뒤 시계 방향으로 돌려 아래를 향하게(2) 끼워 넣는다 */
const spinIn = (lines, x, turns = [BTN.CW]) => {
  const game = startGame(TSD, 3);
  game.step();
  arrange(game, "T", lines);
  Object.assign(game.state.active, { rot: 1, x, y: 40 - 3 });
  for (const b of turns) {
    game.step({ held: b, pressed: b });
    game.step();
  }
  drop(game);
  return game;
};

test("TSD 도전: 다른 줄 삭제(T-spin 싱글 · 그냥 지우기 · 4줄)는 끝, 줄 없는 T-spin은 이어진다", () => {
  const tsd = spinIn(["...#......", "###...####", "####.#####"], 3);
  assert.equal(tsd.state.over, null);
  assert.equal(tsd.state.challenge.count, 1);

  const single = spinIn(["...#......", "##....####", "####.#####"], 3);
  assert.equal(single.state.stats.lines, 1);
  assert.equal(single.state.tally.clears["full-1"], 1);
  assert.equal(single.state.over, "tsdBreak");

  const zero = spinIn(["...#......", "##....####", "####.####."], 3);
  assert.equal(zero.state.stats.lines, 0);
  assert.equal(zero.state.tally.clears["full-0"], 1);
  assert.equal(zero.state.over, null);

  const plain = startGame(TSD, 3);
  plain.step();
  arrange(plain, "I", ["###....###"]);
  drop(plain);
  assert.equal(plain.state.stats.lines, 1);
  assert.equal(plain.state.over, "tsdBreak");

  const quad = startGame(TSD, 3);
  quad.step();
  arrange(quad, "I", Array(4).fill("#####.####"));
  Object.assign(quad.state.active, { rot: 1, x: 3 });
  drop(quad);
  assert.equal(quad.state.stats.lines, 4);
  assert.equal(quad.state.over, "tsdBreak");
});

test("TSD 도전: Mini T-spin 더블은 TSD가 아니다", () => {
  const state = { challenge: { count: 0, broken: false } };
  TSD.onLock(state, { piece: "T", tspin: "mini", lines: 2 }, []);
  assert.deepEqual(state.challenge, { count: 0, broken: true });
});

test("TSD 도전: T-spin이 없는 규칙은 모던으로, 있는 규칙은 그대로", () => {
  assert.equal(TSD.rulesFor(MODERN), MODERN);
  assert.equal(TSD.rulesFor(RETRO), MODERN);
  assert.equal(TSD.rulesFor(ARCADE), MODERN);
  const custom = makeCustomRules({ ...MODERN, hold: { enabled: false } });
  assert.equal(TSD.rulesFor(custom), custom);
  const noT = makeCustomRules({ ...MODERN, tspin: "none" });
  assert.equal(TSD.rulesFor(noT), MODERN);
  assert.equal(COMBO.rulesFor, undefined);
});

test("짧게 끝난 판: 이룬 것이 있으면 기록하고, 없으면 짧은 판", () => {
  const state = { frame: 300, stats: { pieces: 5, lines: 3 }, over: "comboBreak", challenge: { count: 3 } };
  assert.equal(isShortGame(COMBO, state), false);
  assert.equal(isShortGame(COMBO, { ...state, challenge: { count: 1 } }), true);
  assert.equal(isShortGame(TSD, { ...state, challenge: { count: 0 } }), true);
  assert.equal(isShortGame(TSD, { ...state, frame: 1200, challenge: { count: 0 } }), false);
});

test("시작 → 종료 → 기록 → 리플레이·공유 코드·백업", async () => {
  const store = createStore(memoryBackend());
  const records = createRecords(store);
  const replays = createReplayStore(store, findMode);
  const runs = [
    [COMBO, COMBO_MOVES, [], "combo", 3],
    [TSD, TSD_MOVES, TSD_BREAK_MOVES, "tsd", 1],
  ];
  for (const [mode, first, then, metric, value] of runs) {
    const game = startGame(mode, SEED);
    const recorder = createRecorder({ seed: SEED, mode, rules: MODERN, handling: game.handling });
    const input = i => recorder.input(i.held, i.pressed);
    play(game, [...first, ...then], input);
    // 그대로 떨어뜨려 끝까지
    while (!game.state.over) play(game, [[BTN.HARD, 1]], input);
    const s = game.state;
    const entry = {
      frames: s.frame,
      lines: s.stats.lines,
      pieces: s.stats.pieces,
      score: s.score,
      level: s.level,
      ...mode.entryFields(s),
      date: "2026-12-29T00:00:00.000Z",
    };
    assert.equal(entry[metric], value, mode.id);
    records.add(mode, MODERN, entry);
    const replay = recorder.finish(s);
    replays.saveRanked(recordKey(mode, MODERN), replay, records.list(mode, MODERN));
    replays.saveLast(replay);
    assert.equal(replays.forEntry(recordKey(mode, MODERN), records.best(mode, MODERN))?.result.over, s.over);

    const restored = sanitizeReplay(await decodeReplayCode(await encodeReplayCode(replay)), findMode);
    assert.equal(verifyReplay(restored, findMode).ok, true, mode.id);
    assert.equal(restored.result.over, s.over);

    // 더 많이 이은 기록이 앞, 같으면 빠른 쪽
    records.add(mode, MODERN, { ...entry, [metric]: value + 1, frames: entry.frames + 100 });
    records.add(mode, MODERN, { ...entry, frames: entry.frames - 1 });
    assert.deepEqual(
      records.list(mode, MODERN).map(e => [e[metric], e.frames]),
      [
        [value + 1, entry.frames + 100],
        [value, entry.frames - 1],
        [value, entry.frames],
      ]
    );
  }
  const other = createStore(memoryBackend());
  assert.equal(restoreBackup(other, parseBackup(createBackup(store), findMode)), true);
  assert.deepEqual(other.get("records", null), store.get("records", null));
  assert.equal(createReplayStore(other, findMode).last().mode, "tsd");
});
