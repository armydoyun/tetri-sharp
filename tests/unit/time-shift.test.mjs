import { toBase64Url } from "../../js/core/base64url.js";
import { decodeTimeShiftChallenge, encodeTimeShiftChallenge } from "../../js/modes/time-shift-share.js";
import assert from "node:assert/strict";
import test from "node:test";
import { HEIGHT, WIDTH, set } from "../../js/core/board.js";
import { BTN, createGame } from "../../js/core/engine.js";
import { GARBAGE } from "../../js/core/pieces.js";
import {
  TIME_SHIFT_ID,
  TIME_SHIFT_STAGES,
  findTimeShiftStage,
  timeShiftDemo,
  timeShiftMode,
  timeShiftSolvable,
  timeShiftTurns,
  validTimeShiftMoves,
} from "../../js/modes/time-shift.js";
import { analyzeTimeShiftStage, earliestFinish, recordSolvableRate } from "../../tools/time-shift-analyze.mjs";

import { timeShiftInputs, timeShiftSolutions } from "../helpers/time-shift-solutions.mjs";

// 착지·예상·막힘 규칙은 O로 시작하는 6수 첫 합주(버전 2)로 확인한다. 받은 코드와 저장된 판이 아직 이 버전을 쓴다.
const sixMoveFirst = findTimeShiftStage(TIME_SHIFT_ID, 2);

const play = (past, stage = sixMoveFirst) => {
  const mode = timeShiftMode(past, stage);
  const game = createGame({ mode, rules: mode.rules });
  game.step();
  return game;
};
const press = (game, pressed) => game.step({ pressed });
const moveLeft = (game, n) => {
  for (let i = 0; i < n; i++) press(game, BTN.LEFT);
};
const record = () => {
  const game = play();
  moveLeft(game, 4);
  for (let i = 0; i < 6; i++) {
    press(game, BTN.HARD);
    game.step();
  }
  assert.equal(game.state.over, "rewind");
  return game.state.timeShift.moves;
};

test("시간차 첫 합주를 실제 입력으로 풀고 현재 배치를 바꾸면 과거 블록의 착지가 달라진다", () => {
  const past = record();
  assert.ok(validTimeShiftMoves(past, sixMoveFirst));
  assert.equal(
    validTimeShiftMoves(
      past.map(move => ({ ...move, x: -10 })),
      sixMoveFirst
    ),
    false
  );
  const success = play(past);
  moveLeft(success, 2);
  const prediction = success.state.timeShift.preview;
  assert.equal(prediction.y, HEIGHT - 2);
  assert.equal(prediction.cleared, true);
  const events = press(success, BTN.HARD);
  assert.deepEqual(events.find(event => event.type === "echoLock").cells, prediction.cells);
  assert.equal(success.state.over, "clear");
  assert.equal(success.state.stats.lines, 1);

  const retry = play(past);
  moveLeft(retry, 4);
  const raised = retry.state.timeShift.preview;
  assert.equal(raised.y, HEIGHT - 4);
  assert.equal(raised.cleared, false);
  assert.deepEqual(press(retry, BTN.HARD).find(event => event.type === "echoLock").cells, raised.cells);
  assert.equal(retry.state.over, null);
  assert.equal(retry.state.stats.lines, 0);
  assert.equal(past[0].x, 0);
});

test("예상 착지는 현재 블록의 줄 삭제를 반영하고 실제 보드를 바꾸지 않는다", () => {
  const game = play(record());
  const board = game.state.board;
  board.cells.fill(0);
  for (let x = 2; x < WIDTH; x++) set(board, x, HEIGHT - 1, GARBAGE);
  const before = board.cells.slice();
  moveLeft(game, 4);
  assert.deepEqual(board.cells, before);
  const predicted = game.state.timeShift.preview;
  assert.equal(predicted.y, HEIGHT - 3);
  const events = press(game, BTN.HARD);
  assert.equal(events.find(event => event.type === "lock").lines, 1);
  assert.deepEqual(events.find(event => event.type === "echoLock").cells, predicted.cells);
});

