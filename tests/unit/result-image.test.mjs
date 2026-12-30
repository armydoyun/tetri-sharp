// 결과 이미지 그리기: 모든 글이 그림 안에 있고, 긴 영어 문구·큰 숫자에도 잘려 나가지 않는다(가짜 2D 문맥으로 잰다)
import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGE_HEIGHT, IMAGE_WIDTH, drawResultImage } from "../../js/render/result-image.js";
import { ALL_THEME_IDS } from "../../js/render/themes.js";
import { resultCard } from "../../js/app/result-image.js";
import { createBoard, set } from "../../js/core/board.js";

/** 글자 폭: 영문·숫자 0.62em, 그 밖(한글) 1em */
const fakeContext = () => {
  const texts = [];
  const cells = [];
  const state = { font: "", textAlign: "left" };
  const size = () => Number(state.font.match(/(\d+)px/)[1]);
  const width = text => [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 0x2000 ? 0.62 : 1), 0) * size();
  const known = {
    measureText: text => ({ width: width(text) }),
    fillText: (text, x, y) => {
      const w = width(text);
      const left = state.textAlign === "right" ? x - w : x;
      texts.push({ text, left, right: left + w, top: y, bottom: y + size() });
    },
    roundRect: (x, y, w, h) => cells.push({ x, y, w, h }),
  };
  const ctx = new Proxy(state, { get: (target, key) => known[key] ?? target[key] ?? (() => {}) });
  return { ctx, texts, cells };
};

const board = createBoard();
for (let x = 0; x < 9; x++) set(board, x, board.height - 1, (x % 7) + 1);

const model = over => ({
  modeLine: "스프린트 · 모던",
  title: "게임 오버",
  metric: "1:23.45",
  detail: "",
  note: "",
  newBest: false,
  rewind: false,
  stats: [
    ["시간", "1:23.45"],
    ["피스", "101"],
    ["초당 피스", "1.21"],
  ],
  moreStats: [
    ["점수", "12,000"],
    ["순위", "—"],
    ["줄", "40"],
  ],
  ...over,
});

const draw = (over, visual = { theme: "modern", palette: "theme" }) => {
  const card = resultCard({ model: model(over), board, visual, date: new Date(2026, 11, 30, 12, 0) });
  const fake = fakeContext();
  drawResultImage(/** @type {any} */ (fake.ctx), card);
  return { ...fake, card };
};

const assertInside = texts => {
  for (const t of texts)
    assert.ok(
      t.left >= 0 && t.right <= IMAGE_WIDTH && t.top >= 0 && t.bottom <= IMAGE_HEIGHT,
      `그림 밖: ${JSON.stringify(t)}`
    );
  // 겹치는 글이 없다
  for (const [i, a] of texts.entries())
    for (const b of texts.slice(i + 1))
      assert.ok(
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        `겹침: ${a.text} / ${b.text}`
      );
};

test("결과 이미지: 게임 이름·날짜·모드·기록·통계·마지막 판이 들어간다", () => {
  const { texts, cells } = draw({ newBest: true });
  const all = texts.map(t => t.text);
  for (const text of [
    "Tetri#",
    "2026.12.30",
    "스프린트 · 모던",
    "게임 오버",
    "1:23.45",
    "새 기록",
    "초당 피스",
    "1.21",
  ])
    assert.ok(all.includes(text), text);
  // 값이 없는 줄은 넣지 않고, 값이 있는 줄로 채운다
  assert.ok(all.includes("12,000") && all.includes("40") && !all.includes("순위"));
  assert.equal(cells.length, 9, "마지막 판의 칸");
  assertInside(texts);
});

test("결과 이미지: 긴 영어 문구와 큰 숫자가 그림 밖으로 나가지 않는다", () => {
  const long = "The quick brown fox jumps over the lazy dog and keeps running until every line is gone ".repeat(4);
  const huge = "999,999,999,999,999,999,999,999";
  const { texts } = draw({
    modeLine: `Perfect Clear Streak Challenge Extended Edition · ${long}`,
    title: "Time Shift complete! Every official stage has been solved",
    metric: huge,
    detail: long,
    note: long,
    newBest: true,
    stats: [
      ["Lines cleared by past blocks compared with your best run", huge],
      ["Recommended input", "Left, Left, Rotate clockwise, Hold the right key, Hard drop, Rotate, Right, Hard drop"],
      ["W".repeat(60), "W".repeat(60)],
    ],
    moreStats: [
      ["Attack sent", huge],
      ["Garbage received", huge],
      ["Best rank", huge],
    ],
  });
  assertInside(texts);
  assert.ok(
    texts.some(t => t.text.endsWith("…")),
    "넘치는 문구는 …로 줄인다"
  );
});

test("결과 이미지: 모든 테마에서 글자색이 바탕과 구분된다", () => {
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const id of ALL_THEME_IDS) {
    const { theme } = draw({}, { theme: id, palette: "theme" }).card;
    const [low, high] = [luminance(theme.board.ink), luminance(theme.board.bg)].sort((a, b) => a - b);
    assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${id}: ${theme.board.ink} on ${theme.board.bg}`);
  }
});
