// 결과 카드: 네 크기에서 접힌 카드가 안쪽 스크롤·가림·잘림 없이 한 번에 보이고, 펼치면 본문만 스크롤한다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  url,
  browser,
  openList,
  openPage,
  playReplayFrames,
  runKeys,
  startMode,
  clickHome,
} from "../helpers/app-harness.mjs";
import { keysFor, solvePuzzle } from "../helpers/puzzle-solve.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { PUZZLES } from "../../js/modes/puzzles.js";

const { replay, record } = JSON.parse(fs.readFileSync(new URL("../fixtures/sprint-pb.json", import.meta.url), "utf8"));

/** 터치 여부가 같은 크기는 한 번 만든 결과 화면의 창 크기만 바꿔 가며 본다 */
const GROUPS = [
  { touch: false, sizes: [[1440, 900]] },
  {
    touch: true,
    sizes: [
      [390, 844],
      [360, 640],
      [844, 390],
    ],
  },
];

/** 시계를 손으로 돌리는 창. storage는 처음 저장할 값(접두사 없이) */
const open = async ({ touch, size: [width, height], locale, storage, random }) => {
  const context = await browser.newContext({
    locale,
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
  });
  await context.addInitScript(
    ({ storage, random }) => {
      let now = 0;
      let callbacks = [];
      Object.defineProperty(performance, "now", { value: () => now });
      window.requestAnimationFrame = fn => callbacks.push(fn);
      window.advanceFrame = () => {
        now += 1000 / 60 + 0.0001;
        const current = callbacks;
        callbacks = [];
        for (const callback of current) callback(now);
      };
      if (random !== null) Math.random = () => random;
      for (const [key, value] of Object.entries(storage))
        localStorage.setItem(`tetrisharp:${key}`, JSON.stringify(value));
    },
    { storage: { settings: { access: { countdown: "off" } }, ...storage }, random }
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  return { context, page, errors };
};

const advance = (page, n = 2) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);
const press = async (page, code) => {
  await runKeys(page, [[code, 1]]);
};
const toResults = async (page, code = "Space", limit = 80) => {
  for (let i = 0; i < limit && (await page.evaluate(() => document.body.dataset.screen)) !== "results"; i++)
    await press(page, code);
  await advance(page);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "results");
};

/** 창 안에서 보이는 것: 잘림·가림·스크롤. 문제마다 한 줄 */
const cardProblems = () => {
  const problems = [];
  const panel = document.getElementById("results");
  const card = panel.querySelector(".results-card");
  const content = panel.querySelector(".results-content");
  for (const [name, el] of [
    ["패널", panel],
    ["카드", card],
    ["본문", content],
  ]) {
    if (el.scrollHeight > el.clientHeight + 1)
      problems.push(`${name} 세로 스크롤 ${el.scrollHeight}>${el.clientHeight}`);
    if (el.scrollWidth > el.clientWidth + 1) problems.push(`${name} 가로 넘침 ${el.scrollWidth}>${el.clientWidth}`);
  }
  const box = card.getBoundingClientRect();
  const items = card.querySelectorAll("p, h2, dt, dd, summary, button");
  for (const el of items) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const name = `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 20)}"`;
    if (r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.right > box.right + 1)
      problems.push(`카드 밖 · ${name}`);
    if (r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1)
      problems.push(`화면 밖 · ${name}`);
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(el.contains(hit) || hit.contains(el))) problems.push(`가림 · ${name}`);
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) problems.push(`글자 넘침 · ${name}`);
  }
  return problems;
};

/** 주 버튼과 보조 줄이 화면 안에서 눌리는가 */
const actionProblems = () =>
  [...document.querySelectorAll("#results .results-card .actions button")]
    .filter(el => el.checkVisibility())
    .flatMap(el => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const inside = r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
      return inside && hit && el.contains(hit) ? [] : [el.textContent.trim()];
    });