test("과거 블록 진입이 막히면 다음 턴 없이 실패한다", () => {
  const game = play(record());
  set(game.state.board, 0, 18, GARBAGE);
  press(game, BTN.RIGHT);
  assert.equal(game.state.timeShift.preview, null);
  assert.ok(press(game, BTN.HARD).some(event => event.type === "finish" && event.result === "echoBlocked"));
  assert.equal(game.state.active, null);
  assert.match(
    timeShiftMode(game.state.timeShift.past, sixMoveFirst).summary(game.state).detail,
    /1번째.*막힌 열: 1번/
  );
});

const inputs = { left: BTN.LEFT, right: BTN.RIGHT, cw: BTN.CW, ccw: BTN.CCW, rotate: BTN.R180, drop: BTN.HARD };
const placeAt = (game, move) => {
  const actions = timeShiftInputs(move);
  for (const action of actions.slice(0, -1)) press(game, inputs[action]);
  const preview = game.state.timeShift.preview;
  const events = press(game, BTN.HARD);
  return { preview, current: events.find(e => e.type === "lock"), echo: events.find(e => e.type === "echoLock") };
};

for (const [index, stage] of TIME_SHIFT_STAGES.entries()) {
  test(`공식 시간차 ${index + 1}단계의 두 플레이를 실제 입력으로 푼다`, () => {
    const solution = timeShiftSolutions[index];
    const turns = timeShiftTurns(stage);
    assert.equal(solution.record.length, turns);
    const first = play(null, stage);
    for (let turn = 0; turn < turns; turn++) {
      placeAt(first, solution.record[turn]);
      first.step();
    }
    assert.equal(first.state.over, "rewind");
    const moves = first.state.timeShift.moves;
    assert.ok(validTimeShiftMoves(moves, stage));
    const second = play(moves, stage);
    const sixMoves = stage.id === "time-shift-5";

    if (sixMoves) {
      assert.equal(turns, 6);
      const cells = second.state.board.cells.filter(Boolean).length;
      assert.equal((cells + 12 * 4) % WIDTH, 0);
    }
    for (const [turn, move] of solution.play.entries()) {
      const { preview, current, echo } = placeAt(second, move);
      assert.deepEqual(preview.cells, echo.cells);
      assert.equal(echo.turn, turn + 1);
      assert.equal(preview.cleared, turn === solution.play.length - 1);
      if (index === 3 && turn === solution.play.length - 1) {
        assert.ok(current.lines > 0);
        assert.ok(echo.lines > 0);
      }
      assert.equal(second.state.over, turn === solution.play.length - 1 ? "clear" : null);
      second.step();
    }

    const other = play(moves, stage);
    for (const move of solution.play.slice(0, -1)) {
      placeAt(other, move);
      other.step();
    }
    placeAt(other, []);
    assert.notEqual(other.state.over, "clear");
    if (sixMoves) assert.equal(other.state.over, "fail");

    if (sixMoves) {
      const differentPast = moves.map((move, i) => (i === 0 ? { ...move, x: 2 } : move));
      const retry = play(differentPast, stage);
      for (const move of solution.play) {
        placeAt(retry, move);
        retry.step();
      }
      assert.notEqual(retry.state.over, "clear");
    }
  });
}

test("한 수 체험에서 같은 과거 블록이 현재 O의 위치에 따라 달라지는 높이에 착지한다", () => {
  const mode = timeShiftDemo();
  const game = createGame({ mode, rules: mode.rules });
  game.step();
  moveLeft(game, 2);
  const beside = game.state.timeShift.preview;
  moveLeft(game, 2);
  const above = game.state.timeShift.preview;
  assert.equal(beside.y, HEIGHT - 2);
  assert.equal(above.y, HEIGHT - 4);
  assert.equal(above.cells[0][0], beside.cells[0][0]);
  assert.deepEqual(press(game, BTN.HARD).find(event => event.type === "echoLock").cells, above.cells);
  assert.equal(game.state.over, "fail");
  const retry = createGame({ mode, rules: mode.rules });
  retry.step();
  moveLeft(retry, 2);
  press(retry, BTN.HARD);
  assert.equal(retry.state.over, "clear");
});

