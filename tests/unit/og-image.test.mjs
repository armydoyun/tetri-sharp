// 링크 배너(assets/og/og.html)가 게임과 어긋나지 않는지: 로고 모양, 고스트 자리.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("../../assets/og/og.html", import.meta.url), "utf8");
const mark = fs.readFileSync(new URL("../../assets/brand/t-mark.svg", import.meta.url), "utf8");

/** og.html 스크립트의 `const NAME = [...]` 값(따옴표·숫자 배열)을 읽는다 */
const constant = name => {
  const source = new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`).exec(html)?.[1];
  assert.ok(source, `${name}을 찾지 못했어요`);
  return JSON.parse(source.replace(/,(\s*\])/g, "$1"));
};

test("배너의 T 표식은 앱·탭 아이콘과 같은 모양이다", () => {
  const path = /<path[^>]*\sd="([^"]+)"/.exec(mark)?.[1];
  assert.ok(path);
  assert.match(html, new RegExp(`<svg class="mark"[^>]*><path d="${path}"`));
});

test("배너의 고스트는 떨어지는 T를 그대로 떨어뜨린 자리이고, 들어가면 두 줄이 지워진다", () => {
  const stack = constant("STACK");
  const piece = constant("T");
  const ghost = constant("GHOST");
  const width = stack[0].length;
  const filled = (x, y) => y >= stack.length || x < 0 || x >= width || stack[y][x] !== ".";

  // 위에서 곧장 떨어뜨린다(회전·옆 이동 없이). 고스트는 게임에서도 이 자리에 그려진다.
  let drop = 0;
  while (!piece.some(([x, y]) => filled(x, y + drop + 1))) drop++;
  assert.deepEqual(
    ghost,
    piece.map(([x, y]) => [x, y + drop])
  );

  const rows = stack.map(row => [...row]);
  for (const [x, y] of ghost) rows[y][x] = "T";
  const full = rows.flatMap((row, y) => (row.every(cell => cell !== ".") ? [y] : []));
  assert.equal(full.length, 2);
});
