// 기록·통계·업적·백업
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { keysFor, solvePuzzle } from "../helpers/puzzle-solve.mjs";
import { PUZZLES } from "../../js/modes/puzzles.js";
import { auditInPage } from "../helpers/ui-audit.mjs";
import {
  dir,
  html,
  url,
  browser,
  openPage,
  choose,
  text,
  visible,
  playReplayFrames,
  openList,
  startMode,
  clickHome,
} from "../helpers/app-harness.mjs";

test("기록 화면: 표는 늘 10줄, 조건을 바꿔도 크기가 그대로, 저장된 기록이 1위에 보인다", async () => {
  const { context, page, errors } = await openPage(() => {
    const entry = {
      frames: 3600,
      lines: 40,
      pieces: 101,
      splits: [900, 1800, 2700, 3600],
      date: "2026-11-01T00:00:00.000Z",
    };
    localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [entry] }));
  });
  await clickHome(page, "#open-records");
  assert.equal(await page.locator("#records").isVisible(), true);
  assert.equal(await page.locator(".records-table tbody tr").count(), 10);
  const size = () =>
    page.evaluate(() => {
      const r = document.getElementById("records").getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
  await choose(page, "records-mode", "sprint40");
  await choose(page, "records-rules", "modern");
  const before = await size();
  assert.match(await page.locator(".records-table tbody tr").first().textContent(), /1:00\.00/);
  assert.equal(await page.locator("#records-watch").isDisabled(), true, "리플레이가 없으면 비활성");
  await choose(page, "records-mode", "marathon");
  assert.deepEqual(await size(), before, "조건을 바꿔도 크기 그대로");
  assert.equal(await page.locator(".records-empty").isVisible(), true);
  await page.click("#records-close");

  // 그 기록이 PB라 Sprint를 시작하면 PB 대비 칸이 준비된다(구간 전에는 —)
  await startMode(page, "sprint40");
  assert.equal(await text(page, "hud-split"), "—");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Sprint 구간에서 뒤처지다가 앞서면 기록 칸을 한 번 강조한다", async () => {
  const { replay, record } = JSON.parse(
    fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8")
  );
  record.splits = [120, 270, 390, 455];
  const { context, page, errors } = await openPage(
    ({ seed, record }) => {
      Math.random = () => seed / 2 ** 32;
      localStorage.setItem(
        "tetrisharp:settings",
        JSON.stringify({ access: { countdown: "off" }, visual: { effects: "full" } })
      );
      localStorage.setItem("tetrisharp:records", JSON.stringify({ "sprint40|modern": [record] }));
      window.leadPulses = 0;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('[data-hud="split"]') && options?.id === "split-lead") window.leadPulses++;
        return animate.call(this, frames, options);
      };
    },
    { seed: replay.seed, record },
    { frameClock: true }
  );
  try {
    await startMode(page, "sprint40");
    await playReplayFrames(page, replay.inputs, 0, 145);
    assert.equal(await page.locator("#hud-split").getAttribute("data-ahead"), "false");
    assert.equal(await page.evaluate(() => window.leadPulses), 0);
    await playReplayFrames(page, replay.inputs, 145, 290);
    assert.equal(await page.locator("#hud-split").getAttribute("data-ahead"), "true");
    assert.equal(await page.evaluate(() => window.leadPulses), 1);
    assert.equal(
      await page.locator('[data-hud="split"]').evaluate(el => {
        const pulse = el.getAnimations().find(animation => animation.id === "split-lead");
        pulse.currentTime = 0;
        return getComputedStyle(el).outlineStyle;
      }),
      "solid"
    );
    await playReplayFrames(page, replay.inputs, 290, 420);
    assert.equal(await page.evaluate(() => window.leadPulses), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("Sprint 최고 기록과 달리기: 같은 규칙에서 시작하고 상대 진행을 같이 멈춘다", async () => {
  // 실제 엔진에서 입력을 기록해 완주한 판.
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));
  const { context, page, errors } = await openPage(({ replay, record }) => {
    const key = "sprint40|modern";
    localStorage.setItem("tetrisharp:records", JSON.stringify({ [key]: [record] }));
    localStorage.setItem("tetrisharp:replay:best", JSON.stringify({ [key]: [replay] }));
  }, fixture);
  // 기록 대화상자: 최고 기록 리플레이가 있는 모드·규칙에서만 "최고 기록과 달리기"가 보인다
  await clickHome(page, "#open-records");
  await choose(page, "records-rules", "retro");
  assert.equal(await page.locator("#records-race").count(), 0, "Retro 최고 기록은 없다");
  await choose(page, "records-rules", "modern");
  await choose(page, "records-mode", "ultra");
  assert.equal(await page.locator("#records-race").count(), 0, "Ultra 최고 기록은 없다");
  await choose(page, "records-mode", "sprint40");
  await page.click("#records-race");
  assert.equal(await visible(page, "race-board"), true);
  await page.waitForFunction(() => document.getElementById("race-progress").value > 0);
  await page.click("#pause-game");
  const progress = () => page.locator("#race-progress").evaluate(element => element.value);
  const pausedAt = await progress();
  await page.waitForTimeout(500);
  assert.equal(await progress(), pausedAt);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await visible(page, "race-panel"), true);
  assert.equal(await visible(page, "race-board"), false);
  await page.click('#pause [data-action="retry"]');
  await page.click('[data-confirm="ok"]');
  assert.equal(await progress(), 0);
  await page.waitForFunction(() => document.body.dataset.screen === "play");

  for (let i = 0; i < 25 && !(await visible(page, "results")); i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(25);
  }
  assert.match(await text(page, "race-result"), /끝까지 가지 못했어요/);
  await page.keyboard.press("Escape");
  assert.equal(await visible(page, "race-panel"), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("기록 이름을 저장하고 플레이하면 그 기록에 당시 이름이 남는다", async () => {
  const { context, page, errors } = await openPage();
  await clickHome(page, "#open-records");
  await page.fill("#record-player-name", "  도윤  ");
  await page.getByRole("button", { name: "플레이어 이름 저장" }).click();
  assert.equal(await page.locator("#record-player-name").inputValue(), "도윤");
  await page.click("#records-close");

  // 너무 일찍 끝난 판은 기록에 남지 않는다 → Survival은 피스 10개를 넘겨 막히면 남는다
  await startMode(page, "survival");
  for (let i = 0; i < 60 && !(await visible(page, "results")); i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(25);
  }
  assert.equal(await visible(page, "results"), true);
  await page.keyboard.press("Escape");
  await clickHome(page, "#open-records");
  await choose(page, "records-mode", "survival");
  assert.equal(await page.locator(".record-player").first().textContent(), "도윤");

  await page.fill("#record-player-name", "친구");
  await page.locator("#record-player-name").press("Enter");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await clickHome(page, "#open-records");
  await choose(page, "records-mode", "survival");
  assert.equal(await page.locator("#record-player-name").inputValue(), "친구");
  assert.equal(await page.locator(".record-player").first().textContent(), "도윤");
  assert.deepEqual(errors, []);
  await context.close();
});

test("통계: 결과 화면에서 열면 이번 판 통계가 보인다", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "endless");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  await page.click("#results-more summary");
  await page.click('[data-action="stats"]');
  assert.equal(await page.locator("#stats").isVisible(), true);
  const body = await page.locator("#stats").textContent();
  assert.match(body, /T-SPIN DOUBLE/);
  assert.match(body, /키 입력/);
  await page.click("#stats-close");
  assert.equal(await visible(page, "results"), true, "닫으면 결과 화면 그대로");
  assert.deepEqual(errors, []);
  await context.close();
});