test("친구 도전 코드와 링크는 단계 버전과 과거 수를 그대로 옮긴다", () => {
  for (const [index, stage] of TIME_SHIFT_STAGES.entries()) {
    const first = play(null, stage);
    for (let turn = 0; turn < timeShiftTurns(stage); turn++) {
      placeAt(first, timeShiftSolutions[index].record[turn]);
      first.step();
    }
    const moves = first.state.timeShift.moves;
    const code = encodeTimeShiftChallenge(stage, moves);
    assert.ok(code.length < 100);
    assert.deepEqual(decodeTimeShiftChallenge(code), { stage, moves });
    assert.deepEqual(decodeTimeShiftChallenge(`https://example.org/game#time-shift=${code}`), { stage, moves });
    assert.equal(encodeTimeShiftChallenge(stage, new Array(timeShiftTurns(stage))), null);
  }
});

test("친구 도전은 알 수 없는 단계·버전, 잘못된 회전이나 열과 잘린 기록을 받지 않는다", () => {
  const stage = sixMoveFirst;
  const pairs = record().map(move => [move.x, move.rot]);
  const rejected = [
    ["unknown", stage.version, pairs],
    [stage.id, 99, pairs],
    [stage.id, TIME_SHIFT_STAGES[0].version, pairs],
    [stage.id, stage.version, pairs.slice(0, 5)],
    [stage.id, stage.version, [[-9, 0], ...pairs.slice(1)]],
    [stage.id, stage.version, [[0, 4], ...pairs.slice(1)]],
    [stage.id, stage.version, [[0, 0, 1], ...pairs.slice(1)]],
  ];
  for (const value of rejected) {
    const code = "TS1-" + toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
    assert.equal(decodeTimeShiftChallenge(code), null);
  }
  for (const code of ["", "TS2-valid", "TS1-+/", "TS1-" + "a".repeat(500)]) {
    assert.equal(decodeTimeShiftChallenge(code), null);
  }
});

test("첫 합주의 이전 코드는 과거 블록만으로 지운 줄도 기록 당시의 성공으로 처리한다", () => {
  const stage = sixMoveFirst;
  const first = play(null, stage);
  for (let turn = 0; turn < 6; turn++) {
    placeAt(first, turn === 1 ? [-3] : []);
    first.step();
  }
  assert.equal(first.state.over, "rewind");
  const moves = first.state.timeShift.moves;
  const v1 = findTimeShiftStage(stage.id, 1);
  const saved = decodeTimeShiftChallenge(encodeTimeShiftChallenge(v1, moves));
  assert.equal(saved.stage.version, 1);

  for (const [definition, success] of [
    [stage, false],
    [saved.stage, true],
  ]) {
    const second = play(moves, definition);
    assert.equal(placeAt(second, [4]).echo.lines, 0);
    second.step();
    const { preview, echo } = placeAt(second, [3]);
    assert.equal(echo.lines, 1);
    assert.equal(preview.cleared, success);
    assert.equal(second.state.over, success ? "clear" : null);
  }
});

