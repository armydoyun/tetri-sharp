// 모듈 의존 약속(docs/REDESIGN_BLUEPRINT.md §2): js/의 import에는 순환이 없고, 층을 거스르는 간선은 늘지 않는다.
// 정적 import·export from·동적 import()를 TypeScript 파서로 읽는다. JSDoc의 import("…") 타입은 실행 의존이 아니라 세지 않는다.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(import.meta.dirname, "../..");

/*
 * 층(아래 → 위): core ← rules ← modes ← storage/replay ← app/ui ← main.
 * 같은 층끼리(storage↔replay, app↔ui)는 자유이고, 아래 층이 위 층을 import하면 "거스르는 간선"이다.
 *
 * 설계서의 층에 없는 폴더는 지금 import 방향을 보고 이렇게 둔다.
 * - i18n: 문구 번역. 모든 층이 쓰는 바닥이라 core와 같은 층(0)에 둔다. i18n → storage(언어 설정 읽기)는 거스르는 간선이다.
 * - input, audio, render: 입력·소리·그리기의 화면 쪽 어댑터. core·rules·i18n과 서로만 본다 → app/ui 층(4).
 *   그래서 storage가 키 배치(input/keymap)·테마 목록(render/themes)을 읽는 것은 거스르는 간선이다(설계서의 예).
 * - ai: 봇. core만 본다 → modes 층(2).
 * - workers: 워커 진입점. modes를 불러 app이 띄운다 → app/ui 층(4).
 * - *-preview: 저장소 루트 견본 페이지의 진입점. main처럼 무엇이든 조립한다 → main 층(5).
 */
const LAYER = {
  core: 0,
  i18n: 0,
  rules: 1,
  modes: 2,
  input: 4,
  audio: 4,
  render: 4,
  ai: 2,
  storage: 3,
  replay: 3,
  app: 4,
  ui: 4,
  workers: 4,
  main: 5,
  "daily-puzzle-preview": 5,
  "puzzle-goal-preview": 5,
  "theme-preview": 5,
};

/** 지금 있는 거스르는 간선. 늘리지 않는다. 없앴으면 여기서도 지운다. */
const UPWARD = [
  "js/core/engine.js → js/rules/randomizer/index.js",
  "js/core/engine.js → js/rules/rotation/index.js",
  "js/core/engine.js → js/rules/scoring/index.js",
  "js/core/engine.js → js/rules/spins.js",
  "js/core/spins.js → js/rules/spins.js",
  "js/i18n/index.js → js/storage/store.js",
  "js/storage/settings.js → js/input/gamepad.js",
  "js/storage/settings.js → js/input/keymap.js",
  "js/storage/settings.js → js/render/themes.js",
];

const walk = dir =>
  fs
    .readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .flatMap(e => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith(".js") ? [`${dir}/${e.name}`] : []));

const specifiers = file => {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(path.join(ROOT, file), "utf8"),
    ts.ScriptTarget.Latest,
    true
  );
  const out = [];
  const visit = node => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      out.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [arg] = node.arguments;
      assert.ok(arg && ts.isStringLiteralLike(arg), `${file}: 동적 import의 경로는 글자 그대로 적는다`);
      out.push(arg.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
};

const FILES = walk("js").sort();
const GRAPH = new Map(
  FILES.map(file => [
    file,
    specifiers(file)
      .filter(s => s.startsWith("."))
      .map(s => path.posix.join(path.posix.dirname(file), s)),
  ])
);

const layerOf = file => {
  const parts = file.split("/");
  const name = parts.length > 2 ? parts[1] : "main";
  assert.ok(name in LAYER, `${file}: 새 폴더는 LAYER에 층을 정한다`);
  return LAYER[name];
};

test("모듈: import 대상이 모두 js/ 안의 파일이다", () => {
  const missing = [...GRAPH].flatMap(([from, list]) => list.filter(to => !GRAPH.has(to)).map(to => `${from} → ${to}`));
  assert.deepEqual(missing, []);
});

test("모듈: 순환 import가 없다", () => {
  const cycles = [];
  const state = new Map(); // 1: 방문 중, 2: 끝
  const stack = [];
  const visit = file => {
    state.set(file, 1);
    stack.push(file);
    for (const next of GRAPH.get(file) ?? []) {
      if (state.get(next) === 1) cycles.push([...stack.slice(stack.indexOf(next)), next].join(" → "));
      else if (!state.has(next)) visit(next);
    }
    stack.pop();
    state.set(file, 2);
  };
  for (const file of FILES) if (!state.has(file)) visit(file);
  assert.deepEqual(cycles, []);
});

test("모듈: 층 순서를 거스르는 import가 고정한 목록과 같다", () => {
  const upward = [...GRAPH]
    .flatMap(([from, list]) => list.filter(to => layerOf(to) > layerOf(from)).map(to => `${from} → ${to}`))
    .sort();
  assert.deepEqual(upward, UPWARD);
});
