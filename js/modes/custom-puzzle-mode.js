import { GARBAGE, PIECE_TYPES } from "../core/pieces.js";
import { t } from "../i18n/index.js";
import { ruleLabel } from "../i18n/rule-label.js";
import { PRESETS } from "../rules/presets.js";
import { ALL_SPINS, spinBit, spinMask, T_SPIN } from "../rules/spins.js";
import { DEFAULT_RULES, PUZZLE_CELLS, normalizePuzzle, totalPieces } from "./custom-puzzle.js";
import { goalOf } from "./puzzle-goals.js";
import { KIND_NAMES, makePuzzleMode } from "./puzzles.js";

/** @typedef {import("./custom-puzzle.js").CustomPuzzle} CustomPuzzle */

/** 목표 이름 @param {{ kind: string, lines?: number }} goal */
export const goalLabel = goal =>
  goal.kind === "lines" ? t("{n}줄 지우기", { n: goal.lines ?? 1 }) : (KIND_NAMES[goal.kind] ?? KIND_NAMES.pc);

/**
 * 새 퍼즐의 기본(Modern·홀드 없음·중력 없음)과 다른 규칙을 짧게: "20G · 홀드 · ARS 회전"
 * @param {CustomPuzzle} puzzle
 */
export const ruleSummary = puzzle => {
  const p = normalizePuzzle(puzzle);
  const r = p.rules;
  const parts = [];
  if (p.base !== "modern") parts.push(t("{name} 바탕", { name: ruleLabel(PRESETS[p.base].name) }));
  if (p.gravity === "20g") parts.push("20G");
  if (p.gravity === "rules") parts.push(t("규칙대로 떨어짐"));
  if (r.rotation !== DEFAULT_RULES.rotation) parts.push(t("{name} 회전", { name: r.rotation.toUpperCase() }));
  if (r.hold.enabled) parts.push(p.holdStart ? t("홀드(처음 {piece})", { piece: p.holdStart }) : t("홀드"));
  if (r.previewCount !== DEFAULT_RULES.previewCount) parts.push(t("미리보기 {n}", { n: r.previewCount }));
  const spins = spinMask(r);
  if (spins === 0) parts.push(t("스핀 없음"));
  else if (spins === ALL_SPINS) parts.push(t("올스핀"));
  else if (spins !== T_SPIN)
    parts.push(t("직접 선택 · {pieces}", { pieces: PIECE_TYPES.filter(piece => spins & spinBit(piece)).join(", ") }));
  if (!r.hardDrop) parts.push(t("하드 드롭 없음"));
  if (r.allow180 === false) parts.push(t("180도 회전 없음"));
  if (r.lock.type === "none") parts.push(t("고정 지연 없음"));
  return parts.join(" · ");
};

/** @param {CustomPuzzle} puzzle */
export const customPuzzleMode = puzzle => {
  const p = normalizePuzzle(puzzle);
  const preset = PRESETS[p.base];
  const rules = Object.freeze({ id: preset.id, name: preset.name, ...p.rules });
  return makePuzzleMode(
    {
      kind: p.goal.kind,
      lines: p.goal.lines,
      pieces: [...p.pieces],
      holdStart: p.holdStart || null,
      gravity: p.gravity,
      custom: p,
      build: board =>
        board.cells.set(
          p.cells.map(value => value * GARBAGE),
          board.cells.length - PUZZLE_CELLS
        ),
      ...goalOf(p.goal.kind, totalPieces(p), p.goal.lines),
    },
    rules
  );
};