test("첫 합주는 앞선 턴의 현재 블록과 과거 블록이 함께 채운 줄도 인정한다", () => {
  const first = play();
  placeAt(first, [2]);
  first.step();
  moveLeft(first, 3);
  press(first, BTN.CW);
  press(first, BTN.HARD);
  first.step();
  moveLeft(first, 1);
  press(first, BTN.CW);
  press(first, BTN.HARD);
  first.step();
  for (let turn = 3; turn < 6; turn++) {
    placeAt(first, []);
    first.step();
  }
  assert.equal(first.state.over, "rewind");

  const second = play(first.state.timeShift.moves);
  placeAt(second, [-4]);
  second.step();
  placeAt(second, [3]);
  second.step();
  const { preview, current, echo } = placeAt(second, [3]);
  assert.ok(current.cells.every(([, y]) => y < HEIGHT - 1));
  assert.deepEqual(echo.rows, [HEIGHT - 1]);
  assert.equal(preview.cleared, true);
  assert.equal(second.state.over, "clear");
});

test("공식 1~4단계는 첫 턴만으로 풀리지 않고 두 턴 안에 풀린다", () => {
  const rates = [];
  for (const [index, stage] of TIME_SHIFT_STAGES.slice(0, 4).entries()) {
    assert.equal(timeShiftTurns(stage), 2, stage.id);
    assert.equal(analyzeTimeShiftStage(stage, 1).firstTurn, null, stage.id);
    const { firstTurn, solutions, tried, pastChoices } = analyzeTimeShiftStage(stage, 2);
    assert.equal(firstTurn, 2, stage.id);
    // 너무 쉬우면 아무렇게나 놓아도 풀리고, 너무 드물면 찾기 어렵다
    assert.ok(solutions / tried > 0.001 && solutions / tried < 0.05, `${stage.id}: ${solutions} / ${tried}`);
    rates.push(recordSolvableRate(stage));
    // 입문(1단계)은 너그럽게, 그 뒤는 기록 하나가 해법에 쓰이는 자세가 절반 남짓뿐이다(아무렇게나 기록하면 막힌다)
    if (index > 0)
      assert.ok(
        pastChoices.some(([n, all]) => n / all <= 0.6),
        `${stage.id}: ${JSON.stringify(pastChoices)}`
      );
  }
  // 아무렇게나 기록해도 풀 길이 남는 비율: 입문은 30% 이상, 뒤 단계는 모두 입문보다 낮다
  assert.ok(rates[0] >= 0.3, `입문 ${rates[0]}`);
  assert.ok(
    rates.slice(1).every(rate => rate < rates[0]),
    JSON.stringify(rates)
  );
});

test("6수 단계의 받은 코드와 저장된 판은 기록 당시의 단계로 이어진다", () => {
  for (const stage of TIME_SHIFT_STAGES.slice(0, 4)) {
    // 이전 버전을 거슬러 올라가면 6수 버전이 나온다(받침대는 2수 v2를 한 번 더 거친다)
    const versions = [];
    for (let version = stage.version - 1; version > 0; version--) versions.push(findTimeShiftStage(stage.id, version));
    assert.ok(versions.every(Boolean), stage.id);
    assert.ok(
      versions.some(legacy => timeShiftTurns(legacy) === 6),
      stage.id
    );
    assert.ok(versions.every(legacy => legacy.title() === stage.title()));
  }
  assert.equal(findTimeShiftStage(TIME_SHIFT_ID), TIME_SHIFT_STAGES[0]);
  assert.equal(timeShiftDemo().timeShift, sixMoveFirst);
});

