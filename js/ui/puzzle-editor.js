// 퍼즐 만들기 편집기: [시작 틀 · 도구 · 높이] [판] [판 도구 줄] [피스 순서] → 시험 플레이 · 링크 복사.
// 판은 누르거나 끌어서 칠한다(마우스·터치·펜 모두 Pointer Events). 편집 동작 자체는 js/modes/puzzle-edit.js(DOM 없음).
// 화면 조각은 ./puzzle-editor/ 에 있다: 판(board) · 피스(pieces) · 확인(check) · 정보(info) · 공유(share).
// 이 파일은 편집 중인 퍼즐(doc), 저장·초안·되돌리기와 대화상자 배치를 맡는다.
// 계획: docs/PUZZLE_MAKER.md
import { t } from "../i18n/index.js";
import {
  CHECKED_AUTO,
  CHECKED_TRIED,
  MAX_TITLE,
  PUZZLE_CELLS,
  canSearch,
  decodePuzzle,
  encodePuzzle,
  normalizePuzzle,
} from "../modes/custom-puzzle.js";
import { EDIT_HEIGHTS, createHistory, fitHeight, usedHeight } from "../modes/puzzle-edit.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";
import { createEditorBoard } from "./puzzle-editor/board.js";
import { createEditorCheck } from "./puzzle-editor/check.js";
import { createEditorInfo } from "./puzzle-editor/info.js";
import { createEditorTabs } from "./puzzle-editor/layout.js";
import { contentKey, createCheckState, defaultSettings, settingsOf } from "./puzzle-editor/model.js";
import { createEditorPieces } from "./puzzle-editor/pieces.js";
import { createEditorShare } from "./puzzle-editor/share.js";

/** @typedef {import("./puzzle-editor/model.js").EditorDoc} EditorDoc */
/** @typedef {import("./puzzle-editor/model.js").Snapshot} Snapshot */

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   comparisonDialog: HTMLDialogElement,
 *   getVisual: () => import("../render/canvas.js").Visual,
 *   solver: ReturnType<typeof import("../app/solver.js").createSolver>,
 *   customs: ReturnType<typeof import("../storage/custom-puzzles.js").createCustomPuzzles>,
 *   onTry: (code: string) => void,
 * }} options
 */
