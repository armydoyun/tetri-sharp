// 설정, 게임 테마, 화면 색, 효과음
import { test } from "node:test";
import assert from "node:assert/strict";
import { url, browser, openPage, text, startMode } from "../helpers/app-harness.mjs";

test("설정 초기화는 두 번 눌러 확정하고(브라우저 확인창 없음), 폭이 바뀌지 않으며 포커스가 돌아온다", async () => {
  const { context, page, errors } = await openPage();
  let nativeDialog = false;
  page.on("dialog", dialog => {
    nativeDialog = true;
    dialog.dismiss();
  });
  await page.click("#open-settings");
  const das = page.locator("#set-das");
  await das.fill("100");
  const reset = page.locator("#settings-reset");
  const width = async () => (await reset.boundingBox()).width;
  const before = await width();
  await reset.click();
  assert.equal(await das.inputValue(), "100", "한 번 누르면 아직 그대로");
  assert.equal(await reset.getAttribute("data-armed"), "1");
  assert.equal(await width(), before, "확인 이름으로 바뀌어도 폭이 같다");
  // 다른 곳을 누르면(포커스를 잃으면) 처음으로
  await das.focus();
  assert.equal(await reset.getAttribute("data-armed"), null);
  await reset.click();
  await reset.click();
  assert.notEqual(await das.inputValue(), "100");
  assert.equal(await reset.evaluate(el => el === document.activeElement), true);
  assert.equal(nativeDialog, false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("설정: 슬라이더 값과 키 변경이 저장되고 새로고침 후에도 유지된다", async () => {
  const { context, page, errors } = await openPage();
  await page.click("#open-settings");
  assert.equal(await page.locator("#settings").isVisible(), true);

  await page.locator("#set-das").fill("100");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.click('#set-theme [data-value="retro"]');
  await page.click('.dialog-tabs [data-value="keys"]');
  // 하드 드롭 첫 칸을 W로 바꾼다.
  await page.click('.key-slot[data-kind="key"][data-action="HARD"][data-slot="0"]');
  assert.equal(await page.locator(".key-slot.is-waiting").count(), 1);
  await page.keyboard.press("KeyW");
  assert.equal(await page.locator('.key-slot[data-kind="key"][data-action="HARD"][data-slot="0"]').textContent(), "W");
  // 이미 쓰는 키(X: 시계 회전)를 홀드로 옮기면 알림이 뜬다.
  await page.click('.key-slot[data-kind="key"][data-action="HOLD"][data-slot="1"]');
  await page.keyboard.press("KeyX");
  assert.match(await page.locator("#settings-notice").textContent(), /시계 방향 회전/);
  await page.click("#settings-close");
  assert.equal(await page.locator("#settings").isVisible(), false);

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="control"]');
  assert.equal(await page.locator("#set-das").inputValue(), "100");
  await page.click('.dialog-tabs [data-value="visual"]');
  assert.equal(await page.locator('#set-theme [data-value="retro"]').getAttribute("aria-pressed"), "true");
  await page.click('.dialog-tabs [data-value="keys"]');
  assert.equal(await page.locator('.key-slot[data-kind="key"][data-action="HARD"][data-slot="0"]').textContent(), "W");
  await page.keyboard.press("Escape");

  // 바뀐 키로 실제 플레이: W = 하드 드롭, Space는 더 이상 하드 드롭이 아니다.
  await startMode(page, "sprint40");
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  assert.equal(await text(page, "hud-pieces"), "0");
  await page.keyboard.press("KeyW");
  await page.waitForFunction(() => document.getElementById("hud-pieces")?.textContent === "1", null, {
    timeout: 3000,
  });
  assert.deepEqual(errors, []);
  await context.close();
});

test("줄 삭제 효과 길이: 전체에서만 배율을 바꾸고 0%와 이전 선택을 저장한다", async () => {
  const { context, page, errors } = await openPage();
  const openVisual = async () => {
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
  };
  const slider = page.locator("#set-clear-effect-length");
  const effect = name => page.locator(`#set-gameplay-effect-${name}`);
  const select = mode => page.click(`#set-effects [data-value="${mode}"]`);
  try {
    await openVisual();
    await select("full");
    assert.equal(await slider.inputValue(), "100");
    assert.equal(await page.getByRole("slider", { name: "줄 삭제 효과 길이" }).count(), 1);
    for (const name of ["next", "hold", "spin", "perfect", "combo", "danger", "kick", "cancel", "record"])
      assert.equal(await effect(name).isChecked(), true);
    await effect("hold").uncheck();
    await effect("kick").uncheck();
    await slider.press("End");
    assert.equal(await slider.inputValue(), "150");
    await slider.press("ArrowLeft");
    assert.equal(await slider.inputValue(), "145");
    for (const mode of ["reduced", "off"]) {
      await select(mode);
      assert.equal(await slider.isDisabled(), true);
      assert.equal(await effect("hold").isDisabled(), true);
      assert.equal(await effect("kick").isDisabled(), true);
    }
    await select("full");
    assert.equal(await slider.isEnabled(), true);
    assert.equal(await effect("hold").isEnabled(), true);
    assert.equal(await effect("hold").isChecked(), false);
    assert.equal(await effect("kick").isChecked(), false);
    assert.equal(await slider.inputValue(), "145");
    await slider.press("Home");
    assert.equal(await slider.inputValue(), "0");
    assert.equal(await effect("hold").isChecked(), false);
    assert.equal(await effect("kick").isChecked(), false);
    assert.equal(await effect("spin").isChecked(), true);
    await page.reload();
    await openVisual();
    assert.equal(await slider.inputValue(), "0");
    assert.equal(await effect("hold").isChecked(), false);
    await page.click('.dialog-tabs [data-value="access"]');
    assert.equal(await slider.inputValue(), "0");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("게임 테마: 공개 테마 스무 개가 서로 다르게 그려지고, 설정에서 바꾸면 바로 반영된다", async () => {
  const { context, page, errors } = await openPage();
  await startMode(page, "dig");
  const snapshot = () =>
    page.evaluate(() => {
      const c = /** @type {HTMLCanvasElement} */ (document.getElementById("board"));
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0;
      return h;
    });
  await page.keyboard.press("Escape"); // 일시정지해서 화면을 멈춘다
  const seen = new Set();
  for (const theme of [
    "retro",
    "blueprint",
    "graphite",
    "frame",
    "sand",
    "midnight",
    "forest",
    "white",
    "modern",
    "porcelain",
    "relay",
    "tide",
    "velvet",
    "press",
    "film",
    "post",
    "carbon",
    "chestnut",
    "whiteNight",
    "ink",
  ]) {
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
    await page.click(`#set-theme [data-value="${theme}"]`);
    await page.click("#settings-close");
    await page.waitForTimeout(100);
    seen.add(await snapshot());
  }
  assert.equal(seen.size, 20, "테마마다 다른 그림");
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임 테마: 미리보기는 움직이고, 칩에 올리면 미리보기만 그 테마로 바뀐다(적용은 누를 때). 모션을 줄이면 멈춘다", async () => {
  const { context, page, errors } = await openPage();
  try {
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
    const stage = page.locator(".theme-stage-canvas");
    const name = page.locator(".theme-stage-name");
    const state = page.locator(".theme-stage-state");
    const snapshot = () => stage.evaluate(c => /** @type {HTMLCanvasElement} */ (c).toDataURL());
    // 1.2초 동안 150ms마다 찍어 한 번이라도 바뀌면 움직이는 것(장면에 잠깐 멈추는 때가 있다)
    const moves = async () => {
      const a = await snapshot();
      for (let i = 0; i < 8; i++) {
        await page.waitForTimeout(150);
        if ((await snapshot()) !== a) return true;
      }
      return false;
    };
    assert.equal(await name.textContent(), "스튜디오");
    assert.equal(await state.textContent(), "사용 중");
    assert.ok(await moves(), "미리보기가 장면을 되풀이한다");
    assert.equal(await page.locator("#set-theme canvas.theme-swatch").count(), 20, "칩마다 견본");

    // 올리면 미리보기만 바뀌고 선택은 그대로
    const card = page.locator('#set-theme [data-value="retro"]');
    const layout = () =>
      stage.evaluate(canvas => ({
        stageHeight: canvas.closest(".theme-stage").getBoundingClientRect().height,
        dialogHeight: canvas.closest(".dialog-body").scrollHeight,
      }));
    const size = await layout();
    await card.hover();
    assert.equal(await name.textContent(), "페이퍼");
    assert.equal(await state.textContent(), "미리보기");
    assert.equal(await card.getAttribute("aria-pressed"), "false", "올리기만으로는 적용되지 않는다");
    assert.deepEqual(await layout(), size);
    const a = await card.boundingBox();
    const b = await page.locator('#set-theme [data-value="blueprint"]').boundingBox();
    await page.mouse.move((a.x + a.width + b.x) / 2, a.y + a.height / 2);
    assert.equal(await name.textContent(), "페이퍼", "칩 사이 여백에서 직전 미리보기 유지");
    await page.locator("#theme-listen").hover();
    assert.equal(await name.textContent(), "스튜디오", "소리 버튼으로 이동하면 사용 중인 테마로 복귀");
    assert.equal(await state.textContent(), "사용 중");
    const heights = await stage.evaluate(canvas => {
      const panel = canvas.closest(".theme-stage");
      return Array.from(document.querySelectorAll("#set-theme button"), item => {
        item.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
        return panel.getBoundingClientRect().height;
      });
    });
    assert.ok(
      heights.every(height => height === size.stageHeight),
      "모든 설명의 줄바꿈에서 높이 유지"
    );
    // 누르면 적용되고 미리보기도 그 테마(사용 중)
    await card.click();
    assert.equal(await page.locator('#set-theme [data-value="retro"]').getAttribute("aria-pressed"), "true");
    assert.equal(await name.textContent(), "페이퍼");
    assert.equal(await state.textContent(), "사용 중");

    const studio = page.locator('#set-theme [data-value="modern"]');
    await studio.hover();
    assert.equal(await name.textContent(), "스튜디오");
    assert.equal(await state.textContent(), "미리보기");
    await page.locator(".theme-stage-title").hover();
    assert.equal(await name.textContent(), "페이퍼", "미리보기 화면으로 이동하면 적용된 테마로 복귀");

    const listen = page.locator("#theme-listen");
    await listen.focus();
    await page.keyboard.press("Tab");
    assert.equal(await studio.evaluate(el => el === document.activeElement), true);
    assert.equal(await name.textContent(), "스튜디오", "키보드로 칩에 포커스하면 미리보기");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await listen.evaluate(el => el === document.activeElement), true);
    assert.equal(await name.textContent(), "페이퍼", "키보드로 칩 영역을 벗어나면 적용된 테마로 복귀");
    assert.equal(await state.textContent(), "사용 중");

    // 모션 줄이기: 바로 멈추고, 다시 그려도 움직이지 않는다
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(100);
    assert.equal(await moves(), false, "모션을 줄이면 멈춘다");
    await page.click('.dialog-tabs [data-value="control"]');
    await page.click('.dialog-tabs [data-value="visual"]');
    assert.equal(await moves(), false, "다시 열어도 멈춰 있다");
    await page.click('#set-effects [data-value="off"]');
    await page.click('#set-effects [data-value="full"]');
    assert.equal(await moves(), false, "전체 효과를 골라도 자동 재생은 멈춰 있다");
    const play = page.locator("#theme-play");
    const playIcon = await play.locator("svg").innerHTML();
    assert.equal(await play.getAttribute("aria-pressed"), "false");
    await play.click();
    assert.equal(await play.getAttribute("aria-pressed"), "true");
    assert.notEqual(await play.locator("svg").innerHTML(), playIcon, "재생 중에는 일시정지 아이콘");
    assert.ok(await moves(), "동작 줄이기가 켜져 있어도 직접 재생할 수 있다");
    await play.click();
    assert.equal(await play.locator("svg").innerHTML(), playIcon, "정지하면 재생 아이콘");
    assert.equal(await moves(), false, "다시 누르면 멈춘다");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.ok(await moves(), "모션 줄이기를 해제하면 열려 있는 미리보기가 다시 움직인다");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("게임 테마: 소리 미리보기는 0%에서 안내하고 선택된 테마를 설정 음량으로 재생한다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem("tetrisharp:settings", JSON.stringify({ volume: 0, sound: "theme" }));
    window.themeAudio = { contexts: 0, oscillators: [], gain: null };
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor() {
        super();
        window.themeAudio.contexts++;
      }
      createGain() {
        const node = super.createGain();
        window.themeAudio.gain ??= node.gain;
        return node;
      }
      createOscillator() {
        const oscillator = super.createOscillator();
        window.themeAudio.oscillators.push(oscillator);
        return oscillator;
      }
    };
  });
  try {
    await page.click("#open-settings");
    await page.click('.dialog-tabs [data-value="visual"]');
    const listen = page.locator("#theme-listen");
    const notice = page.locator("#theme-sound-notice");
    await listen.click();
    assert.equal(await notice.textContent(), "소리가 꺼져 있어요.");
    assert.equal(await page.evaluate(() => window.themeAudio.contexts), 0);

    const volume = page.locator("#set-volume");
    await volume.fill("30");
    assert.equal(await notice.textContent(), "");
    const tones = () => page.evaluate(() => window.themeAudio.oscillators.map(oscillator => oscillator.type));
    const volumeTones = (await tones()).length;
    await listen.click();
    const studioTones = (await tones()).slice(volumeTones);
    assert.ok(studioTones.length > 0);
    assert.ok(Math.abs((await page.evaluate(() => window.themeAudio.gain.value)) - 0.3 ** 2) < 1e-6);

    const name = page.locator(".theme-stage-name");
    await page.locator('#set-theme [data-value="retro"]').hover();
    assert.equal(await name.textContent(), "페이퍼");
    // 버튼에 포커스를 둔 채 마우스만 옮긴 뒤 Enter를 누를 수도 있다.
    await page.keyboard.press("Enter");
    assert.equal(await name.textContent(), "스튜디오");
    assert.deepEqual((await tones()).slice(volumeTones + studioTones.length), studioTones);

    await volume.fill("0");
    await page.waitForFunction(() => window.themeAudio.gain.value === 0);
    const last = await tones();
    await listen.click();
    assert.equal(await notice.textContent(), "소리가 꺼져 있어요.");
    assert.deepEqual(await tones(), last);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("효과음: 소리를 켜면 게임 중 오디오를 만들고, 끄면 만들지 않는다", async () => {
  const count = () => page.evaluate(() => window.__audioContexts ?? 0);
  const { context, page, errors } = await openPage(() => {
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(...args) {
        super(...args);
        window.__audioContexts = (window.__audioContexts ?? 0) + 1;
      }
    };
  });
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.locator("#set-volume").fill("0");
  await page.click("#settings-close");
  await startMode(page, "endless");
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  assert.equal(await count(), 0, "끄면 오디오를 만들지 않는다");
  await page.keyboard.press("Escape");
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.locator("#set-volume").fill("60");
  await page.click("#settings-close");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  assert.equal(await count(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("화면 색: 시스템이 라이트여도 다크를 고르면 첫 화면이 어두워지고, 새로고침 후에도 유지된다", async () => {
  const context = await browser.newContext({
    locale: "ko-KR",
    colorScheme: "light",
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  // 배경색은 짧게 전환되므로 끝날 때까지 기다린 뒤 잰다.
  const lum = async () => {
    await page.waitForTimeout(300);
    return page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
  };
  assert.ok((await lum()) > 200, "시스템(라이트)");
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.click('#set-scheme [data-value="dark"]');
  assert.ok((await lum()) < 40, "다크를 고르면 바로 어두워진다");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  assert.ok((await lum()) < 40, "새로고침 후에도 다크");
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.click('#set-scheme [data-value="system"]');
  assert.ok((await lum()) > 200, "시스템으로 돌리면 다시 라이트");
  await context.close();
});

test("게임 중 화면: 기본은 늘 어둡고, '화면 색 따르기'를 고르면 라이트에서 게임 중에도 밝다", async () => {
  const context = await browser.newContext({
    locale: "ko-KR",
    colorScheme: "light",
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  const lum = async sel => {
    await page.waitForTimeout(300);
    return page.evaluate(s => {
      const [r, g, b] = getComputedStyle(document.querySelector(s)).backgroundColor.match(/\d+/g).map(Number);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }, sel);
  };
  await startMode(page, "endless");
  assert.ok((await lum("body")) < 40, "기본: 게임 중에는 어둡다");
  assert.ok((await lum(".board-wrap")) < 40);
  await page.keyboard.press("Escape");
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="visual"]');
  await page.click('#set-game-surface [data-value="scheme"]');
  await page.click("#settings-close");
  assert.ok((await lum("body")) > 200, "화면 색 따르기: 게임 중에도 밝다");
  assert.ok((await lum(".board-wrap")) > 200, "보드 둘레도 밝다");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await page.click("#continue-run");
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  assert.ok((await lum("body")) > 200, "이어 할 때도 저장한 화면 색 유지");
  await context.close();
});

test("편의: 조작감 프리셋을 누르면 DAS·ARR·SDF가 한 번에 바뀌고, 슬라이더를 움직이면 '직접 조절'이 된다", async () => {
  const { context, page, errors } = await openPage();
  await page.click("#open-settings");
  assert.equal(await page.locator('#set-handling-preset [data-value="standard"]').getAttribute("aria-pressed"), "true");
  await page.click('#set-handling-preset [data-value="relaxed"]');
  assert.equal(await page.locator("#set-das").inputValue(), "200");
  assert.equal(await page.locator("#set-arr").inputValue(), "50");
  await page.locator("#set-das").fill("150");
  assert.equal(await page.locator('#set-handling-preset [aria-pressed="true"]').count(), 0);
  assert.match(await page.locator('label[for="set-handling-preset"] small').textContent(), /직접 조절/);

  // DCD(5차 검수 G6): 기본 0(끄기), 바꾼 값은 저장되고 프리셋을 눌러도 그대로 남는다
  assert.equal(await page.locator("#set-dcd").inputValue(), "0");
  await page.locator("#set-dcd").fill("50");
  await page.click('#set-handling-preset [data-value="fast"]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tetrisharp:settings")).handling);
  assert.deepEqual(saved, { das: 100, arr: 0, sdf: 30, dcd: 50, safeLock: false, dasCancel: true, softFirst: false });

  // 전체 화면(5차 검수 G5): 지원하는 브라우저면 화면 탭의 스위치로 켜고 끈다(설정에 남기지 않는 그때 상태)
  await page.click('#settings .dialog-tabs [data-value="visual"]');
  await page.click("#set-fullscreen");
  await page.waitForFunction(() => Boolean(document.fullscreenElement));
  assert.equal(await page.locator("#set-fullscreen").isChecked(), true);
  await page.click("#set-fullscreen");
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(await page.locator("#set-fullscreen").isChecked(), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("모바일 슬라이더: 세로 스와이프는 설정을 스크롤하고 가로 드래그는 값을 바꾼다", async () => {
  const { context, page, errors } = await openPage(null, undefined, {
    viewport: { width: 390, height: 650 },
    hasTouch: true,
  });
  const cdp = await context.newCDPSession(page);
  try {
    await page.click("#open-settings");
    const body = page.locator("#settings .dialog-body");
    const slider = page.locator("#set-arr");
    const swipe = async (dx, dy, at) => {
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      const x = box.x + box.width * at;
      const y = box.y + box.height / 2;
      const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", [{ x, y }]);
      for (let t = 1; t <= 8; t++) await touch("touchMove", [{ x: x + (dx * t) / 8, y: y + (dy * t) / 8 }]);
      await touch("touchEnd", []);
    };
    await slider.scrollIntoViewIfNeeded();
    const beforeScroll = await body.evaluate(el => el.scrollTop);
    const beforeValue = await slider.inputValue();
    // 관성 스크롤 중에 시작한 터치는 스크롤을 멈추는 데 쓰여 드래그가 되지 않는다. 이 스와이프의 scrollend까지 기다린다.
    await body.evaluate(el => {
      const ended = () => (el.dataset.swipeEnded = "true");
      el.addEventListener("touchstart", () => el.addEventListener("scrollend", ended, { once: true }), { once: true });
    });
    await swipe(4, -140, 0.8);
    await page.locator("#settings .dialog-body[data-swipe-ended]").waitFor();
    assert.ok((await body.evaluate(el => el.scrollTop)) > beforeScroll);
    assert.equal(await slider.inputValue(), beforeValue);
    await swipe(85, 3, 0.2);
    assert.notEqual(await slider.inputValue(), beforeValue);
    const dragged = Number(await slider.inputValue());
    await swipe(0, 0, 0.1);
    const tapped = Number(await slider.inputValue());
    assert.ok(tapped < dragged);
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    assert.ok(Number(await slider.inputValue()) > tapped);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("휴대폰 가로: 설정 대화상자는 탭을 왼쪽 세로로 두고 내용 칸이 높이 대부분을 쓴다", async () => {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 750, height: 342 }, hasTouch: true });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    await page.click("#open-settings");
    const box = await page.evaluate(() => {
      const d = document.querySelector("#settings");
      const r = s => d.querySelector(s).getBoundingClientRect();
      const tabs = [...d.querySelectorAll(".dialog-tabs .segmented > button")].map(b => b.getBoundingClientRect());
      return {
        tabs: r(".dialog-tabs"),
        body: r(".dialog-body"),
        dialog: d.getBoundingClientRect(),
        lastTab: tabs.at(-1),
      };
    });
    assert.ok(box.tabs.right <= box.body.left + 1, "탭은 내용 왼쪽");
    assert.ok(box.lastTab.bottom <= box.dialog.bottom, "마지막 탭까지 보인다");
    assert.ok(box.body.height >= 200, `내용 칸 높이 ${box.body.height}px`);
    await page.locator(".dialog-tabs .segmented > button").first().focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.locator(".dialog-tabs .segmented > button").nth(1).getAttribute("aria-pressed"), "true");
  } finally {
    await context.close();
  }
});

test("기록 지우기: 데이터 탭에서 두 번 눌러 기록·리플레이·CPU 전적을 지우고, 설정·업적은 남긴다", async () => {
  const { context, page, errors } = await openPage(() => {
    localStorage.setItem(
      "tetrisharp:records",
      JSON.stringify({ "sprint40|modern": [{ frames: 3000, lines: 40, pieces: 100 }] })
    );
    localStorage.setItem("tetrisharp:versus:stats", JSON.stringify({ easy: { win: 3, loss: 1 } }));
    localStorage.setItem("tetrisharp:achievements", JSON.stringify({ "first-line": "2026-11-20" }));
  });
  assert.match(await page.locator('[data-mode="sprint40"] .mode-best').textContent(), /최고 기록/);
  await page.click("#open-settings");
  await page.click('.dialog-tabs [data-value="data"]');
  const clear = page.locator("#clear-records");
  await clear.click();
  assert.match(await page.locator('[data-mode="sprint40"] .mode-best').textContent(), /최고 기록/, "한 번은 그대로");
  await clear.click();
  assert.match(await text(page, "settings-notice"), /지웠어요/);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector('[data-mode="sprint40"] .mode-best')?.textContent === "");
  assert.equal(await page.locator('[data-mode="versus"] .mode-best').textContent(), "");
  assert.match(await text(page, "achievement-progress"), /^1 \//, "업적은 남는다");
  assert.deepEqual(errors, []);
  await context.close();
});

test("모바일 테마: 목록 끝을 골라도 미리보기와 재생·소리 버튼이 화면에 남는다", async () => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
  ]) {
    const context = await browser.newContext({ locale: "ko-KR", viewport, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(url);
      await page.tap("#open-settings");
      await page.tap('#settings [data-value="visual"]');
      const choice = page.locator("#theme-choice");
      await choice.tap();
      const last = page.locator("#theme-choice-list [role=option]").last();
      const name = await last.innerText();
      await last.tap();
      assert.equal(await choice.innerText(), name);
      assert.equal(await page.locator(".theme-stage-name").textContent(), name);
      const visible = await page.locator(".theme-stage-canvas, #theme-play, #theme-listen").evaluateAll(nodes =>
        nodes.every(el => {
          const body = el.closest(".dialog-body").getBoundingClientRect();
          const target = el.getBoundingClientRect();
          return target.top >= body.top && target.bottom <= body.bottom;
        })
      );
      assert.ok(visible, JSON.stringify(viewport));
      await page.emulateMedia({ reducedMotion: "reduce" });
      const play = page.locator("#theme-play");
      await play.tap();
      assert.equal(await play.getAttribute("aria-pressed"), "true");
      await play.tap();
      assert.equal(await play.getAttribute("aria-pressed"), "false");
    } finally {
      await context.close();
    }
  }
});

test("설정 블록 색: 선택지 이름은 좁은 칸·넓은 글꼴에서도 한 줄이다", async () => {
  for (const [width, height] of [
    [844, 390],
    [1440, 900],
    [768, 1024],
  ]) {
    const { context, page, errors } = await openPage(null, undefined, { locale: "en-US", viewport: { width, height } });
    await page.addStyleTag({ content: ':root { --font-ui: "DejaVu Sans"; }' });
    await page.click("#open-settings");
    await page.click('#settings .dialog-tabs [data-value="visual"]');
    const lines = await page.locator("#set-palette > button").evaluateAll(buttons =>
      buttons.map(button => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return [button.textContent, new Set([...range.getClientRects()].map(r => Math.round(r.top))).size];
      })
    );
    assert.deepEqual(
      lines,
      [
        ["Theme", 1],
        ["Color-safe", 1],
        ["Custom", 1],
      ],
      `${width}×${height}`
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
});
