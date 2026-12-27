// 퍼즐 편집기 "판": 칸 격자와 칠하기·도장, 칠하기 도구·보이는 높이·시작 틀, 판 도구 줄(되돌리기·밀기·뒤집기·지우기).
import { VISIBLE_ROWS, WIDTH } from "../../core/board.js";
import { PIECE_TYPES } from "../../core/pieces.js";
import { t } from "../../i18n/index.js";
import { PUZZLE_CELLS } from "../../modes/custom-puzzle.js";
import { goalLabel } from "../../modes/custom-puzzle-mode.js";
import {
  COPYABLE_STAGES,
  EDIT_HEIGHTS,
  applyTool,
  fitHeight,
  mirrorCells,
  mirrorPieces,
  shiftCells,
  stampCells,
  stampErases,
  stampIndices,
  strokeValue,
  template,
  usedHeight,
} from "../../modes/puzzle-edit.js";
import { el } from "../dom.js";
import { confirmButton, dropdown, iconButton, segmented, setSegmented, toggle } from "../components.js";
import { editorContext } from "./model.js";

/** @typedef {import("./model.js").EditorDoc} EditorDoc */
/** @typedef {import("./model.js").Tool} Tool */
/** @typedef {import("./model.js").Snapshot} Snapshot */
/** 풀이 보기 상태(판이 읽고 확인 쪽이 바꾼다) @typedef {{ step: number | null, previewHeight: number, solution: () => import("./model.js").SolutionMove[] | null, close: () => void }} SolutionView */

/**
 * @param {{
 *   doc: EditorDoc,
 *   notice: HTMLElement,
 *   solutionView: SolutionView,
 *   snapshot: () => Snapshot,
 *   changed: () => void,
 *   refresh: () => void,
 *   onStrokeStart: () => void,
 * }} context
 */
