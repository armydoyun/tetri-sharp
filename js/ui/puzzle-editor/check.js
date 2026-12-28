// 퍼즐 편집기 "확인": 자동 확인(Worker), 풀이 보기(한 수씩), 풀이 비교, 상태 글.
import { VISIBLE_ROWS, WIDTH } from "../../core/board.js";
import { SOLVER_UNAVAILABLE } from "../../app/solver.js";
import { t } from "../../i18n/index.js";
import { PUZZLE_CELLS, canSearch, solutionTask } from "../../modes/custom-puzzle.js";
import { goalLabel } from "../../modes/custom-puzzle-mode.js";
import { EDIT_HEIGHTS, puzzleWarnings, usedHeight } from "../../modes/puzzle-edit.js";
import { el } from "../dom.js";
import { openPuzzleComparison } from "../puzzle-comparison.js";
import { button, iconButton, toggle } from "../components.js";
import { editorContext } from "./model.js";

/** 저절로 확인하는 퍼즐의 피스 수 한도(이보다 많으면 확인 버튼으로만) */
const AUTO_CHECK_PIECES = 12;
const AUTO_CHECK_STATES = 60_000;
const AUTO_CHECK_MS = 1500;

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   comparisonDialog: HTMLDialogElement,
 *   getVisual: () => import("../../render/canvas.js").Visual,
 *   solver: ReturnType<typeof import("../../app/solver.js").createSolver>,
 *   doc: import("./model.js").EditorDoc,
 *   current: () => any,
 *   keyNow: () => string | null,
 *   checkState: ReturnType<typeof import("./model.js").createCheckState>,
 *   solutionView: import("./board.js").SolutionView,
 *   board: ReturnType<typeof import("./board.js").createEditorBoard>,
 *   refresh: () => void,
 *   fallbackButton: HTMLButtonElement,
 * }} context
 */