const layout = () => {
  const stats = document.getElementById("results-stats");
  const rect = el => el.getBoundingClientRect();
  const names = [...stats.querySelectorAll("dt")];
  const values = [...stats.querySelectorAll("dd")];
  const actions = document.querySelector("#results .results-card .actions");
  const buttons = [...actions.querySelectorAll("button")].filter(el => el.checkVisibility());
  const nav = buttons.filter(el => ["menu", "watch", "export"].includes(el.dataset.action));
  return {
    names: names.map(el => el.textContent),
    values: values.map(el => el.textContent),
    columns: new Set(names.map(el => Math.round(rect(el).left))).size,
    rows: new Set(values.map(el => Math.round(rect(el).top))).size,
    below: names.every((el, i) => rect(values[i]).top >= rect(el).bottom - 1),
    first: buttons[0].dataset.action,
    firstPrimary: buttons[0].classList.contains("btn-primary"),
    firstWide: rect(buttons[0]).width >= rect(actions).width - 1,
    nav: nav.map(el => el.dataset.action),
    navRows: new Set(nav.map(el => Math.round(rect(el).top))).size,
    wrapped: nav
      .map(el => el.querySelector(".btn-label"))
      .filter(el => rect(el).height > parseFloat(getComputedStyle(el).lineHeight) * 1.5)
      .map(el => el.textContent),
    buttons: buttons.map(el => el.id || el.dataset.action),
    open: document.querySelectorAll("#results details[open]").length,
    nested: document.querySelectorAll("#results details details").length,
  };
};

/**
 * 결과 화면 하나를 네 크기에서 확인한다.
 * @param {(page: import("playwright").Page) => Promise<void>} drive 메뉴에서 결과 화면까지
 * @param {(seen: ReturnType<typeof layout>, page: import("playwright").Page) => void | Promise<void>} check
 */
