// 키·터치·게임패드의 공통 명령: 키보드·터치의 시스템 동작(handleSystem)과 게임패드의 메뉴 이동(handlePadMenu).
// 판 조작(이동·회전)은 루프(loop.js)가 직접 읽는다.
import { hasHintControls } from "./mode-views/traits.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {{
 *   session: ReturnType<typeof import("./session.js").createSession>,
 *   runs: ReturnType<typeof import("./run-saver.js").createRunSaver>,
 *   run: ReturnType<typeof import("./run.js").createRun>,
 *   getSettings: () => any,
 *   panels: Record<string, HTMLElement>,
 *   padDialogs: HTMLDialogElement[],
 *   anyDialogOpen: () => boolean,
 *   undoPiece: () => void,
 *   replayView: () => any,
 *   sceneView: () => any,
 * }} deps
 */
export const createSystemInput = ({
  session,
  runs,
  run,
  getSettings,
  panels,
  padDialogs,
  anyDialogOpen,
  undoPiece,
  replayView,
  sceneView,
}) => {
  const { pause, resume, inProgress, askConfirm, cancelConfirm, acceptConfirm, keepAbandonedAchievements } = run;
  const { start, leaveToMenu } = run;
  const downstackHint = $("downstack-hint");
  // padDialogs: 게임패드로도 옮겨 다니는 대화상자(열려 있으면 메뉴 이동이 그 안에서 돈다)

  /** @param {string} action @param {string} [code] 누른 키 @param {"key" | "touch"} [source] */
  const handleSystem = (action, code = "", source = "key") => {
    if (runs.restoring) return;
    if (anyDialogOpen()) return;
    if (sceneView().current) {
      if (action === "restart") sceneView().reset();
      else if (action === "pause" && code !== "Escape") {
        if (session.screen === "paused") resume();
        else pause();
      }
      return;
    }
    if (session.screen === "replay") {
      if (action === "restart") replayView().restart();
      else if (action === "pause" && code === "Escape") replayView().stop();
      else if (action === "pause" && replayView().player && !replayView().player.done) replayView().togglePause();
      return;
    }
    // 묻는 중: R은 한 번 더 누르면 다시 시작, Esc는 취소
    if (session.confirming) {
      if (action === "pause") cancelConfirm();
      else if (action === "restart" && session.confirming === "restart") acceptConfirm();
      return;
    }
    // 진행 중인 판은 묻고, 끝난 판(결과 화면)은 바로 다시 시작.
    // 설정 "다시 시작 키: 한 번에"면 키보드·게임패드의 R은 묻지 않는다(5차 검수 G1) — 터치 버튼은 잘못 누르기 쉬워 늘 묻는다
    if (action === "restart" && inProgress()) {
      // 저장되는 판(느긋한 무한)을 지우는 일은 한 번에 하지 않는다
      if (getSettings().access.restart !== "instant" || source === "touch" || session.mode.persistentBoard)
        return askConfirm("restart");
      keepAbandonedAchievements();
      return start(session.mode, session.rules, session.race?.target);
    }
    if (action === "restart" && session.screen === "results")
      return start(session.mode, session.rules, session.race?.target);
    if (action === "undo") return undoPiece();
    // 힌트(퍼즐 첫 수 보기·파내기·빌드 연습)와 결과 화면의 다음 단계
    if (action === "hint") {
      if (session.screen === "play" && hasHintControls(session.mode)) downstackHint.click();
      return;
    }
    if (action === "next") {
      const next = /** @type {HTMLButtonElement} */ (panels.results.querySelector('[data-action="next-puzzle"]'));
      if (session.screen === "results" && !next.hidden) next.click();
      return;
    }
    if (action !== "pause") return;
    if (session.screen === "play" || session.screen === "countdown") pause();
    else if (session.screen === "paused") resume();
    else if (session.screen === "results") leaveToMenu();
  };

  /** 메뉴·결과·일시정지 화면에서 게임패드로 버튼 사이를 옮겨 다니고 누른다. */
  const handlePadMenu = action => {
    const dialog = padDialogs.find(d => d.open);
    if (anyDialogOpen() && !dialog) return;
    // 열린 드롭다운 목록(첫 화면의 분량·내 규칙)은 키보드와 같은 조작으로 옮기고 고른다
    const list = document.querySelector(".select-list");
    if (list) {
      const key = action === "select" ? "Enter" : action === "down" ? "ArrowDown" : "ArrowUp";
      list.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      return;
    }
    const panel = dialog ?? Object.values(panels).find(p => !p.hidden);
    if (!panel || session.screen === "play" || session.screen === "countdown" || session.screen === "replay") return;
    // 결과의 "자세히"도 누를 수 있는 곳이다. 접힌 <details> 안은 상자가 있어도 보이지 않으니 뺀다
    const buttons = /** @type {HTMLElement[]} */ ([
      ...panel.querySelectorAll("button, #more-modes-toggle, #results-more > summary, .disclosure > summary"),
    ]).filter(
      b =>
        !b.matches(":disabled") &&
        !b.closest("#more-modes:not([open]) #more-mode-list, details:not([open]) > :not(summary)") &&
        b.getClientRects().length > 0
    );
    if (!buttons.length) return;
    const at = buttons.indexOf(/** @type {any} */ (document.activeElement));
    // 아직 아무것도 고르지 않았으면 처음 것부터. 결과 화면은 "자세히"를 건너뛰고 주 버튼부터
    const first = Math.max(
      0,
      buttons.findIndex(b => b.closest("#results .actions"))
    );
    if (action === "select") {
      if (at >= 0) buttons[at].click();
      else buttons[first].focus();
    } else {
      const next = at < 0 ? first : (at + (action === "down" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  };

  return { handleSystem, handlePadMenu };
};
