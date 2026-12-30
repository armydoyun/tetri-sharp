// 몰아 지우기 발동·생존전 대상 바꾸기 방법이 판 화면에 보이는지: 바꾼 키, 게임패드, 터치 버튼, 제스처별 문구,
// 게이지가 처음 찼을 때 읽어 주는 알림, 네 화면 크기에서 가려지지 않는지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clickHome, openPage, rects, runKeys, startMode, text } from "../helpers/app-harness.mjs";
import { auditInPage } from "../helpers/ui-audit.mjs";
import { planBurst } from "../helpers/burst-play.mjs";
import { BTN } from "../../js/core/engine.js";

/** Math.random을 고정하면 앱이 고르는 시드가 helpers의 SEED가 된다 */
const setup = settings => {
  Math.random = () => 0.5;
  localStorage.setItem("tetrisharp:welcomeSeen", "true");
  localStorage.setItem("tetrisharp:settings", JSON.stringify({ access: { countdown: "off" }, ...settings }));
};
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const frames = (page, n) =>
  page.evaluate(n => {
    for (let i = 0; i < n; i++) window.advanceFrame();
  }, n);

const startBurst = async page => {
  await page.click("#more-modes-toggle");
  await startMode(page, "burst");
  await frames(page, 1);
};
const startMelee = async (page, count = 7) => {
  await clickHome(page, '[data-mode="versus"]');
  await page.click('#versus-format [data-value="melee"]');
  await page.click(`#versus-count [data-value="${count}"]`);
  await page.click('#versus [data-level="easy"]');
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await frames(page, 1);
};

/** 보이는 안내 줄의 글자(화살표 키캡은 아이콘 이름으로) */
const hint = (page, id) =>
  page.evaluate(
    id =>
      [...document.querySelector(`#${id} > :not(.is-invisible)`).children].map(
        node => node.textContent || node.querySelector("[aria-label]")?.getAttribute("aria-label") || node.localName
      ),
    id
  );