const eachSize = async (drive, check, { locale = "ko-KR", storage = {}, random = null, groups = GROUPS } = {}) => {
  for (const { touch, sizes } of groups) {
    const { context, page, errors } = await open({ touch, size: sizes[0], locale, storage, random });
    try {
      await drive(page);
      // 결과가 뜨면 포커스는 버튼이 아니라 패널에
      assert.equal(await page.evaluate(() => document.activeElement?.id), "results");
      for (const [width, height] of sizes) {
        const where = `${width}×${height}`;
        await page.setViewportSize({ width, height });
        await advance(page);
        const seen = await page.evaluate(layout);
        assert.equal(seen.open, 0, `접힌 상태 · ${where}`);
        assert.equal(seen.nested, 0, "details 안에 details가 없다");
        assert.deepEqual(await page.evaluate(cardProblems), [], `접힌 카드 · ${where}`);
        assert.deepEqual(await page.evaluate(auditInPage), [], `UI 검수 · ${where}`);
        assert.equal(seen.firstPrimary, true, `첫 버튼이 주 버튼 · ${where}`);
        assert.equal(seen.firstWide, true, `주 버튼은 한 줄 전체 · ${where}`);
        assert.equal(seen.navRows, 1, `보조 버튼은 한 줄 · ${where}`);
        assert.deepEqual(seen.wrapped, [], `보조 버튼 글자가 꺾이지 않는다 · ${where}`);
        await check(seen, page);

        // 펼치면 본문만 스크롤하고 주 버튼과 보조 줄은 계속 보인다
        await page.click("#results-more > summary");
        const opened = await page.evaluate(() => {
          const over = el => el.scrollHeight > el.clientHeight + 1;
          return {
            panel: over(document.getElementById("results")),
            card: over(document.querySelector("#results .results-card")),
          };
        });
        assert.deepEqual(opened, { panel: false, card: false }, `펼쳐도 본문만 스크롤 · ${where}`);
        assert.deepEqual(await page.evaluate(actionProblems), [], `펼친 뒤 버튼 · ${where}`);
        await page.locator('#results [data-action="stats"]').scrollIntoViewIfNeeded();
        assert.equal(await page.locator('#results [data-action="stats"]').isVisible(), true);
        assert.deepEqual(await page.evaluate(actionProblems), [], `끝까지 내려도 버튼 · ${where}`);
        await page.click("#results-more > summary");
        await page.evaluate(() => (document.querySelector("#results .results-content").scrollTop = 0));
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
};

const threeCells = (seen, names) => {
  assert.deepEqual(seen.names, names);
  assert.equal(seen.columns, 3, "가로 세 칸");
  assert.equal(seen.rows, 1, "값은 한 줄에 나란히");
  assert.equal(seen.below, true, "이름 위·값 아래");
};

const playSprint = async page => {
  await startMode(page, "sprint40");
  await playReplayFrames(page, replay.inputs, 0, replay.result.frames);
  await advance(page);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "results");
};

test("결과 카드: Sprint 게임 오버", { timeout: 120000 }, async () => {
  await eachSize(
    async page => {
      await startMode(page, "sprint40");
      await toResults(page);
    },
    seen => {
      threeCells(seen, ["시간", "피스", "초당 피스"]);
      assert.equal(seen.values[2], "—");
      assert.deepEqual(seen.nav, ["menu", "watch", "export"]);
    }
  );
});

test("결과 카드: Sprint 클리어(새 기록·업적 줄)", { timeout: 120000 }, async () => {
  await eachSize(
    playSprint,
    async (seen, page) => {
      threeCells(seen, ["최고 기록 대비", "피스", "초당 피스"]);
      assert.equal(seen.values[0], "—");
      assert.match(await page.locator("#results-achievements").textContent(), /업적 달성/);
      assert.equal(await page.locator("#results-badge").isVisible(), true);
    },
    { random: replay.seed / 2 ** 32 }
  );
});

test("결과 카드: Sprint에서 밀린 구간이 있으면 요약에 적고 추천 연습은 접지 않는다", { timeout: 120000 }, async () => {
  const best = { ...record, frames: 400, splits: [120, 180, 290, 400] };
  for (const locale of ["ko-KR", "en-US"]) {
    await eachSize(
      playSprint,
      async (seen, page) => {
        const ko = locale === "ko-KR";
        threeCells(seen, ko ? ["최고 기록 대비", "피스", "초당 피스"] : ["vs Best", "Pieces", "Pieces/sec"]);
        assert.equal(seen.values[0], ko ? "+0.92초" : "+0.92s");
        assert.match(
          await page.locator("#results-more > summary").textContent(),
          ko ? /^자세히 · 10–20줄 \+1\.02초$/ : /^Details · .*10–20.*\+1\.02s$/
        );
        assert.equal(await page.locator("#results-practice-scene").isVisible(), true);
        assert.equal(seen.buttons[1], "results-practice-scene", "다시 하기 바로 아래");
      },
      { random: replay.seed / 2 ** 32, storage: { records: { "sprint40|modern": [best] } }, locale }
    );
  }
});

test("결과 카드: CPU 대전", { timeout: 120000 }, async () => {
  for (const locale of ["ko-KR", "en-US"]) {
    await eachSize(
      async page => {
        await page.click('[data-mode="versus"]');
        await page.click('#versus [data-level="master"]');
        await page.waitForFunction(() => document.body.dataset.screen === "play");
        await toResults(page);
      },
      async (seen, page) => {
        threeCells(
          seen,
          locale === "ko-KR" ? ["보낸 줄", "막은 쓰레기", "전적"] : ["Lines sent", "Garbage blocked", "Record"]
        );
        assert.equal(seen.values[2], locale === "ko-KR" ? "0승 1패" : "0W 1L");
        assert.equal(await page.locator("#race-result").textContent(), "", "대전에는 짧은 판 안내가 없다");
      },
      { locale }
    );
  }
});

test("결과 카드: 퍼즐 클리어", { timeout: 120000 }, async () => {
  await eachSize(
    async page => {
      await openList(page, "#open-puzzles");
      await page.click('[data-puzzle="1"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      await advance(page);
      for (const key of keysFor(solvePuzzle(PUZZLES[0]))) await press(page, key);
      await advance(page, 90);
      assert.equal(await page.locator("#results-title").textContent(), "성공!");
    },
    seen => {
      threeCells(seen, ["쓴 피스", "줄", "깬 단계"]);
      assert.equal(seen.first, "next-puzzle");
      assert.equal(seen.buttons[1], "retry", "다시 하기는 다음 단계 바로 아래");
    }
  );
});

test("결과 카드: 시간차(되감기 전·두 번째 플레이 뒤)", { timeout: 180000 }, async () => {
  const drive = async page => {
    await clickHome(page, '[data-mode="time-shift-1"]');
    await page.click('[data-time-shift-stage="time-shift-1"]');
    await advance(page);
    for (const key of ["ArrowLeft", "Space", "ArrowRight", "Space"]) await press(page, key);
    await advance(page);
    assert.equal(await page.locator("#results-title").textContent(), "2수를 기록했어요");
    // 판정은 풀이 Worker에서 끝나면 채워진다
    await page.waitForFunction(
      () => document.getElementById("race-result")?.textContent === "이 기록으로 목표를 이룰 수 있어요.",
      null,
      { polling: 25 }
    );
  };
  await eachSize(drive, seen => {
    threeCells(seen, ["첫 번째 플레이", "줄", "완료 단계"]);
    assert.equal(seen.first, "next-puzzle");
    assert.deepEqual(seen.nav, ["menu", "export"], "시간차는 다시 보기가 없어 두 칸");
  });
  await eachSize(
    async page => {
      await drive(page);
      await page.click('#results [data-action="next-puzzle"]');
      await advance(page);
      await toResults(page);
    },
    seen => {
      threeCells(seen, ["두 번째 플레이", "줄", "완료 단계"]);
      assert.deepEqual(seen.buttons.slice(0, 2), ["retry", "time-shift-reset"]);
    }
  );
});

test("결과 카드: Survival은 두 재도전을 접지 않는다", { timeout: 120000 }, async () => {
  await eachSize(
    async page => {
      await startMode(page, "survival");
      for (let i = 0; i < 12; i++) await press(page, i % 3 ? "Space" : "ArrowLeft");
      await toResults(page);
    },
    seen => {
      threeCells(seen, ["줄", "레벨", "피스"]);
      assert.deepEqual(seen.buttons.slice(0, 3), ["retry", "survival-rescue", "survival-retry-seed"]);
    }
  );
});

test("결과 카드: 피네스 레슨은 두 줄을 그대로 보인다", { timeout: 120000 }, async () => {
  await eachSize(
    async page => {
      await openList(page, "#open-practice");
      await page.click('[data-drill="finesse-lesson"]');
      await page.click('[data-practice-stage="finesse-lesson-1"]');
      await page.waitForFunction(() => document.body.dataset.screen === "play");
      await advance(page);
      await toResults(page);
    },
    async (seen, page) => {
      assert.deepEqual(seen.names, ["이동·회전", "추천 입력"]);
      assert.equal(await page.locator("#race-result").textContent(), "", "연습 레슨에는 짧은 판 안내가 없다");
    }
  );
});

test("결과 카드: 게임패드는 주 버튼부터 고르고, 접힌 곳의 버튼은 건너뛴다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" } }));
    window.__pad = { pressed: new Set() };
    const make = () => ({
      id: "test pad",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const on = window.__pad.pressed.has(i);
        return { pressed: on, touched: on, value: on ? 1 : 0 };
      }),
    });
    Object.defineProperty(navigator, "getGamepads", { value: () => [make()] });
  });
  const [A, UP, DOWN] = [0, 12, 13];
  const tap = async button => {
    await page.evaluate(b => window.__pad.pressed.add(b), button);
    await page.waitForTimeout(80);
    await page.evaluate(b => window.__pad.pressed.delete(b), button);
    await page.waitForTimeout(80);
  };
  const focused = () =>
    page.evaluate(() => {
      const el = /** @type {HTMLElement} */ (document.activeElement);
      return el.id || el.dataset.action || el.tagName.toLowerCase();
    });
  try {
    await startMode(page, "sprint40");
    for (let i = 0; i < 40 && (await page.evaluate(() => document.body.dataset.screen)) !== "results"; i++)
      await page.keyboard.press("Space");
    await page.waitForFunction(() => document.body.dataset.screen === "results");
    await tap(DOWN);
    assert.equal(await focused(), "retry", "패널에서 내리면 주 버튼");
    await tap(UP);
    assert.equal(await focused(), "summary", "접힌 상태에서는 바로 위가 자세히");
    await tap(A);
    assert.equal(await page.locator("#results-more").getAttribute("open"), "");
    await tap(DOWN);
    assert.equal(await focused(), "retry-seed", "펼치면 안의 버튼도 고른다");

    // 통계의 "구간 기록 보기"는 자세히를 펼친 채 구간 기록으로 돌아온다
    await page.click('#results [data-action="stats"]');
    await page.evaluate(() => {
      /** @type {HTMLDialogElement} */ (document.getElementById("stats")).close("splits");
    });
    await page.waitForFunction(() => document.activeElement?.tagName === "SUMMARY");
    assert.equal(await page.locator("#results-splits").isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
