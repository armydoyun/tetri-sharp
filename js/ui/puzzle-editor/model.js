// 퍼즐 편집기 공통: 편집 중인 퍼즐의 설정 모양, 자동 확인 상태, 도구 옆 설명 칸.
import { DEFAULT_RULES, encodePuzzle } from "../../modes/custom-puzzle.js";
import { el } from "../dom.js";

/** @param {HTMLElement} controls @param {string} help */
export const editorContext = (controls, help) => {
  const hint = el("p", { class: "field-help", text: help });
  return {
    root: el("div", { class: "puzzle-editor-context" }, controls, hint),
    show(active) {
      controls.setAttribute("aria-hidden", String(!active));
      hint.setAttribute("aria-hidden", String(active));
    },
  };
};

/** @typedef {"cell" | "row" | "garbage" | "piece"} Tool */
/**
 * 판·피스 말고 퍼즐에 담기는 것: 목표·중력·바탕 규칙·규칙 내용·처음 홀드 피스·제목·설명
 * @typedef {{ goal: { kind: string, lines: number }, gravity: "none" | "20g" | "rules", base: "modern" | "retro" | "arcade", rules: import("../../modes/custom-puzzle.js").RuleBody, holdStart: string, title: string, desc: string }} Settings
 * @typedef {{ cells: Uint8Array, pieces: string, settings: Settings }} Snapshot
 */

/** @returns {Settings} */
export const defaultSettings = () => ({
  goal: { kind: "pc", lines: 0 },
  gravity: "none",
  base: "modern",
  rules: structuredClone(DEFAULT_RULES),
  holdStart: "",
  title: "",
  desc: "",
});

/** 퍼즐 → 설정 부분 @param {import("../../modes/custom-puzzle.js").FullPuzzle} p @returns {Settings} */
export const settingsOf = p => ({
  goal: { ...p.goal },
  gravity: p.gravity,
  base: /** @type {Settings["base"]} */ (p.base),
  rules: structuredClone(p.rules),
  holdStart: p.holdStart,
  title: p.title,
  desc: p.desc,
});

/** @typedef {import("../../modes/puzzle-solver.js").SolutionMove} SolutionMove */
/**
 * 자동 확인 결과(그 퍼즐 코드에 대해). checking: 찾는 중
 * @typedef {{ code: string, state: "checking" | "solvable" | "unsolvable" | "exhausted" | "deferred" | "unavailable", moves?: SolutionMove[] }} Verified
 */

/**
 * 확인 표시(자동 확인·직접 풀어 봄)를 붙이는 열쇠: 이름·설명을 뺀 퍼즐 코드. 이름만 고쳐도 확인이 사라지던 것(퍼즐 다시 보기 P12)
 * @param {any} p
 */
export const contentKey = p => encodePuzzle({ ...p, title: "", desc: "" });

/** 자동 확인 결과와 찾는 중인 확인. 대화상자를 다시 열어도 남는다 */
export const createCheckState = () => {
  const state = {
    /** @type {Verified | null} */
    verified: null,
    /** 찾는 중인 자동 확인(대화상자를 닫거나 퍼즐이 바뀌면 멈춘다) */
    checking: /** @type {null | { cancel: () => void }} */ (null),
    stop() {
      state.checking?.cancel();
      state.checking = null;
      if (state.verified?.state === "checking") state.verified = null;
    },
  };
  return state;
};

/** @typedef {ReturnType<typeof import("../../modes/puzzle-edit.js").createHistory<Snapshot>>} History 되돌리기 기록 */
/**
 * 편집 중인 퍼즐. cells·pieces·settings가 퍼즐 내용이고 나머지는 편집 상태다.
 * @typedef {{
 *   cells: Uint8Array, pieces: string, settings: Settings,
 *   tool: Tool, height: number, selected: number | null,
 *   history: History,
 * }} EditorDoc
 */