test("전체 흐름: Survival 한 판 → 결과·새 기록 → 기록표 리플레이 → 백업 저장 → 지우고 백업 불러오기", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "survival");
  assert.equal(await text(page, "hud-lines-label"), "받을 쓰레기");
  for (let i = 0; i < 60 && !(await visible(page, "results")); i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(20);
  }
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 5000 });
  assert.equal(await text(page, "results-title"), "게임 오버");
  assert.equal(await page.locator("#results-badge").evaluate(e => e.classList.contains("is-invisible")), false);
  assert.match(await page.locator("#results-extra").textContent(), /순위1위/);
  await page.keyboard.press("Escape");

  // 기록표: 1위 기록과 그 리플레이
  await clickHome(page, "#open-records");
  await choose(page, "records-mode", "survival");
  assert.equal(await page.locator(".records-table tbody tr.is-empty").count(), 9);
  assert.equal(await page.locator("#records-watch").isDisabled(), false);
  await page.click("#records-watch");
  assert.equal(await visible(page, "replay-bar"), true);
  await page.click('[data-replay="exit"]');
  assert.equal(await visible(page, "menu"), true);

  // 백업 저장
  // 백업은 설정의 데이터 탭에 있다
  await page.click("#open-settings");
  await page.click('#settings .dialog-tabs [data-value="data"]');
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-backup")]);
  assert.match(await text(page, "settings-notice"), /백업 파일로 저장했어요/, "결과는 설정의 알림 칸에");
  await page.keyboard.press("Escape");
  const file = path.join(dir, "backup.json");
  await download.saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(backup.kind, "backup");
  assert.equal(backup.data.records["survival|modern"].length, 1);

  // 이 브라우저의 저장 데이터를 지우고 백업을 불러온다
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.equal(await page.locator('[data-mode="survival"] .mode-best').textContent(), "");
  await page.setInputFiles("#backup-file", file);
  await page.click("#ask-ok");
  await page.waitForFunction(() => /백업을 불러왔어요/.test(document.getElementById("menu-notice")?.textContent ?? ""));
  assert.match(await page.locator('[data-mode="survival"] .mode-best').textContent(), /최고 기록/);
  assert.equal(await page.locator("#watch-last").isDisabled(), false, "마지막 판 리플레이도 돌아온다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("네트워크 없이 단일 HTML에서 백업을 확인하고 안전하게 복원한다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", offline: true });
  const { replay, record } = JSON.parse(
    fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8")
  );
  const backup = {
    app: "tetri-sharp",
    kind: "backup",
    v: 1,
    date: "2026-01-01T00:00:00Z",
    data: {
      settings: { access: { countdown: "off" } },
      records: { "sprint40|modern": [record] },
      "replay:best": { "sprint40|modern": [replay] },
      "replay:last": replay,
    },
  };
  const file = { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) };
  const ready = page => page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  const best = page => page.locator('[data-mode="sprint40"] .mode-best').textContent();
  const errors = [];
  const extraRequests = [];
  await context.route("**/*", route => {
    if (route.request().url() === url) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    extraRequests.push(route.request().url());
    return route.abort();
  });
  try {
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url);
    await ready(page);
    await startMode(page, "sprint40");
    await page.reload();
    await ready(page);

    await page.evaluate(() => localStorage.setItem("tetrisharp:practice:progress", '{"intro-1":"clear"}'));
    await page.setInputFiles("#backup-file", { ...file, buffer: Buffer.from("{") });
    await page.waitForFunction(() => document.getElementById("menu-notice")?.textContent.includes("읽을 수 없는"));

    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "tetrisharp:restore") throw new DOMException("quota", "QuotaExceededError");
        return setItem.call(this, key, value);
      };
    });

    await page.setInputFiles("#backup-file", file);
    await page.locator("#ask").waitFor({ state: "visible" });
    const messages = [await page.locator("#ask .ask-body").textContent()];
    await page.click("#ask-ok");
    await page.waitForFunction(() => document.getElementById("menu-notice")?.textContent.includes("저장하지 못했어요"));
    assert.match(messages[0], /기록 1개, 리플레이 2개/);
    assert.match(messages[0], /퍼즐 완료 0개 · 훈련 완료 0개 · 스프린트 시도 0개/);
    assert.equal(await best(page), "");
    assert.equal(await page.locator("#watch-last").isDisabled(), true);

    await page.reload();
    await ready(page);
    await page.setInputFiles("#backup-file", file);
    await page.click("#ask-ok");
    await page.waitForFunction(() => document.getElementById("menu-notice")?.textContent.includes("백업을 불러왔어요"));
    await page.reload();
    await ready(page);
    assert.match(await best(page), /최고 기록/);
    // 백업에 없는 진행도는 비운다
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:practice:progress")), null);
    await clickHome(page, "#watch-last");
    assert.equal(await visible(page, "replay-bar"), true);
    await page.click('[data-replay="exit"]');
    await clickHome(page, "#continue-run");
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    assert.deepEqual(errors, []);
    assert.deepEqual(extraRequests, []);
  } finally {
    await context.close();
  }
});