export const createEditorBoard = ({ doc, notice, solutionView, snapshot, changed, refresh, onStrokeStart }) => {
  // ---- 판 ----
  const board = el("div", {
    class: "puzzle-editor-board",
    role: "group",
    "aria-label": t("시작 보드"),
  });
  const tiles = Array.from(doc.cells, (_, index) =>
    el("button", {
      type: "button",
      class: "puzzle-editor-cell",
      tabIndex: -1,
      "aria-label": t("{row}행 {col}열", { row: Math.floor(index / WIDTH) + 1, col: (index % WIDTH) + 1 }),
      "aria-pressed": "false",
      "data-cell": String(index),
    })
  );
  /** 보이는 칸 중 키보드로 들어올 칸(처음은 왼쪽 아래) */
  let focusIndex = PUZZLE_CELLS - WIDTH;
  const displayHeight = () => (solutionView.step === null ? doc.height : solutionView.previewHeight);
  const firstVisible = () => (VISIBLE_ROWS - displayHeight()) * WIDTH;
  const paintTiles = () => {
    const move = solutionView.step !== null ? solutionView.solution()?.[solutionView.step] : null;
    // 피스 도장 미리보기: 올린(또는 포커스한) 칸에 찍힐 네 칸
    const stamp =
      doc.tool === "piece" && stampAt !== null && !move
        ? stampIndices(stampType, stampRot, stampAt, firstVisible() / WIDTH)
        : null;
    const eraseStamp = stamp && stampErases(doc.cells, stamp);
    // 풀이를 볼 때는 그 수를 놓기 전 판(40줄 중 보이는 20줄)과 놓을 칸
    const shown = move ? move.board.subarray(move.board.length - PUZZLE_CELLS) : doc.cells;
    const ghost = new Set(
      (move?.cells ?? []).map(([x, y]) => (y - (move ? move.board.length / WIDTH - VISIBLE_ROWS : 0)) * WIDTH + x)
    );
    tiles.forEach((tile, i) => {
      const pressed = String(Boolean(shown[i]));
      if (tile.getAttribute("aria-pressed") !== pressed) tile.setAttribute("aria-pressed", pressed);
      if (ghost.has(i)) tile.dataset.ghost = "1";
      else delete tile.dataset.ghost;
      if (stamp?.includes(i)) tile.dataset.stamp = eraseStamp ? "erase" : "place";
      else delete tile.dataset.stamp;
    });
    board.classList.toggle("is-viewing", Boolean(move));
  };
  const layoutBoard = () => {
    const rows = String(displayHeight());
    if (board.dataset.rows === rows && board.childElementCount) return;
    board.dataset.rows = rows;
    board.replaceChildren(...tiles.slice(firstVisible()));
    if (focusIndex < firstVisible()) focusIndex = PUZZLE_CELLS - WIDTH;
    tiles.forEach((tile, i) => (tile.tabIndex = i === focusIndex ? 0 : -1));
  };

  /** 판 전체를 바꾸는 편집(밀기·뒤집기·지우기) — 되돌리기에 남긴다 */
  const edit = make => {
    const next = make();
    if (next.every((v, i) => v === doc.cells[i])) return;
    doc.history.record(snapshot());
    doc.cells = next;
    changed();
  };

  // ---- 판 도구 ----
  const undo = iconButton({ icon: "undo", label: t("되돌리기"), id: "puzzle-undo" });
  const redo = iconButton({ icon: "redo", label: t("다시 실행"), id: "puzzle-redo" });
  const shifts = /** @type {const} */ ([
    ["arrow-up", t("판을 위로 밀기"), 0, -1],
    ["arrow-down", t("판을 아래로 밀기"), 0, 1],
    ["arrow-left", t("판을 왼쪽으로 밀기"), -1, 0],
    ["arrow-right", t("판을 오른쪽으로 밀기"), 1, 0],
  ]).map(([icon, label, dx, dy]) =>
    iconButton({
      icon,
      label,
      "data-shift": `${dx},${dy}`,
      onClick: () => {
        const filled = board => board.reduce((n, v) => n + (v ? 1 : 0), 0);
        const before = filled(doc.cells);
        edit(() => shiftCells(doc.cells, dx, dy));
        // 밖으로 나간 칸은 지워진다 — 조용히 사라지지 않게 알린다(퍼즐 다시 보기 P7). 일부러 바닥 줄을 지울 때도 쓴다
        const lost = before - filled(doc.cells);
        if (lost > 0)
          notice.textContent = t("칸 {n}개가 판 밖으로 나가 지워졌어요. 되돌리기로 돌아갈 수 있어요.", { n: lost });
      },
    })
  );
  // 판과 함께 피스 순서·처음 홀드 피스도 뒤집는다(S와 Z, J와 L을 서로 바꿈) — 되돌리기 한 번으로 함께 돌아간다
  const mirror = iconButton({
    icon: "mirror",
    label: t("좌우 뒤집기 (피스도 S와 Z, J와 L을 바꿔요)"),
    onClick: () => {
      const next = mirrorCells(doc.cells);
      const nextPieces = mirrorPieces(doc.pieces);
      const nextHold = mirrorPieces(doc.settings.holdStart);
      if (next.every((v, i) => v === doc.cells[i]) && nextPieces === doc.pieces && nextHold === doc.settings.holdStart)
        return;
      doc.history.record(snapshot());
      doc.cells = next;
      doc.pieces = nextPieces;
      doc.settings = { ...doc.settings, holdStart: nextHold };
      changed();
    },
  });
  const clear = confirmButton({
    label: t("판 지우기"),
    confirmLabel: t("정말 지우기"),
    size: "s",
    id: "puzzle-clear",
    onConfirm: () => edit(() => new Uint8Array(PUZZLE_CELLS)),
  });

  // ---- 피스 도장(퍼즐 다시 보기 P9): 칠하기 도구 "피스"일 때 누른 칸에 고른 피스 모양을 찍는다 ----
  /** @type {import("../../core/pieces.js").PieceType} */
  let stampType = "T";
  let stampRot = 0;
  /** 미리보기 자리(올리거나 포커스한 칸) */
  let stampAt = /** @type {number | null} */ (null);
  const stampPick = dropdown({
    id: "puzzle-stamp",
    label: t("도장 피스"),
    value: stampType,
    options: PIECE_TYPES.map(piece => ({ value: piece, label: piece })),
    onChange: v => {
      stampType = /** @type {any} */ (v);
      stampRot = 0;
      paintTiles();
    },
  });
  const rotateStamp = () => {
    stampRot = (stampRot + 1) % 4;
    paintTiles();
  };
  const stampRotate = iconButton({
    icon: "rotate-cw",
    label: t("도장 돌리기 (R)"),
    "aria-keyshortcuts": "R",
    onClick: rotateStamp,
  });
  const stampOptions = editorContext(
    el(
      "div",
      { class: "puzzle-editor-row" },
      el("span", { class: "puzzle-editor-label", text: t("도장 피스") }),
      el("span", { class: "puzzle-editor-stamp" }, stampPick, stampRotate)
    ),
    t("도장을 고르면 피스 모양을 찍을 수 있어요.")
  );
  const doStamp = index => {
    const at = stampIndices(stampType, stampRot, index, firstVisible() / WIDTH);
    if (!at) {
      notice.textContent = t("판 밖으로 나가 찍을 수 없어요. 다른 칸이나 방향을 골라 보세요.");
      return;
    }
    doc.history.record(snapshot());
    doc.cells = stampCells(doc.cells, at);
    changed();
    if (!doc.cells[at[0]]) notice.textContent = t("도장으로 {n}칸을 지웠어요.", { n: at.length });
  };
  const tools = segmented({
    id: "puzzle-tool",
    label: t("칠하기 도구"),
    options: [
      ["cell", t("칸")],
      ["row", t("한 줄")],
      ["garbage", t("구멍 줄")],
      ["piece", t("도장")],
    ],
    value: doc.tool,
    onChange: v => {
      doc.tool = /** @type {Tool} */ (v);
      setSegmented(tools, v);
      refresh();
    },
  });
  const heights = segmented({
    id: "puzzle-height",
    label: t("보이는 높이"),
    options: EDIT_HEIGHTS.map(h => [String(h), t("{n}줄", { n: h })]),
    value: String(doc.height),
    onChange: v => {
      if (Number(v) < usedHeight(doc.cells)) return;
      doc.height = Number(v);
      layoutBoard();
      refresh();
    },
  });
  // 시작 틀은 고르면 바로 적용하는 메뉴: 적용한 뒤에는 "시작 틀 고르기"로 돌아가 같은 틀도 다시 고를 수 있다
  const makeTemplates = () =>
    dropdown({
      id: "puzzle-template",
      label: t("시작 틀"),
      value: "",
      options: [
        { value: "", label: t("시작 틀 고르기") },
        { value: "empty", label: t("빈 판") },
        { value: "t-slot", label: t("T 자리") },
        { value: "well", label: t("4줄 우물") },
        { value: "tsd", label: t("T스핀 더블 자리") },
        { value: "tst", label: t("T스핀 트리플 자리") },
        ...COPYABLE_STAGES.map(p => ({
          value: `stage-${p.number}`,
          label: t("퍼즐 {n}단계 복사 · {kind}", {
            n: p.number,
            kind: goalLabel(template(`stage-${p.number}`)?.goal ?? { kind: "pc" }),
          }),
        })),
      ],
      onChange: id => {
        const start = id ? template(id) : null;
        if (!start) return;
        doc.history.record(snapshot());
        doc.cells = start.cells;
        doc.pieces = start.pieces;
        doc.settings = { ...doc.settings, goal: start.goal };
        doc.selected = null;
        doc.height = fitHeight(doc.cells);
        layoutBoard();
        changed();
        const fresh = makeTemplates();
        templates.replaceWith(fresh);
        templates = fresh;
        fresh.focus();
      },
    });
  let templates = makeTemplates();

  const toolHint = {
    cell: t("누른 칸을 채우거나 지워요."),
    row: t("누른 줄 전체를 채우거나 지워요."),
    garbage: t("누른 열만 빈 쓰레기 줄을 만들어요. 아래위로 끌면 같은 열에 구멍이 이어져요."),
  };
  const hint = el("p", { class: "field-help puzzle-editor-hint" });

  // ---- 칠하기: 누른 칸에서 시작해 끌고 가는 칸마다. 한 번 끌기 = 되돌리기 한 번 ----
  /** @type {null | { value: 0 | 1, before: Snapshot, changed: boolean, col: number, last: number }} */
  let stroke = null;
  const paintAt = index => {
    if (!stroke || index === stroke.last || doc.tool === "piece") return;
    stroke.last = index;
    // 구멍 줄은 처음 누른 열을 구멍으로 둔다(아래위로 끌면 같은 열에 구멍이 이어진다)
    const at = doc.tool === "garbage" ? index - (index % WIDTH) + stroke.col : index;
    if (applyTool(doc.cells, doc.tool, at, stroke.value)) {
      if (!stroke.changed) {
        onStrokeStart();
      }
      stroke.changed = true;
      paintTiles();
    }
  };
  const endStroke = () => {
    if (!stroke) return;
    const { changed: painted, before } = stroke;
    stroke = null;
    if (painted) {
      doc.history.record(before);
      changed();
    }
  };
  const cellAt = target => /** @type {HTMLElement | null} */ (target?.closest?.("[data-cell]"));
  /** @param {number} index @param {Exclude<Tool, "piece">} paintTool */
  const startStroke = (index, paintTool) => {
    stroke = {
      value: strokeValue(doc.cells, paintTool, index),
      before: snapshot(),
      changed: false,
      col: index % WIDTH,
      last: -1,
    };
    paintAt(index);
  };
  const dragPaint = toggle({
    id: "puzzle-drag-paint",
    onChange: on => board.classList.toggle("is-touch-painting", on),
  });
  board.addEventListener("pointerdown", event => {
    const cell = cellAt(event.target);
    if (!cell || event.button > 0) return;
    // 터치는 탭이 끝난 다음에만 편집한다. 끌어 칠하기를 켜면 바로 붓질을 시작한다.
    if (event.pointerType === "touch" && (solutionView.step !== null || !dragPaint.checked)) return;
    event.preventDefault();
    // 풀이를 보는 중에 판을 누르면 편집으로 돌아온다
    if (solutionView.step !== null) {
      solutionView.close();
      return;
    }
    const index = Number(cell.dataset.cell);
    cell.focus({ preventScroll: true });
    if (doc.tool === "piece") return doStamp(index);
    board.setPointerCapture(event.pointerId);
    startStroke(index, doc.tool);
  });
  board.addEventListener("pointermove", event => {
    const cell = cellAt(document.elementFromPoint(event.clientX, event.clientY));
    if (doc.tool === "piece") {
      const at = cell && board.contains(cell) ? Number(cell.dataset.cell) : null;
      if (at !== stampAt) {
        stampAt = at;
        paintTiles();
      }
      return;
    }
    if (!stroke) return;
    if (cell && board.contains(cell)) paintAt(Number(cell.dataset.cell));
  });
  board.addEventListener("pointerleave", () => {
    if (stampAt === null || board.contains(document.activeElement)) return;
    stampAt = null;
    paintTiles();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) board.addEventListener(type, endStroke);
  // 키보드·터치 탭은 칸 하나에 도구를 한 번 적용한다.
  board.addEventListener("click", event => {
    const cell = cellAt(event.target);
    if (!cell) return;
    if (solutionView.step !== null) return solutionView.close();
    const touchTap = event instanceof PointerEvent && event.pointerType === "touch";
    if (event.detail > 0 && (!touchTap || dragPaint.checked)) return;
    const index = Number(cell.dataset.cell);
    if (doc.tool === "piece") return doStamp(index);
    startStroke(index, doc.tool);
    endStroke();
  });
  board.addEventListener("focusin", event => {
    const cell = cellAt(event.target);
    if (!cell) return;
    focusIndex = Number(cell.dataset.cell);
    for (const tile of tiles) tile.tabIndex = tile === cell ? 0 : -1;
    if (doc.tool === "piece") {
      stampAt = focusIndex;
      paintTiles();
    }
  });
  board.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const cell = cellAt(event.target);
    const offset = { ArrowUp: -WIDTH, ArrowDown: WIDTH, ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!cell || offset === undefined) return;
    event.preventDefault();
    const index = Number(cell.dataset.cell);
    const column = (index % WIDTH) + (Math.abs(offset) === 1 ? offset : 0);
    const next = index + offset;
    if (column >= 0 && column < WIDTH && next >= firstVisible() && next < PUZZLE_CELLS) tiles[next].focus();
  });

  /** 도장 도구에서 글자 키로 모양을 고르고 R로 돌린다. 처리했으면 true @param {KeyboardEvent} event */
  const stampKey = event => {
    if (doc.tool !== "piece" || event.altKey) return false;
    // 한글 배열에서는 영문 글자 대신 물리 키 위치를 사용한다.
    const key = /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : event.code.replace(/^Key/, "");
    if (key === "R") {
      event.preventDefault();
      rotateStamp();
      return true;
    }
    const piece = PIECE_TYPES.find(type => type === key);
    if (!piece) return false;
    event.preventDefault();
    stampPick.setValue(piece);
    return true;
  };

  /** 판 탭의 내용 @param {HTMLElement} preview 판과 풀이 단계 줄 */
  const section = preview =>
    el(
      "section",
      { class: "puzzle-editor-canvas", "data-pane": "board", "aria-label": t("판") },
      el(
        "div",
        { class: "puzzle-editor-row puzzle-editor-paint" },
        el("span", { class: "puzzle-editor-label", text: t("칠하기") }),
        tools
      ),
      stampOptions.root,
      el(
        "div",
        { class: "puzzle-editor-row" },
        el("span", { class: "puzzle-editor-label", text: t("보이는 높이") }),
        heights
      ),
      hint,
      el("label", { class: "puzzle-touch-paint" }, dragPaint, t("끌어서 칠하기")),
      preview,
      el(
        "div",
        { class: "puzzle-editor-tools", role: "toolbar", "aria-label": t("판 도구") },
        undo,
        redo,
        ...shifts,
        mirror,
        clear
      )
    );

  /** 도구 줄·높이·안내·도장의 상태를 편집 내용에 맞춘다 */
  const sync = () => {
    undo.disabled = !doc.history.canUndo();
    redo.disabled = !doc.history.canRedo();
    clear.disabled = !doc.cells.some(Boolean);
    const used = usedHeight(doc.cells);
    for (const b of heights.querySelectorAll("button")) {
      /** @type {HTMLButtonElement} */ (b).disabled = Number(/** @type {HTMLElement} */ (b).dataset.value) < used;
    }
    setSegmented(heights, String(doc.height));
    hint.textContent =
      doc.tool === "piece"
        ? t("눌러 찍고, 네 칸이 찬 곳은 눌러 지워요. I J L O S T Z로 모양을 바꾸고 R로 돌려요.")
        : toolHint[doc.tool];
    stampPick.disabled = doc.tool !== "piece";
    stampRotate.disabled = doc.tool !== "piece";
    stampOptions.show(doc.tool === "piece");
  };

  return {
    element: board,
    tiles,
    undo,
    redo,
    /** 시작 틀 메뉴(고를 때마다 새 것으로 갈아 끼운다) */
    get templates() {
      return templates;
    },
    layout: layoutBoard,
    paint: paintTiles,
    /** 칠하는 중인가 */
    painting: () => Boolean(stroke),
    /** 키보드로 들어올 칸에 포커스 */
    focusTile: () => tiles[focusIndex].focus({ preventScroll: true }),
    stampKey,
    section,
    sync,
  };
};
