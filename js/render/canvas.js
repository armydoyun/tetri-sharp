// 렌더러. 엔진 상태를 읽어서 그리기만 한다(상태를 바꾸지 않는다).
// 한 캔버스에 [홀드 | 보드 | 넥스트]를 나란히 그린다. 보드 위로 2줄 여유를 둬서 막 생성된 피스가 보이게 한다.
// 모습은 게임 테마(./themes.js)가 정한다. 접근성 설정(색각 친화 색, 효과 줄임/끄기)은 테마 위에 덮인다.
import { VISIBLE_ROWS, WIDTH as COLS, createBoard, get } from "../core/board.js";
import { t } from "../i18n/index.js";
import { CELL_ID } from "../core/pieces.js";
import { VISIBLE_TOP } from "../core/engine.js";
import { createEffects } from "./effects.js";
import { createSlide } from "./motion.js";
import { boxOrigin, drawMark, findTheme, paletteFor } from "./themes.js";
import { VANISH_END, vanishAlpha } from "./vanish.js";
import { createBoardGrid } from "./board-grid.js";
import { accentEnabled, createGameplayAccents } from "./gameplay-accents.js";
import { drawDangerLine, drawFoldingBar, drawKickLine } from "./situation-effects.js";
import {
  accentInk,
  drawCombo,
  drawPerfectAccent,
  drawPieceAccent,
  drawSlotAccent,
  drawSpinAccent,
} from "./motion-accents.js";

const MARGIN_TOP = 2; // 보드 위 여유 줄
const ROWS = VISIBLE_ROWS + MARGIN_TOP;
const CSS_CELL = 28;
const DANGER_ROWS = 3;

/**
 * @typedef {{ theme: string, effects: "full" | "reduced" | "off", clearEffectLength?: number, palette: "theme" | "contrast" | "custom", pattern?: "on" | "off", ghost?: string, grid?: "on" | "off", colors?: Record<string, string>, gameplayEffects?: Partial<Record<import("./gameplay-accents.js").Accent, boolean>> }} Visual
 * @param {HTMLCanvasElement} canvas
 * @param {{ getVisual: () => Visual, compact?: boolean }} options
 */