test("Survival 목표는 30초에 갱신되고, 같은 시드 재도전 결과는 이전 최고와 비교한다", async () => {
  const { context, page, errors } = await openPage(
    () => localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } })),
    undefined,
    { frameClock: true }
  );
  const topOut = () =>
    page.evaluate(() => {
      for (let i = 0; i < 80 && document.body.dataset.screen === "play"; i++) {
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", cancelable: true }));
        window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", cancelable: true }));
        window.advanceFrame();
      }
    });
  const last = () => page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:replay:last")));
  try {
    await startMode(page, "survival");
    await topOut();
    assert.equal(await text(page, "race-result"), "첫 목표 0:30 미달성");
    const first = await last();
    assert.equal(first.mode, "survival");
    assert.ok(first.result.frames < 1800);

    await page.click("#survival-retry-seed");
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
    await page.evaluate(() => {
      for (let i = 0; i < 1799; i++) window.advanceFrame();
    });
    assert.equal(await text(page, "hud-time"), "0:29.98");
    assert.equal(await text(page, "hud-survival-goal"), "0:30");
    await page.evaluate(() => window.advanceFrame());
    assert.equal(await text(page, "hud-survival-goal"), "1:00");
    await topOut();
    const second = await last();
    assert.equal(second.seed, first.seed);
    assert.deepEqual(second.rules, first.rules);
    const delta = ((second.result.frames - first.result.frames) / 60).toFixed(2);
    assert.equal(await text(page, "race-result"), `0:30 구간 달성 · 이전 최고보다 ${delta}초 더 버팀`);
    const stored = await page.evaluate(() => localStorage.getItem("tetrisharp:records"));
    await page.click("#survival-rescue");
    assert.equal(await page.locator("body").getAttribute("data-scene-practice"), "rescue");
    await page.evaluate(() => window.advanceFrame());
    const startTime = await text(page, "hud-time");
    assert.ok(startTime.startsWith("0:30."));
    assert.ok(await visible(page, "hud-lines"));
    await topOut();
    assert.match(await text(page, "scene-result-title"), /^(더 버텼어요|덜 버텼어요|같은 시간)$/);
    assert.match(await text(page, "scene-result-best"), /막은 쓰레기 줄 차이/);
    await page.setViewportSize({ width: 560, height: 320 });
    for (const button of await page.locator("#scene-result .actions-row button").all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 560 && box.y + box.height <= 320);
    }
    await page.click('#scene-result [data-action="scene-retry"]');
    await page.evaluate(() => window.advanceFrame());
    assert.ok((await text(page, "hud-time")).startsWith("0:30."));
    assert.deepEqual(await last(), second);
    assert.equal(await page.evaluate(() => localStorage.getItem("tetrisharp:records")), stored);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("업적: 이룬 판의 결과 화면에 알리고, 첫 화면 개수와 업적 대화상자에 남는다", async () => {
  // 판 비우기 장에서 1단계만 남겨 두고 1단계를 푼다
  const others = PUZZLES.filter(p => p.kind === "pc" && p.number !== 1).map(p => p.id);
  const { context, page, errors } = await openPage(rest => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    localStorage.setItem("tetrisharp:puzzle:cleared", JSON.stringify(rest));
  }, others);
  assert.match(await text(page, "achievement-progress"), /^0 \/ \d+$/);
  await openList(page, "#open-puzzles");
  await page.click('[data-puzzle="1"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  for (const key of keysFor(solvePuzzle(PUZZLES[0]))) {
    await page.keyboard.press(key);
    await page.waitForTimeout(20);
  }
  await page.waitForFunction(() => !document.getElementById("results")?.hidden, null, { timeout: 3000 });
  assert.equal(await text(page, "results-achievements"), "업적 달성 · 판 비우기 장");
  await page.keyboard.press("Escape");
  // 퍼즐을 마치고 나오면 퍼즐 목록이 열린다 → 닫으면 첫 화면
  await page.waitForFunction(() => document.getElementById("puzzles")?.open);
  await page.keyboard.press("Escape");
  assert.match(await text(page, "achievement-progress"), /^1 \/ \d+$/);
  await clickHome(page, "#open-achievements");
  assert.equal(await page.locator('#achievements [data-achievement="puzzle-pc"].is-done').count(), 1);
  assert.equal(await page.locator('#achievements [data-achievement="puzzle-all"].is-done').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("업적: 맞춤 규칙 판은 결과에 '플레이 업적만 쌓여요'를 알려 주고, 업적 목록에도 적는다", async () => {
  const { context, page, errors } = await openPage(() =>
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }))
  );
  await page.click('[data-rules="custom"]');
  await startMode(page, "sprint40");
  // 가운데에 계속 떨어뜨려 금방 막힌다
  for (let i = 0; i < 40 && (await page.locator("#results").isHidden()); i++) {
    await page.keyboard.press("Space");
    await page.waitForTimeout(30);
  }
  await page.waitForFunction(() => !document.getElementById("results")?.hidden);
  assert.equal(await text(page, "results-achievements"), "맞춤 규칙 판은 플레이 업적만 쌓여요");
  await page.click('#results [data-action="menu"]');
  await clickHome(page, "#open-achievements");
  assert.match(await page.locator("#achievements .notice-slot").textContent(), /플레이 업적은 모든 규칙/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("기록 추이 그래프: 판이 0·1·50개여도 크기가 같고, 네 화면·두 언어·두 글꼴에서 넘치지 않는다", async () => {
  const problems = [];
  for (const locale of ["ko-KR", "en-US"]) {
    const { context, page, errors } = await openPage(
      () => {
        const run = (value, i) => ({ value, date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString() });
        localStorage.setItem(
          "tetrisharp:records:trend",
          JSON.stringify({
            "master|modern": Array.from({ length: 50 }, (_, i) => run(i === 7 ? 999 : 100 + i * 9, i)),
            "sprint40|modern": [run(3600, 0)],
            "marathon|modern": "깨진 값",
          })
        );
      },
      undefined,
      { locale }
    );
    await clickHome(page, "#open-records");
    const trend = page.locator("#records-trend");
    const heights = [];
    for (const [mode, points] of [
      ["marathon", 0],
      ["sprint40", 1],
      ["master", 50],
    ]) {
      await choose(page, "records-mode", mode);
      assert.equal(await trend.locator(".trend-last").count(), points ? 1 : 0);
      assert.equal(await trend.locator(".trend-line").count(), points > 1 ? 1 : 0);
      assert.ok((await trend.locator("svg").getAttribute("aria-label")).length > 10);
      heights.push((await trend.boundingBox()).height);
    }
    assert.deepEqual(heights, [heights[0], heights[0], heights[0]], locale);
    assert.match(await trend.textContent(), locale === "ko-KR" ? /높을수록.*레벨 999/ : /higher is better.*999/);
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [844, 390],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await trend.scrollIntoViewIfNeeded();
      for (const font of ["", ':root { --font-ui: "DejaVu Sans"; }']) {
        const style = font ? await page.addStyleTag({ content: font }) : null;
        await page.waitForTimeout(50);
        const found = await page.evaluate(auditInPage);
        problems.push(...found.map(p => `${locale} ${width}×${height} ${font && "DejaVu"}: ${p}`));
        await style?.evaluate(node => node.remove());
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  assert.deepEqual(problems, []);
});
