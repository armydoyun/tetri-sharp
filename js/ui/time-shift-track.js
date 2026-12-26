// 시간차의 두 플레이 순서표. 정보 칸에 [기록·과거 | 두 번째·현재] 두 줄로 턴마다 블록을 보여 준다.
//  - 첫 번째 플레이: 지금 기록하는 블록과, 되감은 뒤에 내가 놓을 두 번째 순서를 함께 보여 준다(계획을 세울 수 있게).
//  - 두 번째 플레이: 과거 블록은 기록한 회전과 열(점선 윤곽, 보드의 예상 착지와 같은 표시)로, 현재 블록은 채운 모양으로.
// 지난 턴은 흐리게, 이번 턴은 강조한다. 표시만 하고 누를 수 있는 것은 없다.
import { t } from "../i18n/index.js";
import srs from "../rules/rotation/srs.js";
import { el } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";
const UNIT = 6;

/** 블록 하나를 작은 SVG로. 회전한 모양을 왼쪽 위에 붙여 그린다. */
const pieceSvg = (type, rot, past) => {
  const cells = srs.cells(type, rot);
  const minX = Math.min(...cells.map(([x]) => x));
  const minY = Math.min(...cells.map(([, y]) => y));
  const width = Math.max(...cells.map(([x]) => x)) - minX + 1;
  const height = Math.max(...cells.map(([, y]) => y)) - minY + 1;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${width * UNIT} ${height * UNIT}`);
  svg.setAttribute("width", String(width * UNIT));
  svg.setAttribute("height", String(height * UNIT));
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("time-shift-piece", `is-${type.toLowerCase()}`);
  if (past) svg.classList.add("is-past");
  for (const [x, y] of cells) {
    const rect = document.createElementNS(SVG, "rect");
    rect.setAttribute("x", String((x - minX) * UNIT + 0.5));
    rect.setAttribute("y", String((y - minY) * UNIT + 0.5));
    rect.setAttribute("width", String(UNIT - 1));
    rect.setAttribute("height", String(UNIT - 1));
    svg.append(rect);
  }
  return svg;
};

/** 기록한 자세에서 블록이 차지하는 가장 왼쪽 열(1부터) */
const leftColumn = move => move.x + Math.min(...srs.cells(move.type, move.rot).map(([x]) => x)) + 1;

/** @param {HTMLElement} root */
export const createTimeShiftTrack = root => {
  let shown = "";
  return {
    /** @param {any} mode @param {any} state 게임 상태(없으면 비운다) @returns {boolean} 다시 그렸는가 */
    update(mode, state) {
      if (!mode?.timeShift || !state?.timeShift) {
        const had = Boolean(shown);
        if (had) root.replaceChildren();
        shown = "";
        return had;
      }
      const stage = mode.timeShift;
      const { turns, moves } = state.timeShift;
      const placed = state.stats.pieces;
      const echo = Boolean(mode.past);
      const key = `${stage.id}:${stage.version}:${echo}:${turns}:${placed}:${moves.length}`;
      if (key === shown) return false;
      shown = key;

      const state_ = index => (index < placed ? "is-done" : index === placed && !state.over ? "is-now" : "");
      const cell = (label, piece, extra = "", note = "") =>
        el(
          "span",
          { class: `time-shift-cell ${extra}`.trim(), role: "img", "aria-label": label },
          piece,
          el("small", { class: "num", text: note })
        );
      const row = (title, cells) =>
        el("div", { class: "time-shift-row" }, el("span", { class: "time-shift-label", text: title }), ...cells);

      const first = Array.from({ length: turns }, (_, i) => {
        if (echo) {
          const move = mode.past[i];
          const column = leftColumn(move);
          return cell(
            t("{n}번째 과거 블록 · {column}열", { n: i + 1, column }),
            pieceSvg(move.type, move.rot, true),
            state_(i),
            String(column)
          );
        }
        const move = moves[i];
        const type = stage.recording[i];
        return cell(
          move
            ? t("{n}번째 기록 · {column}열", { n: i + 1, column: leftColumn(move) })
            : t("{n}번째 기록", { n: i + 1 }),
          pieceSvg(type, move?.rot ?? 0, Boolean(move)),
          state_(i),
          move ? String(leftColumn(move)) : ""
        );
      });
      const second = Array.from({ length: turns }, (_, i) =>
        cell(
          t("두 번째 플레이 {n}번째 블록", { n: i + 1 }),
          pieceSvg(stage.playing[i], 0, false),
          echo ? state_(i) : "is-later"
        )
      );
      // 지금 플레이와 진행 수. 좁은 세로 화면에서는 진행 수 칸 대신 이 줄을 쓴다(css/time-shift.css)
      const progress = mode.hudLines(state);
      root.replaceChildren(
        el("p", { class: "time-shift-phase num", text: `${progress.label} · ${progress.value}` }),
        row(echo ? t("과거") : t("첫 번째"), first),
        row(echo ? t("현재") : t("두 번째"), second)
      );
      return true;
    },
  };
};