test("받침대는 과거 블록이 받침이어도 과거 블록이 아래에서 3번째 줄을 지우면 성공한다", () => {
  const stage = TIME_SHIFT_STAGES[2];
  const earlier = findTimeShiftStage(stage.id, stage.version - 1);
  // 두 번째 과거 I는 왼쪽 빈칸 위에 가로로 떨어진다
  const past = [
    { type: "Z", x: 5, rot: 0 },
    { type: "I", x: 0, rot: 0 },
  ];
  const outcome = definition => {
    const game = play(past, definition);
    placeAt(game, [3]);
    game.step();
    // 첫 턴까지 쌓인 받침: 왼쪽 빈칸의 아래 두 줄(현재 블록이 아니다)
    for (let x = 0; x < 4; x++) {
      set(game.state.board, x, HEIGHT - 1, GARBAGE);
      set(game.state.board, x, HEIGHT - 2, GARBAGE);
    }
    const { preview, current, echo } = placeAt(game, [3]);
    assert.equal(current.lines, 0);
    assert.deepEqual(echo.rows, [HEIGHT - 3]);
    return { over: game.state.over, predicted: preview.cleared };
  };
  assert.deepEqual(outcome(stage), { over: "clear", predicted: true });
  // 이전 규칙(같은 턴의 현재 블록이 받침이어야 함)은 받은 코드에서 그대로 실패한다
  assert.deepEqual(outcome(earlier), { over: "fail", predicted: false });
});

test("되감기 전에 기록한 수로 풀 수 있는지 실제 조작으로 닿는 자리만으로 판정한다", () => {
  for (const [index, stage] of TIME_SHIFT_STAGES.entries()) {
    const record = moves => {
      const first = play(null, stage);
      for (const move of moves) {
        placeAt(first, move);
        first.step();
      }
      assert.equal(first.state.over, "rewind");
      return first.state.timeShift.moves;
    };
    assert.equal(timeShiftSolvable(stage, record(timeShiftSolutions[index].record)), true, stage.id);
    // 풀 수 없는 기록: 3수 단계는 모두 오른쪽 끝, 나머지는 제자리 낙하. 2·3수와 회색 줄 걷어내기(남은 블록으로 빈칸을
    // 다 채울 수 없으면 더 찾지 않는다)는 확정하고, 6수 판 비우기는 모른다고 한다
    const turns = timeShiftTurns(stage);
    const unsolvable = record(timeShiftSolutions[index].record.map(() => (turns === 3 ? [4] : [])));
    assert.equal(timeShiftSolvable(stage, unsolvable, 1000000), turns <= 3 || stage.hopeless ? false : null, stage.id);
  }
});

test("다리 단계(회색 줄 걷어내기)는 4단계와 6수 단계 사이에 있고 세 턴을 다 써야 풀린다", () => {
  const index = TIME_SHIFT_STAGES.findIndex(stage => stage.id === "time-shift-6");
  assert.equal(index, 4);
  const bridge = TIME_SHIFT_STAGES[index];
  assert.equal(timeShiftTurns(bridge), 3);
  assert.equal(TIME_SHIFT_STAGES[index + 1].id, "time-shift-7");
  // 두 턴까지는 해법이 없다(풀 수 있는 기록 비율은 표본 추정이라 무거워 분석기로 본다: node tools/time-shift-analyze.mjs)
  assert.equal(analyzeTimeShiftStage(bridge, 2).firstTurn, null);
});

test("공식 단계는 수가 점점 늘고, 4·5수 걷어내기 단계는 마지막 턴 전에는 끝날 수 없다", () => {
  const turns = TIME_SHIFT_STAGES.map(timeShiftTurns);
  assert.deepEqual(turns, [2, 2, 2, 2, 3, 4, 5, 6]);
  for (const stage of TIME_SHIFT_STAGES.filter(stage => [4, 5].includes(timeShiftTurns(stage)))) {
    const n = timeShiftTurns(stage);
    assert.ok(stage.hopeless, stage.id);
    assert.ok(
      stage.board.every(row => row.includes("#")),
      stage.id
    );
    // 회색 줄은 빈칸을 모두 채워야 지워진다. 빈칸이 앞 턴들의 블록 칸(턴마다 2개 × 4칸)보다 많으면 셈만으로 충분하고,
    // 아니면 모든 기록·현재 배치를 찾아본다(5수 단계는 수십 초 걸린다)
    const holes = stage.board.join("").split(".").length - 1;
    if (holes <= 8 * (n - 1)) assert.equal(earliestFinish(stage, n - 1), null, stage.id);
  }
});
