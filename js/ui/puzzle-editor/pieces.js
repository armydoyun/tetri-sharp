// 퍼즐 편집기 "피스": 피스 추가, 순서 줄(고르기·옮기기·빼기), 글자 키와 붙여 넣기.
import { PIECE_TYPES } from "../../core/pieces.js";
import { t } from "../../i18n/index.js";
import { MAX_PUZZLE_PIECES } from "../../modes/custom-puzzle.js";
import { insertPiece, insertPieces, movePiece, removePiece } from "../../modes/puzzle-edit.js";
import { el } from "../dom.js";
import { button, iconButton } from "../components.js";

/**
 * @param {{
 *   doc: import("./model.js").EditorDoc,
 *   notice: HTMLElement,
 *   snapshot: () => import("./model.js").Snapshot,
 *   changed: () => void,
 *   refresh: () => void,
 * }} context
 */
export const createEditorPieces = ({ doc, notice, snapshot, changed, refresh }) => {
  // ---- 피스 순서 ----
  const sequence = el("div", { class: "puzzle-editor-sequence", role: "group", "aria-label": t("피스 순서") });
  const count = el("output", { class: "puzzle-editor-count num", "aria-live": "polite" });
  const add = PIECE_TYPES.map(piece =>
    button({
      label: piece,
      icon: /** @type {any} */ (`piece-${piece}`),
      size: "s",
      class: "puzzle-piece-add",
      "data-piece": piece,
      "aria-label": t("{piece} 넣기", { piece }),
      title: t("{piece} 넣기", { piece }),
    })
  );
  const moveBack = iconButton({
    icon: "arrow-left",
    label: t("고른 피스를 앞으로"),
    "aria-keyshortcuts": "Shift+ArrowLeft Alt+ArrowLeft",
  });
  const moveForward = iconButton({
    icon: "arrow-right",
    label: t("고른 피스를 뒤로"),
    "aria-keyshortcuts": "Shift+ArrowRight Alt+ArrowRight",
  });
  const remove = button({ label: t("빼기"), size: "s", id: "puzzle-piece-remove" });
  const sequenceActions = el("span", { class: "puzzle-editor-seq-actions" }, moveBack, moveForward, remove);

  let renderedSequence = "";
  const renderSequence = () => {
    const key = `${doc.pieces}/${doc.selected}`;
    if (key === renderedSequence) return;
    renderedSequence = key;
    const focused = sequence.contains(document.activeElement)
      ? Number(/** @type {HTMLElement} */ (document.activeElement).dataset.at)
      : null;
    const chips = [...doc.pieces].map((piece, i) => {
      const chip = button({
        label: `${String(i + 1).padStart(2, "0")} ${piece}`,
        size: "s",
        variant: "ghost",
        class: "puzzle-seq-chip num",
        "data-at": String(i),
        "aria-pressed": String(doc.selected === i),
        "aria-label": t("{n}번째 {piece}", { n: i + 1, piece }),
      });
      chip.addEventListener("click", () => {
        doc.selected = doc.selected === i ? null : i;
        refresh();
      });
      return chip;
    });
    sequence.replaceChildren(
      ...(chips.length ? chips : [el("span", { class: "puzzle-editor-empty", text: t("피스를 추가하세요") })])
    );
    // 칩에 포커스가 있었으면 고른 칩(옮긴 피스를 따라간다), 없으면 같은 자리 칩으로
    if (focused !== null) {
      const target = chips[Math.min(doc.selected ?? focused, chips.length - 1)];
      if (target) target.focus();
      else add[0].focus();
    }
  };

  /** 피스 순서 편집 */
  const editPieces = result => {
    if (result.pieces === doc.pieces && result.at === doc.selected) return;
    if (result.pieces !== doc.pieces) doc.history.record(snapshot());
    doc.pieces = result.pieces;
    doc.selected = result.at;
    changed();
  };
  // ---- 피스 순서 조작 ----
  for (const piece of add)
    piece.addEventListener("click", () => {
      editPieces(insertPiece(doc.pieces, doc.selected, /** @type {string} */ (piece.dataset.piece)));
      if (piece.disabled) remove.focus();
    });
  remove.addEventListener("click", () => {
    editPieces(removePiece(doc.pieces, doc.selected));
    if (remove.disabled) add[0].focus();
  });
  // 글자 키로 넣기·순서 글자 붙여 넣기(퍼즐 다시 보기 P5): 피스 칸(순서·버튼)에 포커스가 있을 때 I J L O S T Z,
  // 붙여 넣기는 글자 입력 칸 밖이면 어디서나. 여러 글자도 되돌리기 한 번
  const pieceKeys = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || !/^[ijlostz]$/i.test(event.key)) return;
    event.preventDefault();
    editPieces(insertPiece(doc.pieces, doc.selected, event.key.toUpperCase()));
  };
  sequence.addEventListener("keydown", pieceKeys);
  for (const piece of add) piece.addEventListener("keydown", pieceKeys);
  const pastePieces = (/** @type {ClipboardEvent} */ event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target instanceof HTMLInputElement && target.type !== "checkbox") return;
    const text = event.clipboardData?.getData("text") ?? "";
    if (!text.trim()) return;
    event.preventDefault();
    const result = insertPieces(doc.pieces, doc.selected, text.trim());
    if (!result.added) {
      notice.textContent = t("피스 글자(I J L O S T Z)만 붙여 넣을 수 있어요.");
      return;
    }
    editPieces(result);
    notice.textContent = t("피스 {n}개를 넣었어요.", { n: result.added });
  };
  moveBack.addEventListener(
    "click",
    () => doc.selected !== null && editPieces(movePiece(doc.pieces, doc.selected, -1))
  );
  moveForward.addEventListener(
    "click",
    () => doc.selected !== null && editPieces(movePiece(doc.pieces, doc.selected, 1))
  );
  sequence.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const at = Number(/** @type {HTMLElement} */ (event.target).dataset.at);
    if (Number.isNaN(at)) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      editPieces(removePiece(doc.pieces, at));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const offset = event.key === "ArrowLeft" ? -1 : 1;
      const next = /** @type {HTMLElement | undefined} */ (sequence.children[at + offset]);
      next?.focus();
    }
  });

  /** 편집기 어디에서든 Shift(또는 Alt)+좌우 화살표로 고른(포커스한) 피스를 옮긴다 @param {KeyboardEvent} event */
  const moveKey = event => {
    const target = /** @type {HTMLElement} */ (event.target);
    // 브라우저가 Alt+화살표를 탐색 키로 잡는 경우에는 Shift+화살표를 쓴다.
    if (event.shiftKey === event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const at = target.matches(".puzzle-seq-chip") ? Number(target.dataset.at) : doc.selected;
    if (at === null) return;
    event.preventDefault();
    editPieces(movePiece(doc.pieces, at, event.key === "ArrowLeft" ? -1 : 1));
  };

  const queue = el(
    "div",
    { class: "puzzle-editor-queue" },
    el(
      "div",
      { class: "puzzle-editor-palette" },
      el("span", { class: "puzzle-editor-label", text: t("피스 추가") }),
      el(
        "div",
        {
          class: "puzzle-editor-pieces",
          role: "group",
          "aria-label": t("피스 추가 (최대 {n}개)", { n: MAX_PUZZLE_PIECES }),
        },
        ...add
      )
    ),
    el(
      "div",
      { class: "puzzle-editor-seq-head" },
      el("span", { class: "puzzle-editor-label", text: t("피스 순서") }),
      count,
      sequenceActions
    ),
    sequence
  );
  const help = el(
    "p",
    { class: "field-help" },
    t(
      '고른 피스 뒤에 넣어요. Shift+좌우 화살표로 옮기고, 순서 칸에서 Delete로 빼요. 글자 키(I J L O S T Z)로 넣거나 "TSZ"처럼 붙여 넣을 수 있어요.'
    )
  );

  /** 순서 줄·개수·버튼 상태를 편집 내용에 맞춘다 */
  const sync = () => {
    renderSequence();
    count.textContent = `${doc.pieces.length} / ${MAX_PUZZLE_PIECES}`;
    for (const piece of add) piece.disabled = doc.pieces.length >= MAX_PUZZLE_PIECES;
    remove.disabled = doc.pieces.length === 0;
    moveBack.disabled = doc.selected === null || doc.selected === 0;
    moveForward.disabled = doc.selected === null || doc.selected === doc.pieces.length - 1;
  };

  return { nodes: [queue, help], paste: pastePieces, moveKey, sync };
};
