// 결과 이미지: 결과 화면의 글과 마지막 판을 지금 테마의 보드 색으로 canvas 한 장에 그린다. 그리기만 한다.
// 크기는 고정(1080×1350, 4:5). 긴 글은 줄을 바꾸고 글자를 줄여 그림 밖으로 나가지 않게 한다. 장식·그림 파일·웹 글꼴 없음.
import { VISIBLE_ROWS, get } from "../core/board.js";
import { drawMark } from "./themes.js";

export const IMAGE_WIDTH = 1080;
export const IMAGE_HEIGHT = 1350;
const PAD = 64;
const MAX_CELL = 36;
const COLUMN_GAP = 48;

/**
 * @typedef {{
 *   game: string, date: string, mode: string, title: string, metric: string, badge: string,
 *   detail: string, note: string, stats: string[][],
 *   board: { cells: Uint8Array, width: number, height: number },
 *   theme: any, palette: readonly string[], pattern: boolean,
 *   fonts: { ui: string, num: string },
 * }} ResultCard
 */

/** 낱말 단위로 줄을 바꾼다. 한 낱말이 폭보다 길면 글자 단위로 자른다 */
const wrap = (ctx, text, width) => {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
};

/** maxLines 안에 드는 가장 큰 글자 크기를 찾는다. 가장 작은 크기로도 넘치면 마지막 줄을 …로 줄인다 */
const fit = (ctx, text, { size, min, weight, family, width, maxLines }) => {
  let used = size;
  let lines = [];
  for (;;) {
    ctx.font = `${weight} ${used}px ${family}`;
    lines = wrap(ctx, text, width);
    // 한 줄짜리(수치)는 낱말을 쪼개기보다 글자를 먼저 줄인다
    const whole = maxLines > 1 || ctx.measureText(text).width <= width;
    if ((whole && lines.length <= maxLines) || used <= min) break;
    used = Math.max(min, used - 2);
  }
  if (lines.length > maxLines) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines = [...lines.slice(0, maxLines - 1), `${last}…`];
  }
  return { size: used, lines, font: ctx.font, height: lines.length * Math.round(used * 1.25) };
};

const paint = (ctx, block, x, y, color, alpha = 1) => {
  ctx.font = block.font;
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  block.lines.forEach((line, i) => ctx.fillText(line, x, y + i * Math.round(block.size * 1.25)));
  ctx.globalAlpha = 1;
  return y + block.height;
};

/** 마지막 판(보이는 20줄) */
const drawBoard = (ctx, card, left, top, cell) => {
  const { board, theme, palette, pattern } = card;
  const width = board.width * cell;
  const height = VISIBLE_ROWS * cell;
  ctx.strokeStyle = theme.board.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < board.width; x++) {
    ctx.moveTo(left + x * cell, top);
    ctx.lineTo(left + x * cell, top + height);
  }
  for (let y = 1; y < VISIBLE_ROWS; y++) {
    ctx.moveTo(left, top + y * cell);
    ctx.lineTo(left + width, top + y * cell);
  }
  ctx.stroke();
  const first = board.height - VISIBLE_ROWS;
  for (let y = first; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      const value = get(board, x, y);
      if (!value) continue;
      const at = [left + x * cell, top + (y - first) * cell];
      theme.block(ctx, at[0], at[1], cell, palette[value]);
      if (pattern) drawMark(ctx, at[0], at[1], cell, value, palette[value]);
    }
  }
  ctx.strokeStyle = theme.board.edge;
  ctx.lineWidth = 3;
  ctx.strokeRect(left - 1.5, top - 1.5, width + 3, height + 3);
};

/** 통계 한 칸씩(이름 위·값 아래)의 글자를 scale 배로 맞춘다 */
const statBlocks = (ctx, card, width, scale) =>
  card.stats.map(([name, value]) => {
    const px = n => Math.round(n * scale);
    const label = fit(ctx, name, {
      size: px(28),
      min: px(22),
      weight: 600,
      family: card.fonts.ui,
      width,
      maxLines: 2,
    });
    // 띄어 쓴 긴 값(추천 입력)은 여러 줄로, 수치는 한 줄로
    const long = value.length > 18 && value.includes(" ");
    const number = fit(ctx, value, {
      size: px(long ? 34 : 54),
      min: px(22),
      weight: 800,
      family: card.fonts.num,
      width,
      maxLines: long ? 5 : 1,
    });
    return { label, number, height: label.height + number.height + px(18) };
  });

const total = blocks => blocks.reduce((sum, block) => sum + block.height, 0);

/**
 * @param {CanvasRenderingContext2D} ctx  IMAGE_WIDTH×IMAGE_HEIGHT 캔버스
 * @param {ResultCard} card
 */
export const drawResultImage = (ctx, card) => {
  const { board: colors } = card.theme;
  const { ui, num } = card.fonts;
  const inner = IMAGE_WIDTH - PAD * 2;
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  ctx.textBaseline = "top";

  ctx.textAlign = "right";
  const date = fit(ctx, card.date, { size: 30, min: 24, weight: 600, family: num, width: inner / 2, maxLines: 1 });
  paint(ctx, date, IMAGE_WIDTH - PAD, PAD + 16, colors.ink, 0.7);
  ctx.textAlign = "left";
  const name = fit(ctx, card.game, { size: 52, min: 40, weight: 800, family: ui, width: inner / 2, maxLines: 1 });
  let y = paint(ctx, name, PAD, PAD, colors.ink) + 12;
  ctx.fillStyle = colors.edge;
  ctx.fillRect(PAD, y, inner, 3);
  y += 28;

  const line = (text, { size, min, weight = 600, family = ui, maxLines, alpha = 1, gap = 12 }) => {
    if (!text) return;
    const block = fit(ctx, text, { size, min, weight, family, width: inner, maxLines });
    y = paint(ctx, block, PAD, y, colors.ink, alpha) + gap;
  };
  line(card.mode, { size: 34, min: 26, weight: 700, maxLines: 2, alpha: 0.7 });
  line(card.title, { size: 80, min: 48, weight: 800, maxLines: 2 });
  line(card.metric, { size: 104, min: 48, weight: 800, family: num, maxLines: 1 });
  line(card.badge, { size: 34, min: 28, weight: 800, maxLines: 1 });
  line(card.detail, { size: 30, min: 24, maxLines: 2, alpha: 0.8 });
  line(card.note, { size: 30, min: 24, maxLines: 3, alpha: 0.8 });
  y += 16;

  const room = IMAGE_HEIGHT - PAD - y;
  const cell = Math.floor(Math.min(MAX_CELL, room / VISIBLE_ROWS));
  drawBoard(ctx, card, PAD, y, cell);
  const x = PAD + card.board.width * cell + COLUMN_GAP;
  const width = IMAGE_WIDTH - PAD - x;
  let scale = 1;
  let blocks = statBlocks(ctx, card, width, scale);
  while (total(blocks) > room && scale > 0.65) blocks = statBlocks(ctx, card, width, (scale -= 0.05));
  while (blocks.length > 1 && total(blocks) > room) blocks.pop();
  let top = y;
  for (const { label, number, height } of blocks) {
    const below = paint(ctx, label, x, top, colors.ink, 0.7);
    paint(ctx, number, x, below, colors.ink);
    top += height;
  }
};