/** 안내 줄이 화면 안에 있고 다른 것에 가려지거나 스크롤 밖으로 밀리지 않았다 */
const onTop = (page, id) =>
  page.evaluate(id => {
    const root = document.getElementById(id);
    const parts = [...root.querySelector(":scope > :not(.is-invisible)").children];
    return (
      parts.length > 0 &&
      parts.every(part => {
        const r = part.getBoundingClientRect();
        return [r.top + 1, r.bottom - 1].every(y => root.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      })
    );
  }, id);

const CODES = {
  [BTN.LEFT]: "ArrowLeft",
  [BTN.RIGHT]: "ArrowRight",
  [BTN.HARD]: "Space",
  [BTN.CW]: "ArrowUp",
  [BTN.CCW]: "KeyZ",
  [BTN.R180]: "KeyA",
};

test("키보드: 바꾼 키를 키캡으로 보이고, 게이지가 처음 차면 방법까지 한 번 읽는다 · 도움말에 모드 설명 없음", async () => {
  const { context, page, errors } = await openPage(setup, { keymap: { BURST: ["KeyB"] } }, { frameClock: true });
  try {
    await startBurst(page);
    assert.deepEqual(await hint(page, "burst-hint"), ["B", "발동"]);
    const before = await rects(page, ["#board", "#burst-meter"]);
    await page.evaluate(() => {
      window.spoken = [];
      const status = document.getElementById("sr-status");
      new MutationObserver(() => window.spoken.push(status.textContent)).observe(status, { childList: true });
    });
    const { charge } = planBurst();
    await runKeys(
      page,
      charge.map(([button, n]) => [CODES[button], n])
    );
    await frames(page, 2);
    assert.equal(await text(page, "burst-value"), "발동 가능");
    assert.deepEqual(await rects(page, ["#board", "#burst-meter"]), before, "가득 차도 크기·위치 그대로");
    const told = await page.evaluate(() => window.spoken.filter(s => s.includes("게이지가 찼어요.")));
    assert.equal(told.length, 1, told.join("\n"));
    assert.match(told[0], /게이지가 찼어요\. B 키로 발동해요\./);

    await runKeys(page, [["KeyB", 1]]);
    assert.match(await text(page, "burst-value"), /초 남음/);
    assert.deepEqual(await rects(page, ["#board", "#burst-meter"]), before, "발동 중에도 크기·위치 그대로");

    // 도움말은 조작 목록만: 특정 모드를 설명하는 구역은 없다
    await page.click("#open-help");
    assert.deepEqual(await page.locator("#help h3").allTextContents(), [
      "이렇게 시작해요",
      "키보드 조작",
      "편하게 하기",
    ]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("키를 지정하지 않았으면 그렇게 알린다 · 화살표 키는 아이콘 키캡", async () => {
  const keymap = { BURST: [], TARGET: ["ArrowDown", "KeyT"], SOFT: [] };
  for (const [start, id, expected] of [
    [startBurst, "burst-hint", ["발동 키가 없어요"]],
    [startMelee, "melee-target-hint", ["아래쪽 화살표", "T", "대상 바꾸기"]],
  ]) {
    const { context, page, errors } = await openPage(setup, { keymap }, { frameClock: true });
    try {
      await start(page);
      assert.deepEqual(await hint(page, id), expected);
      assert.deepEqual(await page.evaluate(auditInPage), []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("게임패드를 연결하면 설정한 버튼으로, 빼면 다시 키로", async () => {
  const { context, page, errors } = await openPage(setup, { padmap: { BURST: [5] } }, { frameClock: true });
  try {
    await startBurst(page);
    assert.deepEqual(await hint(page, "burst-hint"), ["V", "발동"]);
    await page.evaluate(() => {
      const pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0] };
      window.pads = [pad];
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => window.pads });
    });
    await frames(page, 1);
    assert.deepEqual(await hint(page, "burst-hint"), ["RB", "발동"]);
    await page.evaluate(() => (window.pads = []));
    await frames(page, 1);
    assert.deepEqual(await hint(page, "burst-hint"), ["V", "발동"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/** 가짜 게임패드 하나를 꽂는다. press(i)는 i번 버튼을 한 프레임 눌렀다 뗀다 */
const plugPad = async page => {
  await page.evaluate(() => {
    const pad = { index: 0, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0] };
    window.pads = [pad];
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => window.pads });
  });
  await frames(page, 1);
};
const pressPad = async (page, button) => {
  for (const pressed of [true, false]) {
    await page.evaluate(([i, down]) => (window.pads[0].buttons[i].pressed = down), [button, pressed]);
    await frames(page, 1);
  }
};

test("게임패드를 꽂은 채 키보드를 쓰면 마지막에 누른 쪽의 방법을 보이고, 크기·위치는 그대로", async () => {
  // 생존전 대상 바꾸기: 키는 긴 것 둘, 패드는 하나 — 겹쳐 두므로 바뀌어도 안내 줄과 그 아래가 움직이지 않는다
  for (const [start, id, keymap, padmap, keys, padded] of [
    [startBurst, "burst-hint", { BURST: ["ShiftRight", "ControlRight"] }, { BURST: [5] }, 3, ["RB", "발동"]],
    [startMelee, "melee-target-hint", { TARGET: ["KeyT"] }, { TARGET: [6, 7] }, 2, ["LT", "RT", "대상 바꾸기"]],
  ]) {
    const { context, page, errors } = await openPage(setup, { keymap, padmap }, { frameClock: true });
    try {
      await start(page);
      const boxes = () => rects(page, ["#board", `#${id}`, `#${id === "burst-hint" ? "burst-meter" : "melee-foes"}`]);
      await plugPad(page);
      assert.deepEqual(await hint(page, id), padded, "막 꽂으면 패드");
      const before = await boxes();

      await page.keyboard.press("ShiftLeft");
      assert.equal((await hint(page, id)).length, keys, "키보드를 누르면 키");
      assert.deepEqual(await boxes(), before);

      await pressPad(page, 4);
      assert.deepEqual(await hint(page, id), padded, "패드를 누르면 다시 패드");
      assert.deepEqual(await boxes(), before);

      // 스틱을 기울여도 패드. 기운 채로 있는 것은 새로 누른 것이 아니다
      await page.keyboard.press("ShiftLeft");
      await page.evaluate(() => (window.pads[0].axes = [-1, 0]));
      await frames(page, 1);
      assert.deepEqual(await hint(page, id), padded);
      await page.keyboard.press("ShiftLeft");
      await frames(page, 2);
      assert.equal((await hint(page, id)).length, keys, "기운 스틱이 키보드를 이기지 않는다");
      assert.deepEqual(await page.evaluate(auditInPage), []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

for (const [touchMode, burst, target] of [
  ["buttons", "모래시계 버튼", "과녁 버튼"],
  ["gestures", "두 손가락으로 위로 밀기", "두 손가락으로 아래로 밀기"],
]) {
  test(`터치 ${touchMode}: 그 조작의 방법이 네 화면 크기·두 언어·두 글꼴에서 가려지지 않는다`, async () => {
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [844, 390],
      [1440, 900],
    ])
      for (const locale of ["ko-KR", "en-US"])
        for (const font of [null, "DejaVu Sans"])
          for (const mode of ["burst", "melee"]) {
            const { context, page, errors } = await openPage(
              setup,
              { touchMode },
              { frameClock: true, locale, ...PHONE, viewport: { width, height } }
            );
            const where = `${width}×${height} ${locale} ${font} ${mode}`;
            try {
              if (font) await page.addStyleTag({ content: `:root { --font-ui: "${font}"; }` });
              await (mode === "burst" ? startBurst(page) : startMelee(page));
              const id = mode === "burst" ? "burst-hint" : "melee-target-hint";
              if (locale === "ko-KR")
                assert.equal((await hint(page, id)).at(-1), mode === "burst" ? burst : target, where);
              assert.ok(await onTop(page, id), `${where}: 안내 줄이 가려졌다`);
              assert.deepEqual(await page.evaluate(auditInPage), [], where);
              assert.deepEqual(errors, []);
            } finally {
              await context.close();
            }
          }
  });
}