export const createPuzzleEditor = ({ dialog, comparisonDialog, getVisual, solver, customs, onTry }) => {
  /** @type {EditorDoc} */
  const doc = {
    cells: new Uint8Array(PUZZLE_CELLS),
    pieces: "",
    settings: defaultSettings(),
    tool: "cell",
    height: EDIT_HEIGHTS[0],
    /** 피스 순서에서 고른 자리(없으면 null: 새 피스는 맨 뒤에) */
    selected: null,
    history: createHistory(),
  };
  /** 지금 편집 중인 퍼즐 */
  const current = () => ({ cells: doc.cells, pieces: doc.pieces, ...doc.settings });
  const keyNow = () => contentKey(current());
  let cleared = /** @type {string | null} */ (null);
  /** 내 퍼즐에서 편집 중인 퍼즐의 id(아직 저장 전이면 null) */
  let entryId = /** @type {string | null} */ (null);
  /** 내 퍼즐에 저장돼 있던 확인 표시: 그 퍼즐 그대로일 때만 쓴다 */
  let loaded = /** @type {{ code: string, checked: number } | null} */ (null);
  /** 저장 결과: saved 저장함, full 가득 참, none 아직 저장할 수 없는 퍼즐 */
  let saveState = /** @type {"saved" | "full" | "none"} */ ("none");
  /**
   * 퍼즐마다 되돌리기 기록(퍼즐 다시 보기 P8): 편집기를 닫았다 다시 열어도 그 퍼즐의 기록이 남는다(새로고침 전까지).
   * @type {Map<string, import("./puzzle-editor/model.js").History>}
   */
  const histories = new Map();
  /**
   * 아직 저장되지 않은 새 퍼즐(이름만 적었거나 판·피스가 모자란 것)을 닫으면 여기 두고, 다시 "퍼즐 만들기"를 누르면 이어서 연다(P11)
   * @type {{ state: Snapshot, history: import("./puzzle-editor/model.js").History } | null}
   */
  let draft = null;
  /** @returns {Snapshot} */
  const snapshot = () => ({ cells: doc.cells.slice(), pieces: doc.pieces, settings: structuredClone(doc.settings) });
  const checkState = createCheckState();
  /** 편집기가 열려 있을 때만 단축키(Ctrl+Z)를 받는다 */
  let undoKeys = /** @type {null | ((redo: boolean) => void)} */ (null);
  let previewResize = /** @type {ResizeObserver | null} */ (null);
  let lastSaved = "";
  /** 좁은 화면의 탭 배치(열려 있는 동안) */
  let layout = /** @type {ReturnType<typeof createEditorTabs> | null} */ (null);

  dialog.addEventListener("keydown", event => {
    if (!undoKeys || !dialog.querySelector(".puzzle-editor") || !(event.ctrlKey || event.metaKey) || event.altKey)
      return;
    // 이름·설명 칸 안에서는 글자 되돌리기(브라우저 기본)
    const target = /** @type {HTMLElement} */ (event.target);
    if (target instanceof HTMLInputElement && target.type !== "checkbox") return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    undoKeys(key === "y" || event.shiftKey);
  });
  // 목록에서 편집기로 바꿀 때는 같은 대화상자를 닫았다 바로 다시 연다. close 이벤트는 그 뒤에 오므로 열려 있으면 그대로 둔다
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    // 편집기를 닫을 때만(목록을 닫을 때는 그대로): 저장되지 않은 새 퍼즐에 뭔가 적었으면 초안으로 남긴다
    if (undoKeys) {
      const touched = doc.cells.some(Boolean) || doc.pieces || doc.settings.title || doc.settings.desc;
      draft = entryId === null && touched ? { state: snapshot(), history: doc.history } : null;
    }
    undoKeys = null;
    previewResize?.disconnect();
    layout?.dispose();
    checkState.stop();
  });

  /** 그 퍼즐(열쇠 contentKey)에 붙일 확인 표시: 자동 확인으로 풀었는지, 직접 풀어 봤는지(이번에, 또는 저장돼 있던 것) */
  const checkedFor = key =>
    (checkState.verified?.code === key && checkState.verified.state === "solvable" ? CHECKED_AUTO : 0) |
    (cleared === key ? CHECKED_TRIED : 0) |
    (loaded?.code === key ? loaded.checked : 0);
  /** 내 퍼즐에 저장한다(고칠 때마다 저절로). 링크로 보낼 수 있는 퍼즐만 */
  const save = () => {
    const key = keyNow();
    const code = key && encodePuzzle({ ...current(), checked: checkedFor(key) }, { checked: true });
    if (!code) {
      saveState = "none";
      return;
    }
    if (entryId && code === lastSaved) return;
    const id = customs.save(entryId, code);
    if (id) {
      entryId = id;
      lastSaved = code;
      histories.set(id, doc.history);
    }
    saveState = id ? "saved" : "full";
  };
  /** 편집기 상태를 이 퍼즐로(없으면 빈 판) */
  const reset = (/** @type {import("../modes/custom-puzzle.js").FullPuzzle | null} */ puzzle, id = null) => {
    doc.cells = puzzle ? puzzle.cells : new Uint8Array(PUZZLE_CELLS);
    doc.pieces = puzzle ? puzzle.pieces : "";
    doc.settings = puzzle ? settingsOf(puzzle) : defaultSettings();
    const key = puzzle && contentKey(puzzle);
    loaded = key && puzzle ? { code: key, checked: puzzle.checked } : null;
    entryId = id;
    cleared = null;
    doc.selected = null;
    doc.height = puzzle ? fitHeight(doc.cells) : EDIT_HEIGHTS[0];
    doc.history = (id && histories.get(id)) || createHistory();
    checkState.stop();
    checkState.verified = null;
    lastSaved = "";
    saveState = puzzle ? "saved" : "none";
  };
  const editor = {
    /** 이어서 하기로 돌아온 시험 플레이의 퍼즐: 내 퍼즐에 있으면 그 퍼즐로 */
    load(code) {
      const puzzle = decodePuzzle(code);
      if (!puzzle) return;
      reset(puzzle, customs.findByCode(code)?.id ?? null);
    },
    markCleared(code) {
      const puzzle = decodePuzzle(code);
      if (!puzzle || contentKey(puzzle) !== keyNow()) return;
      cleared = keyNow();
      save();
    },
    /** 새 퍼즐 */
    openNew() {
      reset(null);
      if (draft) {
        doc.cells = draft.state.cells;
        doc.pieces = draft.state.pieces;
        doc.settings = draft.state.settings;
        doc.history = draft.history;
        doc.height = fitHeight(doc.cells);
        draft = null;
      }
      editor.open();
    },
    /** 내 퍼즐 하나를 편집 @param {string} id */
    openEntry(id) {
      const item = customs.find(id);
      const puzzle = item && decodePuzzle(item.code);
      if (!puzzle) return editor.openNew();
      reset(puzzle, id);
      editor.open();
    },
    /** 내 퍼즐 하나를 시험 플레이 @param {string} id */
    playEntry(id) {
      const item = customs.find(id);
      const puzzle = item && decodePuzzle(item.code);
      if (!puzzle) return;
      reset(puzzle, id);
      onTry(/** @type {string} */ (encodePuzzle(puzzle)));
    },
    /**
     * 내 퍼즐을 복제해 새 내 퍼즐로 연다(퍼즐 다시 보기 P6): 같은 판으로 피스만 다른 쉬운·어려운 변형을 만들 때.
     * 확인 표시는 빼고, 이름 뒤에 "사본"
     * @param {string} id
     */
    openDuplicate(id) {
      const item = customs.find(id);
      const puzzle = item && decodePuzzle(item.code);
      if (!puzzle) return editor.openNew();
      const suffix = ` ${t("사본")}`;
      const title = `${(puzzle.title || t("만든 퍼즐")).slice(0, MAX_TITLE - suffix.length)}${suffix}`;
      reset({ ...puzzle, checked: 0, title });
      save();
      editor.open();
    },
    /**
     * 게임 장면으로 새 퍼즐(퍼즐 다시 보기 P4): 판·피스·홀드를 넣고 연다. 홀드에 피스가 있었으면 홀드를 켠다.
     * 목표는 판 비우기로 시작하고, 고르기는 만드는 사람이 한다
     * @param {{ cells: Uint8Array, pieces: string, holdStart: string }} scene
     */
    openScene(scene) {
      reset(null);
      doc.cells = scene.cells;
      doc.pieces = scene.pieces;
      if (scene.holdStart) {
        const rules = { ...doc.settings.rules, hold: { enabled: true } };
        const next = { cells: doc.cells, pieces: doc.pieces, ...doc.settings, rules, holdStart: scene.holdStart };
        doc.settings = settingsOf(normalizePuzzle(next));
      }
      doc.height = fitHeight(doc.cells);
      save();
      editor.open();
    },
    /** 받은 퍼즐을 복사해 새 내 퍼즐로(확인 표시는 빼고) @param {string} code */
    openCopy(code) {
      const puzzle = decodePuzzle(code);
      if (!puzzle) return editor.openNew();
      reset({ ...puzzle, checked: 0 });
      loaded = null;
      save();
      editor.open();
    },
    open() {
      previewResize?.disconnect();
      layout?.dispose();
      const notice = el("p", { class: "notice-slot", role: "status" });
      /** 풀이 보기 상태: 판이 읽고 확인 쪽이 바꾼다 */
      const solutionView = /** @type {import("./puzzle-editor/board.js").SolutionView} */ ({
        step: null,
        previewHeight: doc.height,
        solution: () => null,
        close: () => {},
      });
      const changed = () => {
        // 이름·설명만 고쳤으면 직접 풀어 본 표시는 그대로
        if (cleared !== keyNow()) cleared = null;
        solutionView.step = null;
        // 민 판이 보이는 높이 위로 올라가면 다 보이게 넓힌다
        if (usedHeight(doc.cells) > doc.height) {
          doc.height = fitHeight(doc.cells);
          board.layout();
        }
        refresh();
      };
      const context = { dialog, doc, notice, current, keyNow, snapshot, changed, refresh: () => refresh() };
      const share = createEditorShare({ dialog, current, keyNow, checkedFor, notice, onTry });
      const board = createEditorBoard({ ...context, solutionView, onStrokeStart: () => check.interrupt() });
      const pieces = createEditorPieces(context);
      const info = createEditorInfo(context);
      const check = createEditorCheck({
        ...context,
        comparisonDialog,
        getVisual,
        solver,
        checkState,
        solutionView,
        board,
        fallbackButton: share.trial,
      });

      /** 편집 내용을 화면에 맞춘다(저장도 여기서) */
      const refresh = () => {
        const code = encodePuzzle(current());
        info.renderSettings();
        share.trial.disabled = !code;
        check.dropStale();
        const checkedNow = code ? checkedFor(keyNow()) : 0;
        const tried = Boolean(checkedNow & CHECKED_TRIED);
        const solvable = Boolean(checkedNow & CHECKED_AUTO) && canSearch(current());
        share.copy.disabled = !code || !(tried || solvable);
        if (share.send) share.send.disabled = share.copy.disabled;
        save();
        info.showSaved(saveState);
        share.hideLink();
        pieces.sync();
        board.sync();
        check.sync(code);
        notice.textContent = tried
          ? t("직접 풀어 봤어요. 링크를 공유할 수 있어요.")
          : solvable
            ? t("풀 수 있는 퍼즐이에요. 링크를 공유할 수 있어요.")
            : t("풀이 확인·시험 성공 후 공유할 수 있어요.");
      };
      const restore = (/** @type {Snapshot | null} */ state) => {
        if (!state) return;
        doc.cells = state.cells;
        doc.pieces = state.pieces;
        doc.settings = state.settings;
        info.syncText();
        if (doc.selected !== null && doc.selected >= doc.pieces.length) doc.selected = null;
        changed();
      };
      board.undo.addEventListener("click", () => restore(doc.history.undo(snapshot())));
      board.redo.addEventListener("click", () => restore(doc.history.redo(snapshot())));
      undoKeys = again => restore(again ? doc.history.redo(snapshot()) : doc.history.undo(snapshot()));

      /** @param {KeyboardEvent} event */
      const editorShortcuts = event => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey) return;
        const target = /** @type {HTMLElement} */ (event.target);
        if (target.matches('input:not([type="checkbox"]), textarea, select') || target.isContentEditable) return;
        if (!board.stampKey(event)) pieces.moveKey(event);
      };

      const templateRow = el(
        "div",
        { class: "puzzle-editor-row", "data-pane": "board" },
        el("span", { class: "puzzle-editor-label", text: t("시작 틀") }),
        board.templates
      );
      for (const node of [info.titleRow, info.descRow, info.saved, info.goalRow, info.advanced])
        node.dataset.pane = "info";
      // 목록과 같은 대화상자: 편집기는 자기 폭 조건(699px)으로 전체 화면
      dialog.classList.remove("dialog-screen");
      dialog.classList.add("dialog-screen-editor");
      fillDialog(dialog, {
        title: t("퍼즐 만들기"),
        body: el(
          "div",
          { class: "puzzle-editor" },
          el("p", {
            class: "field-help puzzle-editor-guide",
            "data-pane": "info",
            text: t("시작 틀을 고르거나 판을 칠하세요. 피스를 추가하면 시험 플레이로 확인할 수 있어요."),
          }),
          info.titleRow,
          info.descRow,
          info.saved,
          templateRow,
          info.goalRow,
          // 판과 피스를 한 화면에(퍼즐 다시 보기 P2): 넓은 창은 [판 | 피스·확인] 두 칸, 좁은 창은 판 바로 아래에 피스
          el(
            "div",
            { class: "puzzle-editor-work" },
            board.section(check.preview),
            el(
              "section",
              { class: "puzzle-editor-side", "data-pane": "pieces", "aria-label": t("피스와 확인") },
              ...pieces.nodes,
              el("div", { class: "puzzle-editor-check" }, check.root)
            )
          ),
          info.advanced,
          share.link
        ),
        notice,
        actions: [share.trial, share.copy, ...(share.send ? [share.send] : [])],
        closeId: "puzzle-editor-close",
      });
      const editorBody = /** @type {HTMLElement} */ (dialog.querySelector(".puzzle-editor"));
      editorBody.addEventListener("paste", pieces.paste);
      editorBody.addEventListener("keydown", editorShortcuts);
      layout = createEditorTabs({ dialog, root: editorBody, status: check.status, templateRow });
      previewResize = new ResizeObserver(check.fitPreview);
      previewResize.observe(editorBody);
      previewResize.observe(/** @type {HTMLElement} */ (check.preview.firstElementChild));
      board.layout();
      refresh();
      dialog.showModal();
      // 포커스는 판의 칸에 두되 스크롤은 하지 않는다 — 열자마자 이름·시작 틀·목표가 위로 밀려 안 보였다(5차 검수 F39)
      board.focusTile();
    },
  };
  return editor;
};
