// 첫 스프린트 안내, 이어서 하기, 다시 그리기
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { clickHomeMode } from "../helpers/ui-scenarios.mjs";
import { verifyReplay } from "../../js/replay/replay.js";
import { findMode } from "../../js/modes/index.js";
import {
  url,
  openPage,
  text,
  visible,
  playReplayFrames,
  openList,
  startMode,
  runKeys,
  clickHome,
} from "../helpers/app-harness.mjs";

test("첫 스프린트: 설정된 키를 안내하고 새로고침 후 이미 익힌 동작은 다시 안내하지 않는다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, keymap: { HARD: ["KeyV"] } })
      );
    },
    undefined,
    { frameClock: true }
  );
  const currentHint = () => page.locator(".sprint-guide-step:visible");
  const press = code => runKeys(page, [[code, 1]]);
  try {
    await startMode(page, "sprint40");
    const board = await page.locator("#board").boundingBox();
    assert.equal(await currentHint().getAttribute("data-event"), "move");
    await press("ArrowLeft");
    assert.equal(await currentHint().getAttribute("data-event"), "rotate");
    await page.click("#pause-game");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await page.click("#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    assert.equal(await currentHint().getAttribute("data-event"), "rotate");
    await press("ArrowUp");
    assert.equal(await currentHint().getAttribute("data-event"), "hardDrop");
    assert.equal(await currentHint().locator("kbd").textContent(), "V");
    await press("KeyV");
    assert.equal(await visible(page, "sprint-guide"), false);
    assert.deepEqual(await page.locator("#board").boundingBox(), board, "안내가 사라져도 보드는 움직이지 않는다");
    for (let i = 0; i < 40 && !(await visible(page, "results")); i++) await press("KeyV");
    await page.locator('#results [data-action="retry"]').click();
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
    assert.equal(await visible(page, "sprint-guide"), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("첫 스프린트: 작은 터치 화면에서 안내와 다시 하기·자유 연습을 이용한다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { viewport: { width: 320, height: 568 }, hasTouch: true, frameClock: true }
  );
  const currentHint = () => page.locator(".sprint-guide-step:visible");
  const tap = async action => {
    await page.locator(`[data-touch="${action}"]`).tap({ timeout: 3000 });
    await page.evaluate(() => window.advanceFrame());
  };
  try {
    await startMode(page, "sprint40");
    assert.equal(await currentHint().getAttribute("data-event"), "move");
    assert.equal(await currentHint().locator("svg").count(), 2);
    await tap("LEFT");
    await currentHint().and(page.locator('[data-event="rotate"]')).waitFor();
    await tap("CW");
    await currentHint().and(page.locator('[data-event="hardDrop"]')).waitFor();
    for (let i = 0; i < 40 && !(await visible(page, "results")); i++) await tap("HARD");
    assert.equal(await page.locator("body").getAttribute("data-screen"), "results");
    assert.match(await text(page, "results-metric"), /^40줄 중 \d+줄$/);
    const retry = page.locator('#results [data-action="retry"]');
    const practice = page.locator("#results-free-practice");
    assert.ok(await retry.evaluate(el => el.offsetWidth >= el.parentElement.clientWidth), "다시 하기는 한 줄 전체");
    await practice.tap();
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
    assert.match(await text(page, "session-title"), /자유 쌓기/);
    await page.locator('[data-touch="PAUSE"]').tap();
    await page.click('#pause [data-action="menu"]');
    await page.click('[data-confirm="ok"]');
    await page.locator("#practice[open]").waitFor();
    await page.keyboard.press("Escape");
    await startMode(page, "sprint40");
    assert.equal(await visible(page, "sprint-guide"), false, "두 번째 스프린트에는 안내가 없다");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("이어서 하기: 일곱 기본 모드에서 새로고침 뒤 같은 보드와 시간을 복원한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      if (!localStorage.getItem("tetrisharp:settings"))
        localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "short" } }));
    },
    undefined,
    { frameClock: true }
  );
  const advance = n =>
    page.evaluate(n => {
      for (let i = 0; i < n; i++) window.advanceFrame();
    }, n);
  const snapshot = () => page.locator("#board").evaluate(canvas => canvas.toDataURL());
  try {
    for (const id of ["sprint40", "marathon", "ultra", "master", "dig", "survival", "endless"]) {
      await clickHomeMode(page, id);
      await advance(24);
      await page.keyboard.press("Space");
      await advance(4);
      await page.click("#pause-game");
      await advance(30);
      const board = await snapshot();
      const time = await text(page, "hud-time");
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      assert.equal(await visible(page, "continue-run"), true, id);
      await page.click("#continue-run");
      assert.equal(await page.locator("body").getAttribute("data-screen"), "countdown", id);
      await advance(1);
      assert.equal(await snapshot(), board, id);
      assert.equal(await text(page, "hud-time"), time, id);
      await page.click("#go-home");
      await page.click('[data-confirm="ok"]');
      assert.equal(await visible(page, "continue-run"), false, id);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("이어서 하기: CPU 대전에서 새 창으로 이어도 양쪽 보드와 결과 리플레이가 유지된다", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(
    seed => {
      Math.random = () => seed / 2 ** 32;
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    },
    fixture.replay.seed,
    { frameClock: true }
  );
  const images = page => page.evaluate(() => ["board", "cpu-board"].map(id => document.getElementById(id).toDataURL()));
  try {
    await page.click('[data-mode="versus"]');
    await page.click('#versus [data-level="easy"]');
    await playReplayFrames(page, fixture.replay.inputs, 0, 241);
    await page.click("#pause-game");
    await page.evaluate(() => {
      for (let i = 0; i < 30; i++) window.advanceFrame();
    });
    const before = await images(page);
    await page.close();
    const reopened = await context.newPage();
    reopened.on("pageerror", error => errors.push(error.message));
    await reopened.goto(url);
    await reopened.click("#continue-run");
    await reopened.evaluate(() => window.advanceFrame());
    assert.deepEqual(await images(reopened), before);
    await playReplayFrames(reopened, fixture.replay.inputs, 241, 500, 0, true);
    await reopened.locator('#results [data-action="watch"]').click();
    assert.equal(await visible(reopened, "replay-cpu-board"), true);
    await reopened.locator('[data-replay="exit"]').click();
    await reopened.keyboard.press("Escape");
    assert.equal(await visible(reopened, "continue-run"), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("이어서 하기: 튜토리얼 힌트와 자유 연습 되돌리기를 복원한다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const advance = n =>
    page.evaluate(n => {
      for (let i = 0; i < n; i++) window.advanceFrame();
    }, n);
  try {
    await openList(page, "#open-practice");
    await page.click('[data-drill="downstack"]');
    await page.click('[data-downstack="downstack-1"]');
    await advance(1);
    await page.click("#downstack-hint");
    await page.click("#downstack-hint");
    const hint = await text(page, "downstack-status");
    assert.ok(hint);
    await page.reload();
    await page.click("#continue-run");
    assert.equal(await text(page, "downstack-status"), hint);
    await page.click("#go-home");
    await page.click('[data-confirm="ok"]');

    await openList(page, "#open-practice");
    await page.click('[data-drill="free"]');
    await advance(2);
    await page.keyboard.press("Space");
    await advance(10);
    await page.keyboard.press("Space");
    await advance(10);
    await page.keyboard.press("KeyU");
    await advance(2);
    const placed = await text(page, "hud-pieces");
    await page.reload();
    await page.click("#continue-run");
    await advance(1);
    assert.equal(await text(page, "hud-pieces"), placed);
    await page.keyboard.press("KeyU");
    await advance(1);
    assert.equal(Number(await text(page, "hud-pieces")), Number(placed) - 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("이어서 하기: 날짜 도전, 최고 기록과 달리기, 리플레이 장면 연습도 복원한다", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(
    ({ replay, record }) => {
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
      localStorage.setItem("tetrisharp:replay:last", JSON.stringify(replay));
      localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [record] }));
      localStorage.setItem("tetrisharp:replay:best", JSON.stringify({ "sprint40|modern": [replay] }));
    },
    fixture,
    { frameClock: true }
  );
  const advance = n =>
    page.evaluate(n => {
      for (let i = 0; i < n; i++) window.advanceFrame();
    }, n);
  const restore = async () => {
    await page.reload();
    await page.click("#continue-run");
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  };
  const discard = async () => {
    await page.click("#go-home");
    await page.click('[data-confirm="ok"]');
  };
  try {
    await clickHomeMode(page, "daily");
    await page.click("#daily-start");
    await advance(12);
    const daily = await text(page, "session-title");
    await restore();
    assert.equal(await text(page, "session-title"), daily);
    await discard();

    // 내 기록과 달리기는 기록 대화상자에서 시작한다
    await clickHome(page, "#open-records");
    await page.click("#records-race");
    await advance(90);
    const race = await page.locator("#race-progress").evaluate(el => el.value);
    assert.ok(race > 0);
    await restore();
    assert.equal(await page.locator("#race-progress").evaluate(el => el.value), race);
    await discard();

    await clickHome(page, "#watch-last");
    await page.locator("#replay-progress").fill("133");
    await page.click('[data-replay="practice"]');
    await advance(20);
    const scene = await text(page, "scene-practice-status");
    await restore();
    assert.equal(await text(page, "scene-practice-status"), scene);
    await page.click('[data-action="scene-exit"]');
    assert.equal(await page.locator("#replay-progress").inputValue(), "133");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("이어서 하기: 새 판을 취소한 뒤 Sprint를 완주하면 기록과 리플레이가 일치한다", async () => {
  const { replay } = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(
    seed => {
      Math.random = () => seed / 2 ** 32;
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    },
    replay.seed,
    { frameClock: true }
  );
  try {
    await startMode(page, "sprint40");
    await playReplayFrames(page, replay.inputs, 0, 241);
    await page.reload();
    // 저장된 판이 있으면 앱 안의 확인 대화상자로 묻는다(브라우저 확인창 아님). 닫기 = 취소
    await page.click('[data-mode="endless"]');
    await page.locator("#ask").waitFor({ state: "visible" });
    assert.match(await page.locator("#ask").textContent(), /저장된 판을 지울까요/);
    await page.click("#ask-cancel");
    assert.equal(await visible(page, "continue-run"), true);
    await page.click("#continue-run");
    await playReplayFrames(page, replay.inputs, 241, replay.result.frames);
    assert.equal(await page.locator("body").getAttribute("data-screen"), "results");
    const stored = await page.evaluate(() => ({
      replay: JSON.parse(localStorage.getItem("tetrisharp:replay:last")),
      records: JSON.parse(localStorage.getItem("tetrisharp:records"))["sprint40|modern"],
    }));
    assert.equal(stored.replay.result.frames, replay.result.frames);
    assert.equal(stored.records.length, 1);
    assert.equal(stored.records[0].frames, replay.result.frames);
    assert.equal(verifyReplay(stored.replay, findMode).ok, true);
    await page.reload();
    assert.equal(await visible(page, "continue-run"), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("보드가 멈추면 다시 그리지 않고, 남은 효과와 화면 크기 변경은 반영한다", async () => {
  const { context, page, errors } = await openPage(
    () => {
      localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
      window.boardPaints = 0;
      const clearRect = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.id === "board") window.boardPaints++;
        return clearRect.apply(this, args);
      };
    },
    undefined,
    { frameClock: true }
  );
  const advance = count =>
    page.evaluate(count => {
      for (let i = 0; i < count; i++) window.advanceFrame();
      return window.boardPaints;
    }, count);
  const image = () => page.locator("#board").evaluate(canvas => canvas.toDataURL());
  try {
    const menuPaints = await advance(1);
    assert.equal(menuPaints, 1);
    assert.equal(await advance(12), menuPaints);

    await startMode(page, "sprint40");
    await advance(1);
    const beforeDrop = await image();
    await page.keyboard.press("Space");
    const dropPaints = await advance(1);
    assert.notEqual(await image(), beforeDrop);
    await page.click("#pause-game");
    const settledPaints = await advance(30);
    assert.ok(settledPaints > dropPaints, "일시정지 직전의 착지 효과를 마무리한다");
    const settled = await image();
    assert.equal(await advance(12), settledPaints);
    assert.equal(await image(), settled);

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await advance(1), settledPaints + 1);
    assert.notEqual(await image(), settled);
    assert.equal(await advance(12), settledPaints + 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
