// 느긋한 무한: "다른 모드"에서 시작 → 막히면 판만 비움 → 나가면 저장 → 다시 들어오면 이어서, 다시 시작, 다른 판과 따로, 백업.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openPage, startMode, text } from "../helpers/app-harness.mjs";

const setup = () => {
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  if (!localStorage.getItem("tetrisharp:settings"))
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off", restart: "instant" } }));
};

const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(`tetrisharp:${k}`)), key);
const screen = page => page.evaluate(() => document.body.dataset.screen);
const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);
const drop = (page, n) =>
  page.evaluate(n => {
    const key = type => window.dispatchEvent(new KeyboardEvent(type, { code: "Space", cancelable: true }));
    for (let i = 0; i < n; i++) {
      key("keydown");
      window.advanceFrame();
      key("keyup");
      window.advanceFrame();
    }
  }, n);
const hud = async page => [await text(page, "hud-lines"), await text(page, "hud-pieces"), await text(page, "hud-time")];

const open = async () => {
  const opened = await openPage(setup, undefined, { frameClock: true });
  await opened.page.click("#more-modes-toggle");
  return opened;
};
const reload = async page => {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
};
const enter = async page => {
  if (!(await page.locator('[data-mode="relaxed"]').isVisible())) await page.click("#more-modes-toggle");
  await startMode(page, "relaxed");
  await frames(page, 1);
};

test("느긋한 무한: 막혀도 이어지고, 나갔다 오면 같은 판에서 이어진다", async () => {
  const { context, page, errors } = await open();
  try {
    assert.equal(await page.locator('#mode-list [data-mode="relaxed"]').count(), 0, "기본 줄에는 없다");
    await enter(page);
    assert.equal(await text(page, "session-title"), "느긋한 무한");
    await drop(page, 60);
    assert.equal(await screen(page), "play", "막혀도 끝나지 않는다");
    await page.keyboard.press("Escape");
    await frames(page, 1);
    const before = await hud(page);
    const saved = await stored(page, "relaxed:board");
    assert.ok(saved.snapshot.persist.resets >= 1, "판을 비운 적이 있다");
    assert.equal(saved.snapshot.stats.pieces, Number(before[1]));

    // 첫 화면으로: 묻지 않는다
    await page.click('#pause [data-action="menu"]');
    assert.equal(await screen(page), "menu");
    assert.equal(await page.locator("#continue-run").isVisible(), false, "이어서 하기 칸은 쓰지 않는다");
    assert.match(await page.locator('[data-mode="relaxed"] .mode-best').textContent(), /이어서 · \d+줄/);
    await enter(page);
    assert.deepEqual((await hud(page)).slice(0, 2), before.slice(0, 2));

    // 창을 닫았다 열어도
    await drop(page, 3);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    const again = await hud(page);
    await reload(page);
    await enter(page);
    assert.deepEqual((await hud(page)).slice(0, 2), again.slice(0, 2));

    // 로고로 나가도 저장된다
    await drop(page, 2);
    const logo = await hud(page);
    await page.click("#go-home");
    assert.equal(await screen(page), "menu");
    await reload(page);
    await enter(page);
    assert.deepEqual((await hud(page)).slice(0, 2), logo.slice(0, 2));
    assert.equal(await stored(page, "records"), null);
    assert.equal(await stored(page, "replay:last"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("느긋한 무한: 다시 시작은 한 번에 설정에서도 묻고, 지우면 새 판", async () => {
  const { context, page, errors } = await open();
  try {
    await enter(page);
    await drop(page, 5);
    await page.keyboard.press("KeyR");
    assert.equal(await page.locator("#confirm").isVisible(), true);
    assert.equal(await text(page, "confirm-title"), "판을 지우고 새로 시작할까요?");
    assert.equal(await text(page, "confirm-desc"), "저장해 둔 판과 줄 수가 지워져요.");
    await page.click("#confirm [data-confirm='cancel']");
    await frames(page, 1);
    assert.equal(await text(page, "hud-pieces"), "5");
    await page.keyboard.press("KeyR");
    await page.click("#confirm [data-confirm='ok']");
    await frames(page, 1);
    assert.equal(await text(page, "hud-pieces"), "0");
    assert.equal((await stored(page, "relaxed:board")).snapshot.stats.pieces, 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("느긋한 무한: 다른 판의 이어서 하기와 서로 지우지 않고, 저장된 판의 규칙으로 이어진다", async () => {
  const { context, page, errors } = await open();
  try {
    await enter(page);
    await drop(page, 4);
    await page.click("#go-home");
    await startMode(page, "sprint40");
    await frames(page, 1);
    await drop(page, 2);
    await reload(page);
    assert.equal(await page.locator("#continue-run").isVisible(), true);
    await page.click('#rule-tabs [data-rules="retro"]');
    if (!(await page.locator('[data-mode="relaxed"]').isVisible())) await page.click("#more-modes-toggle");
    assert.equal(await page.locator('[data-mode="relaxed"] small').textContent(), "저장된 판은 모던 규칙으로 이어요");
    await startMode(page, "relaxed");
    assert.equal(await page.locator("#ask").isVisible(), false, "저장해 둔 다른 판을 지울지 묻지 않는다");
    await frames(page, 1);
    assert.equal(await text(page, "hud-pieces"), "4");
    await page.click("#go-home");
    assert.equal(await page.locator("#continue-run").isVisible(), true, "스프린트의 이어서 하기는 남아 있다");
    // 새 판은 지금 고른 규칙으로
    await enter(page);
    await page.keyboard.press("KeyR");
    await page.click("#confirm [data-confirm='ok']");
    await frames(page, 1);
    assert.equal((await stored(page, "relaxed:board")).rules.id, "retro");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("느긋한 무한: 기록 화면의 모드 목록에는 없다", async () => {
  const { context, page, errors } = await open();
  try {
    await enter(page);
    await page.click("#go-home");
    await page.click('#home-tabs [data-value="records"]');
    await page.click("#open-records");
    await page.click("#records-mode");
    const options = await page.locator(".select-list [role='option']").allTextContents();
    assert.ok(options.includes("퍼펙트 클리어 연속"));
    assert.ok(!options.includes("느긋한 무한"));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