export const createRenderer = (canvas, { getVisual, compact = false }) => {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const effects = createEffects();
  const accents = createGameplayAccents();
  const slide = createSlide();
  const emptyBoard = createBoard();
  const labels = compact ? null : document.createElement("canvas");
  const labelCtx = labels?.getContext("2d");

  // 좁은 화면(휴대폰 세로)이면 홀드·넥스트 칸을 줄인다. 휴대폰 가로는 넓은 배치(css/stage-landscape.css와 같은 조건)
  const narrow = window.matchMedia(
    "(max-width: 720px) and (not ((orientation: landscape) and (max-height: 520px) and (pointer: coarse)))"
  );
  // 휴대폰 가로(낮은 화면): 배치는 넓은 쪽이지만 보드가 작아 이름표도 좁은 화면처럼 키운다(2차 평가 U41)
  const lowLandscape = window.matchMedia("(orientation: landscape) and (max-height: 520px) and (pointer: coarse)");
  let cell = 0;
  let side = 0;
  /** @type {ReturnType<typeof createBoardGrid>} */
  let drawGrid;
  /**
   * devicePixelRatio를 반영해 캔버스 해상도를 정하고 셀 크기를 정수로 맞춘다(번짐 방지).
   * 넓은 화면에서 캔버스가 기본 셀(28px)보다 크게 보이면 보이는 크기에 맞춰 그린다 — 늘려 보이면 흐려진다.
   */
  const fit = () => {
    const dpr = window.devicePixelRatio || 1;
    const nextSide = compact ? 0 : narrow.matches ? 2 : 5;
    const shown = compact ? 0 : canvas.clientWidth / (COLS + nextSide * 2);
    const next = Math.max(8, Math.round((compact ? 14 : Math.max(CSS_CELL, shown)) * dpr));
    if (next === cell && nextSide === side) return false;
    cell = next;
    side = nextSide;
    const cols = COLS + side * 2;
    canvas.width = cols * cell;
    canvas.height = ROWS * cell;
    canvas.style.aspectRatio = `${cols} / ${ROWS}`;
    if (labels) {
      labels.width = canvas.width;
      labels.height = 2 * cell;
      labelCtx.textBaseline = "top";
    }
    drawGrid = createBoardGrid(side * cell, MARGIN_TOP * cell, COLS, VISIBLE_ROWS, cell);
    return true;
  };

  /** 미리보기 상자(4×2칸) 가운데에 피스를 그린다. */
  const preview = (theme, palette, game, type, left, top, size, dim = false) => {
    const shape = game.shapeOf(type, 0);
    const { ox, oy } = boxOrigin(shape, left, top, size);
    ctx.globalAlpha = dim ? 0.35 : 1;
    for (const [x, y] of shape) {
      theme.block(ctx, ox + x * size, oy + y * size, size, palette[CELL_ID[type]]);
      if (pattern) drawMark(ctx, ox + x * size, oy + y * size, size, CELL_ID[type], palette[CELL_ID[type]]);
    }
    ctx.globalAlpha = 1;
  };

  /** 이번 그리기에서 블록 무늬를 그릴지(접근성 설정) */
  let pattern = false;

  const previousCells = new Uint8Array(emptyBoard.cells.length);
  const emptyQueue = [];
  let previous = [];
  let invalidated = true;
  let animating = false;
  let echoDrop = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  // 과거 블록은 이 모드의 핵심 장면이라 하드 드롭(즉시)과 구분되게 천천히 떨어뜨린다.
  const echoDuration = 300;
  /** 과거 블록이 다 떨어진 뒤 줄 삭제·착지 효과를 낸다(현재 블록 고정과 같은 효과) */
  const settleEcho = (event, now, visual) =>
    effects.add(
      [
        {
          type: "lock",
          piece: event.piece,
          cells: event.cells,
          rows: event.rows,
          lines: event.lines,
          clearedCells: event.clearedCells,
        },
      ],
      visual.effects,
      now,
      findTheme(visual.theme).motion
    );

  /**
   * @param {ReturnType<typeof import("../core/engine.js").createGame> | null} game  null이면 빈 보드만
   * @param {number} [now]
   * @param {boolean} [reveal] 사라진 블록도 모두 보인다(리플레이)
   */
  const draw = (game, now = performance.now(), reveal = false) => {
    const resized = fit();
    const visual = getVisual();
    const state = game?.state;
    if (
      echoDrop &&
      (!state?.timeShift ||
        state.stats.pieces !== echoDrop.event.turn ||
        now - echoDrop.at >= echoDuration ||
        visual.effects !== "full" ||
        reducedMotion.matches)
    ) {
      if (state?.timeShift && state.stats.pieces === echoDrop.event.turn) settleEcho(echoDrop.event, now, visual);
      echoDrop = null;
    }
    const board = echoDrop?.event.beforeEcho ?? state?.board ?? emptyBoard;
    const active = state?.active;
    const hold = state?.hold;
    const holdUsed = state?.holdUsed;
    const queue = state?.queue ?? emptyQueue;
    const pending = Math.min(VISIBLE_ROWS, state?.garbage?.pending ?? 0);
    const hintCells =
      state?.downstack?.hintCells ??
      state?.buildLesson?.hintCells ??
      state?.puzzle?.hintCells ??
      state?.finesseTarget ??
      state?.timeShift?.preview?.cells;
    const lockTimer = active ? state.lock.timer : 0;
    // 퍼즐은 남은 피스만(움직이는 피스·홀드 칸 제외), 규칙의 미리보기 개수까지
    const shown = state?.puzzle
      ? Math.min(
          game?.rules.previewCount ?? 5,
          Math.max(0, state.puzzle.need - state.puzzle.placed - 1 - (state.hold ? 1 : 0))
        )
      : state?.timeShift
        ? Math.min(game.rules.previewCount, Math.max(0, state.timeShift.turns - state.stats.pieces - (active ? 1 : 0)))
        : game?.rules.previewCount;

    // 같은 엔진 프레임이라도 힌트나 화면 설정이 바뀔 수 있고, 반대로 프레임이 흘러도 보드는 그대로일 수 있다.
    const view = [
      game,
      visual,
      active?.type,
      active?.x,
      active?.y,
      active?.rot,
      state?.pieceId,
      state?.combo,
      lockTimer,
      hold,
      holdUsed,
      pending,
      hintCells,
      shown,
      state?.limitRows,
      state?.burst?.left > 0,
      state?.over,
      reveal,
    ];
    // 사라지는 블록: 판이 끝나기 전에만 숨긴다. 마지막으로 고정한 칸이 다 사라질 때까지는 프레임마다 다시 그린다
    const vanish = state?.vanish && !state.over && !reveal ? state.vanish.lockedAt : null;
    if (vanish) view.push(Math.min(state.frame, Math.max(...vanish) + VANISH_END));
    if (!compact) for (const type of queue) view.push(type);
    if (
      !resized &&
      !invalidated &&
      !animating &&
      !effects.active &&
      view.length === previous.length &&
      view.every((value, index) => value === previous[index]) &&
      board.cells.every((value, index) => value === previousCells[index])
    )
      return;

    const redrawLabels = resized || invalidated || game !== previous[0];
    previous = view;
    previousCells.set(board.cells);
    invalidated = false;

    const theme = findTheme(visual.theme);
    const palette = paletteFor(visual, theme);
    const effectLevel = compact ? "off" : visual.effects;
    const motion = effectLevel === "full";
    const bx = side * cell;
    const by = MARGIN_TOP * cell;
    const toY = y => by + (y - VISIBLE_TOP) * cell;
    // 쌓인 높이가 드러나는 것(위험선·킥이 닿은 면·지워진 칸의 색·고스트)은 숨기는 동안 그리지 않는다
    const still = !motion || reducedMotion.matches;
    const dangerous =
      game &&
      !vanish &&
      motion &&
      accentEnabled(visual, "danger") &&
      board.cells
        .subarray(0, (VISIBLE_TOP + DANGER_ROWS) * board.width)
        // 우물 바깥의 벽(콤보 레이스)은 쌓인 것이 아니다
        .some((v, i) => v && (!state.well || (i % board.width >= state.well[0] && i % board.width <= state.well[1])));
    const feedback = game && motion ? accents.frame(now, visual, theme, dangerous) : null;
    const ink = accentInk(theme);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    effects.prune(now, effectLevel, visual.clearEffectLength);
    animating = Boolean(echoDrop) || effects.active || Boolean(feedback?.animating);
    pattern = visual.pattern === "on";
    drawGrid(ctx, theme, visual.grid !== "off");
    effects.drawDrops(ctx, { bx, by, cell, toY }, now, theme.board.ink);
    const drawBlock = (x, y, size, value) => {
      theme.block(ctx, x, y, size, palette[value]);
      if (pattern) drawMark(ctx, x, y, size, value, palette[value]);
    };
    // 이전 줄의 잔상 뒤에 현재 보드를 그려 이미 내려온 블록을 가리지 않는다.
    if (!vanish)
      effects.drawClearedBlocks(
        ctx,
        { bx, cell, toY, cols: COLS },
        now,
        effectLevel,
        drawBlock,
        visual.clearEffectLength
      );

    // 방금 놓인 피스의 아래 모서리를 기준으로 높이만 압축한다.
    for (let y = VISIBLE_TOP - MARGIN_TOP; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const value = get(board, x, y);
        if (!value) continue;
        const alpha = vanish ? vanishAlpha(state.frame - vanish[y * board.width + x], still) : 1;
        if (!alpha) continue;
        const impact = effects.landing(x, y, value, now);
        if (impact) {
          const floor = toY(impact.floor);
          ctx.save();
          ctx.translate(0, floor);
          ctx.scale(1, impact.scale);
          ctx.translate(0, -floor);
        }
        ctx.globalAlpha = alpha;
        drawBlock(bx + x * cell, toY(y), cell, value);
        ctx.globalAlpha = 1;
        if (impact) ctx.restore();
      }
    }

    // 과거 블록이 놓인 칸: 가운데를 보드 바탕색으로 비워 현재 블록과 구분한다(색을 못 봐도 모양으로 구분)
    const pastCells = !echoDrop && state?.timeShift?.pastCells;
    if (pastCells) {
      ctx.save();
      ctx.fillStyle = theme.board.bg;
      ctx.globalAlpha = 0.85;
      const hole = Math.max(3, Math.round(cell * 0.3));
      const inset = (cell - hole) / 2;
      for (let y = VISIBLE_TOP - MARGIN_TOP; y < board.height; y++) {
        for (let x = 0; x < board.width; x++) {
          if (pastCells[y * board.width + x] && get(board, x, y))
            ctx.fillRect(bx + x * cell + inset, toY(y) + inset, hole, hole);
        }
      }
      ctx.restore();
    }

    if (echoDrop) {
      const { event, at } = echoDrop;
      const progress = Math.min(1, Math.max(0, (now - at) / echoDuration));
      const offset = event.distance * (1 - progress ** 2);
      ctx.globalAlpha = 0.8;
      for (const [x, y] of event.cells) {
        drawBlock(bx + x * cell, toY(y - offset), cell, CELL_ID[event.piece]);
      }
      ctx.globalAlpha = 1;
    }

    // 다음 피스와 고스트는 줄 삭제 효과보다 위에 그린다.
    effects.draw(ctx, { bx, cell, toY, cols: COLS }, now, theme.board.ink, effectLevel, visual.clearEffectLength);
    if (feedback) {
      ctx.save();
      ctx.scale(cell, cell);
      if (feedback.danger) {
        const { entered, released } = feedback.danger;
        drawDangerLine(ctx, feedback.material, theme.palette[CELL_ID.L], side, MARGIN_TOP, COLS, entered, released);
      }
      if (feedback.spin) {
        drawSpinAccent(ctx, feedback.material, {
          ...feedback.spin,
          y: toY(feedback.spin.y) / cell,
          themeId: visual.theme,
          theme,
          left: side,
          right: side + COLS,
          rows: ROWS,
          reduced: false,
        });
      }
      ctx.translate(0, MARGIN_TOP);
      drawPerfectAccent(ctx, feedback.material, ink, side, side + COLS, VISIBLE_ROWS, feedback.perfectAge, false);
      ctx.restore();
    }

    // 몰아 지우기 중: 판 둘레에 테를 두르고, 모은 줄은 옅게 덮어 쌓인 블록과 구분한다(움직임 없음)
    if (state?.burst?.left > 0) {
      const rows = Math.min(VISIBLE_ROWS, state.burst.rows);
      const line = Math.max(2, Math.round(cell / 9));
      const top = toY(board.height - rows);
      ctx.save();
      ctx.strokeStyle = theme.board.ink;
      ctx.fillStyle = theme.board.ink;
      ctx.lineWidth = line;
      ctx.globalAlpha = 0.6;
      ctx.strokeRect(bx + line / 2, by + line / 2, COLS * cell - line, VISIBLE_ROWS * cell - line);
      if (rows) {
        ctx.globalAlpha = 0.22;
        ctx.fillRect(bx, top, COLS * cell, rows * cell);
        ctx.globalAlpha = 0.9;
        ctx.fillRect(bx, top - line / 2, COLS * cell, line);
      }
      ctx.restore();
    }

    // 퍼펙트 클리어 연속: 이번에 쓸 수 있는 높이를 점선으로
    if (state?.limitRows) {
      const y = toY(board.height - state.limitRows);
      ctx.save();
      ctx.strokeStyle = theme.board.ink;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = Math.max(1, Math.round(cell / 12));
      ctx.setLineDash([cell / 2, cell / 3]);
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + COLS * cell, y);
      ctx.stroke();
      ctx.restore();
    }

    if (active) {
      const color = palette[CELL_ID[active.type]];
      const cells = game.activeCells();
      // 고스트(판정 위치 그대로)
      const gy = game.ghostY();
      if (game.rules.ghost && !state.vanish && gy !== null && gy !== active.y) {
        for (const [x, y] of cells) theme.ghost(ctx, bx + x * cell, toY(y + gy - active.y), cell, color, visual.ghost);
      }
      // 그리는 위치는 효과 설정에 따라 짧게 미끄러질 수 있다(효과 "전체"일 때만).
      const shown = slide.at(
        game.state.pieceId,
        active.x,
        active.y,
        now,
        motion ? theme.motion.slideMs : 0,
        active.rot
      );
      const ox = (shown.x - active.x) * cell;
      animating ||= ox !== 0;
      // 고정까지 남은 시간만큼 살짝 어두워진다.
      const delay = game.rules.lock.delay;
      ctx.globalAlpha = lockTimer > 0 && delay > 0 ? 1 - 0.18 * Math.min(1, lockTimer / delay) : 1;
      for (const [x, y] of cells) {
        if (y >= VISIBLE_TOP - MARGIN_TOP) {
          const px = bx + x * cell + ox;
          const py = toY(y);
          theme.block(ctx, px, py, cell, color);
          if (pattern) drawMark(ctx, px, py, cell, CELL_ID[active.type], color);
          if (!cells.some(([cx, cy]) => cx === x && cy === y - 1)) {
            ctx.save();
            ctx.fillStyle = theme.board.ink;
            ctx.globalAlpha *= 0.72;
            ctx.fillRect(px + cell * 0.2, py + cell * 0.15, cell * 0.6, Math.max(1, cell * 0.055));
            ctx.restore();
          }
        }
      }
      ctx.globalAlpha = 1;
      if (feedback?.nextAlpha && feedback.nextPiece === active.type) {
        ctx.save();
        ctx.scale(cell, cell);
        drawPieceAccent(
          ctx,
          feedback.material,
          ink,
          feedback.nextAlpha * 0.88,
          cells.filter(([, y]) => y >= VISIBLE_TOP - MARGIN_TOP).map(([x, y]) => [side + x + ox / cell, toY(y) / cell])
        );
        ctx.restore();
      }
    }

    if (hintCells?.length && active) {
      ctx.save();
      ctx.strokeStyle = theme.board.ink;
      ctx.lineWidth = Math.max(2, cell / 12);
      ctx.setLineDash([cell / 5, cell / 8]);
      if (state.timeShift) ctx.globalAlpha = 0.75;
      for (const [x, y] of hintCells) {
        ctx.strokeRect(bx + x * cell + 3, toY(y) + 3, cell - 6, cell - 6);
      }
      ctx.restore();
    }

    if (feedback?.kick && !vanish) {
      const { x, y, dx, dy, age } = feedback.kick;
      if (toY(y) >= 0) {
        ctx.save();
        ctx.scale(cell, cell);
        drawKickLine(ctx, feedback.material, ink, { x: side + x, y: toY(y) / cell, dx, dy }, age, false);
        ctx.restore();
      }
    }

    // 대기 중인 쓰레기는 한 줄씩 구분한다. CPU의 좁은 캔버스에서는 안쪽에 그린다.
    if (pending > 0 || feedback?.canceled) {
      const w = Math.max(2, Math.round(cell * 0.18));
      ctx.fillStyle = "#e5484d";
      const x = compact ? bx + 1 : bx - w - 1;
      for (let row = VISIBLE_ROWS - pending; row < VISIBLE_ROWS; row++) {
        ctx.fillRect(x, by + row * cell + 1, w, cell - 2);
      }
      if (feedback?.canceled) {
        const { age, blocked, pending: remaining } = feedback.canceled;
        const top = Math.min(VISIBLE_ROWS, remaining + blocked);
        ctx.save();
        ctx.fillStyle = theme.palette[CELL_ID.Z];
        for (let row = top - 1; row >= Math.max(pending, remaining); row--) {
          drawFoldingBar(ctx, x, by + (VISIBLE_ROWS - row) * cell - 1, w, cell - 2, age, top - 1 - row);
        }
        ctx.restore();
      }
    }

    if (!game || compact) return;

    // 홀드
    // 미리보기 피스(가로 4칸)가 옆 칸 폭 안에 들어가게: 좁은 화면 2칸 → 0.42(양옆 여백 조금), 넓은 화면 5칸 → 0.8
    const small = Math.round(cell * (narrow.matches ? 0.42 : 0.8));
    const sidePad = Math.round((side * cell - 4 * small) / 2);
    const nx = bx + COLS * cell + sidePad;
    if (redrawLabels) {
      // 글자 모양과 색이 바뀔 때만 새로 그려 두고, 피스가 움직일 때는 그대로 사용한다.
      labelCtx.clearRect(0, 0, labels.width, labels.height);
      labelCtx.fillStyle = getComputedStyle(canvas).color || "#b1b9b0";
      // 일부 글꼴은 top 기준선 위에도 글자가 조금 나오므로 윗줄을 남겨 둔다.
      // 좁은 화면은 캔버스가 많이 줄어 보이므로 글자를 키우고 이름을 줄인다("다음 피스" → "다음").
      // 그래도 옆 칸 폭을 넘으면 넘지 않을 만큼 줄인다.
      const big = narrow.matches || lowLandscape.matches;
      const base = Math.round(cell * (big ? 0.66 : 0.46));
      const room = side * cell - sidePad;
      const label = (text, x) => {
        labelCtx.font = `600 ${base}px system-ui, sans-serif`;
        const width = labelCtx.measureText(text).width;
        if (width > room) labelCtx.font = `600 ${Math.floor((base * room) / width)}px system-ui, sans-serif`;
        labelCtx.fillText(text, x, cell);
      };
      if (game.rules.hold.enabled) label(t("홀드"), sidePad);
      if (game.rules.previewCount > 0) label(big ? t("다음") : t("다음 피스"), nx);
    }
    ctx.drawImage(labels, 0, by - cell);
    const slotInset = 0.2;
    const slotWidth = side - slotInset * 2;
    const slotTop = MARGIN_TOP + 0.92;
    const slotHeight = (small / cell) * 2 + 0.2;
    const drawSlot = (left, type, alpha) => {
      ctx.save();
      ctx.scale(cell, cell);
      ctx.fillStyle = theme.board.bg;
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillRect(left, slotTop, slotWidth, slotHeight);
      ctx.globalAlpha = 1;
      drawSlotAccent(ctx, feedback.material, palette[CELL_ID[type]], alpha, left, slotTop, slotWidth, slotHeight);
      ctx.restore();
    };
    if (game.rules.hold.enabled) {
      if (hold) {
        if (feedback?.holdAlpha) drawSlot(slotInset, hold, feedback.holdAlpha);
        preview(theme, palette, game, hold, sidePad, by + cell + (feedback?.holdOffset ?? 0) * cell, small, holdUsed);
      }
    }

    // 넥스트
    if (game.rules.previewCount > 0) {
      if (shown > 0 && feedback?.nextAlpha) drawSlot(side + COLS + slotInset, feedback.nextPiece, feedback.nextAlpha);
      // 퍼즐은 주어진 피스만(돌아오는 피스는 보이지 않게): 지금 피스를 뺀 남은 수까지
      queue.slice(0, Math.min(game.rules.previewCount, shown)).forEach((type, i) => {
        preview(theme, palette, game, type, nx, by + cell + i * small * 3, small);
      });
    }
    if (feedback?.combo && state.combo >= 0) {
      ctx.save();
      ctx.scale(cell, cell);
      drawCombo(
        ctx,
        feedback.material,
        theme,
        ink,
        slotInset,
        MARGIN_TOP + 3.6,
        slotWidth,
        state.combo + 1,
        feedback.comboAlpha
      );
      ctx.restore();
    }
  };

  return {
    draw,
    invalidate() {
      invalidated = true;
    },
    /** 엔진 이벤트로 효과를 만든다 */
    addEvents: (events, now = performance.now()) => {
      if (compact || !events.length) return;
      const visual = getVisual();
      const echo = events.findLast(event => event.type === "echoLock");
      if (echo && visual.effects === "full" && !reducedMotion.matches) echoDrop = { event: echo, at: now };
      else if (echo) settleEcho(echo, now, visual);
      // 몰아 지우기는 한꺼번에 지운 줄 삭제 효과로 보인다
      const shownEvents = events.map(e =>
        e.type === "burstEnd" && e.lines
          ? { type: "lock", lines: e.lines, rows: e.rows, clearedCells: e.clearedCells, cells: [] }
          : e
      );
      effects.add(shownEvents, visual.effects, now, findTheme(visual.theme).motion);
      if (visual.effects === "full") accents.add(events, now);
      else accents.clear();
    },
    clearEffects() {
      echoDrop = null;
      effects.clear();
      accents.clear();
      slide.reset();
      invalidated = true;
    },
  };
};