export const createEditorCheck = ({
  dialog,
  comparisonDialog,
  getVisual,
  solver,
  doc,
  current,
  keyNow,
  checkState,
  solutionView,
  board,
  refresh,
  fallbackButton,
}) => {
  let autoTimer = 0;
  /** 사용자가 멈춘 퍼즐(열쇠): 다시 고치기 전까지 저절로 확인하지 않는다 */
  let autoSkip = /** @type {string | null} */ (null);
  const solution = () => (checkState.verified?.state === "solvable" && checkState.verified.moves) || null;
  // ---- 자동 확인 · 풀이 보기 ----
  const check = button({ id: "puzzle-check", label: t("풀 수 있는지 확인"), icon: "check", size: "s" });
  const stop = button({ id: "puzzle-check-stop", label: t("멈추기"), size: "s" });
  const compare = button({ id: "puzzle-compare", label: t("풀이 비교"), size: "s" });
  const status = el("p", { class: "puzzle-editor-status", id: "puzzle-status", role: "status" });
  const view = toggle({ id: "puzzle-solution-view" });
  const prevStep = iconButton({ icon: "arrow-left", label: t("이전 수"), id: "puzzle-solution-prev" });
  const nextStep = iconButton({ icon: "arrow-right", label: t("다음 수"), id: "puzzle-solution-next" });
  const stepOut = el("output", {
    class: "puzzle-editor-step num",
    id: "puzzle-solution-step",
    "aria-live": "polite",
  });
  const closePreview = button({ id: "puzzle-solution-exit", label: t("편집으로"), size: "s" });
  const holdNote = el("small", { class: "puzzle-editor-preview-hold", text: t("홀드 먼저") });
  const stepNav = el(
    "div",
    { class: "puzzle-editor-preview-nav", role: "group", "aria-label": t("풀이 단계"), hidden: true },
    el("span", { class: "puzzle-editor-step-nav" }, prevStep, stepOut, nextStep),
    closePreview,
    holdNote
  );
  const preview = el("div", { class: "puzzle-editor-preview" }, stepNav, board.element);
  const checkActions = el("div", { class: "puzzle-editor-check-actions" }, check, stop, compare);
  const solutionActions = el(
    "div",
    { class: "puzzle-editor-solution" },
    el("label", { class: "puzzle-editor-switch" }, view, el("span", { text: t("풀이 보기") }))
  );
  const verification = editorContext(
    el("div", { class: "puzzle-editor-check-content" }, checkActions, status, solutionActions),
    t("판을 채우고 피스를 추가하면 풀이를 확인할 수 있어요.")
  );

  const renderPreview = () => {
    const moves = solution();
    const step = moves && solutionView.step !== null ? moves[solutionView.step] : null;
    view.checked = Boolean(step);
    stepNav.hidden = !step;
    prevStep.disabled = solutionView.step === null || solutionView.step === 0;
    nextStep.disabled = solutionView.step === null || !moves || solutionView.step >= moves.length - 1;
    if (step) stepOut.textContent = `${solutionView.step + 1} / ${moves.length}`;
    holdNote.hidden = !moves?.some(move => move.hold);
    holdNote.classList.toggle("is-invisible", !step?.hold);
    board.layout();
    board.paint();
  };
  const fitPreview = () => {
    if (solutionView.step === null) return;
    const editorBody = /** @type {HTMLElement} */ (preview.closest(".puzzle-editor"));
    const gap = Number.parseFloat(getComputedStyle(preview).rowGap);
    const room = editorBody.clientHeight - stepNav.offsetHeight - gap - 2;
    // 각 칸에는 높이 외에 행 사이 간격이 더해진다.
    const cell = (room - (solutionView.previewHeight - 1) * 2) / solutionView.previewHeight;
    preview.style.setProperty("--preview-width", `${Math.max(10, cell) * WIDTH + (WIDTH - 1) * 2}px`);
  };
  const warnings = () => puzzleWarnings(current());
  /**
   * 저절로 확인(퍼즐 다시 보기 P3): 고치기를 멈추고 0.6초 뒤 Worker로 찾는다. 다시 고치면 찾던 것은 멈춘다(refresh).
   * 피스가 많으면(12개 넘게) 오래 걸릴 수 있어 버튼으로만. 미리 알려 줄 것이 있거나 멈춘 퍼즐도 하지 않는다
   */
  const autoCheckable = () =>
    doc.pieces.length <= AUTO_CHECK_PIECES &&
    canSearch(current()) &&
    !warnings().length &&
    !board.painting() &&
    !checkState.checking &&
    keyNow() !== autoSkip &&
    !(checkState.verified && checkState.verified.code === keyNow());
  const scheduleAutoCheck = () => {
    clearTimeout(autoTimer);
    if (!keyNow() || !autoCheckable()) return;
    autoTimer = setTimeout(() => {
      if (dialog.open && dialog.contains(status) && autoCheckable()) runCheck(true);
    }, 600);
  };
  /** 확인 결과가 있으면 그것, 없으면 미리 알려 줄 것 */
  const statusText = code => {
    if (checkState.verified?.state === "checking") return t("풀 수 있는지 찾는 중이에요…");
    if (checkState.verified?.state === "unavailable")
      return t("백그라운드 풀이기를 열 수 없어요. 잠시 후 다시 시도해 주세요.");
    if (checkState.verified?.state === "deferred")
      return t("이 퍼즐은 더 살펴봐야 해요. 확인을 누르면 자세히 찾아봐요.");
    if (checkState.verified?.state === "solvable")
      return t("풀 수 있어요 · {n}수. 풀이 보기로 한 수씩 볼 수 있어요.", {
        n: checkState.verified.moves?.length ?? 0,
      });
    if (checkState.verified?.state === "unsolvable")
      return doc.settings.goal.kind === "pc"
        ? t("이 피스로는 판을 비울 수 없어요.")
        : t("이 피스로는 목표({goal})를 이룰 수 없어요.", { goal: goalLabel(doc.settings.goal) });
    if (!canSearch(current()))
      return t(
        "규칙대로 떨어지는 퍼즐은 손 빠르기에 따라 달라 자동으로 확인할 수 없어요. 시험 플레이로 직접 풀어 주세요."
      );
    if (checkState.verified?.state === "exhausted")
      return t("너무 길어서 자동으로 확인하지 못했어요. 시험 플레이로 직접 풀어 주세요.");
    const found = warnings();
    if (found.length)
      return found
        .map(w =>
          w.key === "count"
            ? t("칸 {n}개와 이 피스로는 블록 수가 10의 배수가 되지 않아 판을 다 비울 수 없어요.", { n: w.cells })
            : w.key === "full"
              ? t("다 찬 줄이 있어요. 판 비우기에서는 처음부터 지워질 줄이에요.")
              : t("첫 피스가 나오는 자리 바로 아래가 막혀 있어 판으로 내려오지 못해요.")
        )
        .join(" ");
    if (!code) return "";
    if (keyNow() === autoSkip) return t("확인을 누르면 풀 수 있는지 찾아봐요.");
    return doc.pieces.length <= AUTO_CHECK_PIECES
      ? t("고치기를 멈추면 저절로 풀 수 있는지 찾아봐요.")
      : t("피스가 많아 확인을 눌러야 찾아봐요.");
  };
  /** 풀 수 있는지 찾는다. auto: 고치기를 멈추면 저절로(포커스는 옮기지 않는다) */
  const runCheck = (auto = false) => {
    const code = keyNow();
    if (!code || checkState.checking || !canSearch(current())) return;
    checkState.verified = { code, state: "checking" };
    const task = solutionTask(current());
    const request = solver.run(auto ? { ...task, maxStates: AUTO_CHECK_STATES } : task);
    const limit = auto
      ? setTimeout(() => {
          if (checkState.checking !== search) return;
          checkState.stop();
          checkState.verified = { code, state: "deferred" };
          if (dialog.open && dialog.contains(status)) refresh();
        }, AUTO_CHECK_MS)
      : undefined;
    const search = {
      cancel: () => {
        clearTimeout(limit);
        request.cancel();
      },
    };
    checkState.checking = search;
    refresh();
    if (!auto) stop.focus();
    request.promise.then(result => {
      clearTimeout(limit);
      if (checkState.checking !== search) return;
      checkState.checking = null;
      if (result === undefined) return;
      checkState.verified =
        result === SOLVER_UNAVAILABLE
          ? { code, state: "unavailable" }
          : result && "moves" in result
            ? { code, state: "solvable", moves: result.moves }
            : { code, state: result ? (auto ? "deferred" : "exhausted") : "unsolvable" };
      if (dialog.open && dialog.contains(status)) {
        // 저절로 확인한 것이면 포커스는 사용자가 두던 곳에 그대로
        const keepFocus = auto && document.activeElement !== stop;
        refresh();
        if (!keepFocus) (view.disabled ? (check.disabled ? fallbackButton : check) : view).focus();
      }
    });
  };
  check.addEventListener("click", () => runCheck());
  stop.addEventListener("click", () => {
    // 멈춘 퍼즐은 다시 고치기 전까지 저절로 확인하지 않는다
    autoSkip = keyNow();
    checkState.stop();
    refresh();
    check.focus();
  });
  compare.addEventListener("click", () => {
    const baseline = solution();
    if (!baseline || comparisonDialog.open) return;
    openPuzzleComparison({
      dialog: comparisonDialog,
      task: solutionTask(current()),
      solver,
      baseline,
      visual: getVisual(),
    });
  });
  const closeSolution = () => {
    solutionView.step = null;
    renderPreview();
    board.focusTile();
    preview.scrollIntoView({ block: "start", inline: "nearest" });
  };
  closePreview.addEventListener("click", closeSolution);
  view.addEventListener("change", () => {
    const moves = solution();
    if (!view.checked || !moves) return closeSolution();
    solutionView.previewHeight = moves.reduce((rows, move) => {
      const visible = move.board.subarray(move.board.length - PUZZLE_CELLS);
      const heightOfMove = Math.max(...move.cells.map(([, y]) => move.board.length / WIDTH - y));
      return Math.min(VISIBLE_ROWS, Math.max(rows, usedHeight(visible), heightOfMove));
    }, EDIT_HEIGHTS[0]);
    solutionView.step = 0;
    renderPreview();
    fitPreview();
    (nextStep.disabled ? closePreview : nextStep).focus({ preventScroll: true });
    preview.scrollIntoView({ block: "start", inline: "nearest" });
  });
  prevStep.addEventListener("click", () => {
    if (solutionView.step !== null && solutionView.step > 0) solutionView.step -= 1;
    renderPreview();
    if (prevStep.disabled) nextStep.focus({ preventScroll: true });
  });
  nextStep.addEventListener("click", () => {
    const moves = solution();
    if (solutionView.step !== null && moves && solutionView.step < moves.length - 1) solutionView.step += 1;
    renderPreview();
    if (nextStep.disabled) prevStep.focus({ preventScroll: true });
  });

  solutionView.solution = solution;
  solutionView.close = closeSolution;

  return {
    preview,
    /** 확인 상태 줄(좁은 화면에서는 탭 아래로 옮긴다) */
    status,
    root: verification.root,
    /** 퍼즐이 바뀌었으면 찾던 확인은 멈추고, 지난 결과는 쓰지 않는다 */
    dropStale() {
      if (checkState.verified && checkState.verified.code !== keyNow()) {
        checkState.stop();
        checkState.verified = null;
      }
    },
    /** 버튼·풀이 보기·상태 글을 맞추고, 필요하면 자동 확인을 예약한다 @param {string | null} code */
    sync(code) {
      const moves = solution();
      if (!moves) solutionView.step = null;
      check.disabled =
        !code ||
        !canSearch(current()) ||
        Boolean(checkState.checking) ||
        Boolean(
          checkState.verified && checkState.verified.state !== "deferred" && checkState.verified.state !== "unavailable"
        );
      stop.disabled = !checkState.checking;
      view.disabled = !moves;
      compare.disabled = !moves;
      renderPreview();
      status.textContent = statusText(code);
      verification.show(Boolean(code));
      scheduleAutoCheck();
      status.dataset.tone =
        checkState.verified?.state === "solvable" ? "ok" : checkState.verified || warnings().length ? "warn" : "";
    },
    fitPreview,
    /** 판을 칠하기 시작하면 예약·진행 중인 확인을 멈춘다 */
    interrupt() {
      clearTimeout(autoTimer);
      checkState.stop();
    },
  };
};
