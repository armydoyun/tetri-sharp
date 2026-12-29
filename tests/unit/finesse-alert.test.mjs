// 판 중 피네스 알림(G15)이 성립하는 판과 새 설정(G15·G16)의 저장·백업
import { test } from "node:test";
import assert from "node:assert/strict";
import { finesseAlertFor } from "../../js/modes/finesse-alert.js";
import { MODES } from "../../js/modes/index.js";
import { DRILLS, practiceMode } from "../../js/modes/practice.js";
import { dailyMode } from "../../js/modes/daily.js";
import { PUZZLES, puzzleMode } from "../../js/modes/puzzles.js";
import { versusMode, LEVELS } from "../../js/modes/versus.js";
import { createGame } from "../../js/core/engine.js";
import { MODERN } from "../../js/rules/presets.js";
import { sanitizeSettings } from "../../js/storage/settings.js";
import { createStore, memoryBackend } from "../../js/storage/store.js";
import { createBackup, parseBackup, restoreBackup } from "../../js/storage/backup.js";

test("알림이 성립하는 판: 기록 모드는 고른 대로, 대전·퍼즐·레슨은 조용히", () => {
  for (const setting of ["show", "sound", "restart"]) {
    for (const mode of MODES.filter(m => !m.persistentBoard))
      assert.equal(finesseAlertFor(mode, setting), setting, `${mode.id} ${setting}`);
    assert.equal(finesseAlertFor(dailyMode("2026-12-29"), setting), setting);
    assert.equal(finesseAlertFor(versusMode(LEVELS[0]), setting), "off");
    assert.equal(finesseAlertFor(puzzleMode(PUZZLES[0]), setting), "off");
    for (const drill of DRILLS) {
      const free = drill.id === "free" || drill.id === "finesse";
      const expected = !free ? "off" : setting === "restart" ? "sound" : setting;
      assert.equal(finesseAlertFor(practiceMode(drill), setting), expected, `${drill.id} ${setting}`);
    }
  }
  const relaxed = MODES.find(m => m.persistentBoard);
  assert.equal(finesseAlertFor(relaxed, "restart"), "sound");
  assert.equal(finesseAlertFor(MODES[0], "off"), "off");
  assert.equal(finesseAlertFor(practiceMode(DRILLS.find(d => d.id === "finesse")), "off"), "show");
});

test("지금 낙하 속도: 20G 이상은 Infinity", () => {
  assert.equal(createGame({ rules: MODERN }).gravity, MODERN.gravity);
  assert.equal(createGame({ rules: { ...MODERN, gravity: 20 } }).gravity, Infinity);
});

test("새 설정: 처음 값은 지금 동작이고, 잘못된 값은 버리며, 백업에 담긴다", () => {
  const d = sanitizeSettings(null);
  assert.equal(d.finesseAlert, "off");
  assert.deepEqual(d.hudStats, { pps: true, kpp: false, finesse: false });
  const bad = sanitizeSettings({ finesseAlert: "beep", hudStats: { pps: 0, kpp: "yes", extra: true } });
  assert.equal(bad.finesseAlert, "off");
  assert.deepEqual(bad.hudStats, d.hudStats);

  const source = createStore(memoryBackend());
  source.set("settings", { ...d, finesseAlert: "restart", hudStats: { pps: false, kpp: true, finesse: true } });
  const target = createStore(memoryBackend());
  restoreBackup(
    target,
    parseBackup(createBackup(source), () => null)
  );
  const restored = sanitizeSettings(target.get("settings", null));
  assert.equal(restored.finesseAlert, "restart");
  assert.deepEqual(restored.hudStats, { pps: false, kpp: true, finesse: true });
});
