// 게임 루프: 고정 60Hz의 논리(tick·advanceRun)와 화면 주사율의 그리기(frame). 판 상태는 session.js가 가진다.
// 매 프레임 지나는 길이라 여기서는 새 객체를 만들거나 DOM을 찾지 않는다(필요한 것은 만들 때 받아 둔다).
import { BTN } from "../core/engine.js";
import { accentEnabled } from "../render/gameplay-accents.js";
import { advanceSplits, tookSplitLead } from "../modes/splits.js";
import { settleBattleFrame } from "../modes/versus.js";
import { t } from "../i18n/index.js";
import { hasHintControls } from "./mode-views/traits.js";
import { finesseAlertFor } from "../modes/finesse-alert.js";
import { createWakeLock } from "./wake-lock.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const FRAME_MS = 1000 / 60;
const MAX_CATCH_UP_MS = 250; // 시간이 크게 튀면(탭 복귀 등) 한꺼번에 따라잡지 않는다.
const GO_FRAMES = 20; // "GO!" — 이 동안에는 이미 플레이 중

/**
 * @param {{
 *   session: ReturnType<typeof import("./session.js").createSession>,
 *   runs: ReturnType<typeof import("./run-saver.js").createRunSaver>,
 *   getSettings: () => any,
 *   keyboard: any, touch: any, gestures: any, pad: any,
 *   renderer: any, replayCpuRenderer: any, raceRenderer: any, cpuRenderer: any, raceBoardVisible: MediaQueryList,
 *   hudView: any, meleeView: any, inputDisplay: any, sfx: any, sprintGuide: any, puzzleReview: any, undo: any,
 *   replayView: any, sceneView: any,
 *   setScreen: (screen: "menu" | "countdown" | "play" | "paused" | "results" | "replay") => void,
 *   finish: () => void,
 *   canUndoPieces: () => any,
 *   gestureTrainingOn: () => any,
 *   resetLessonHint: () => void,
 *   renderKeyHelp: () => void,
 *   renderSprintGuide: () => void,
 *   announce: (event: any) => void,
 *   announceText: (lines: string[], overCountdown?: boolean) => void,
 *   feedback: (events: any[]) => void,
 *   restartForFinesse: () => void,
 * }} deps
 */
export const createLoop = ({
  session,
  runs,
  getSettings,
  keyboard,
  touch,
  gestures,
  pad,
  renderer,
  replayCpuRenderer,
  raceRenderer,
  cpuRenderer,
  raceBoardVisible,
  hudView,
  meleeView,
  inputDisplay,
  sfx,
  sprintGuide,
  puzzleReview,
  undo,
  replayView,
  sceneView,
  setScreen,
  finish,
  canUndoPieces,
  gestureTrainingOn,
  resetLessonHint,
  renderKeyHelp,
  renderSprintGuide,
  announce,
  announceText,
  feedback,
  restartForFinesse,
}) => {
  const countdownEl = $("countdown");
  const wakeLock = createWakeLock();

  const advanceRun = (held, pressed, restoredStep = null) => {
    const reconstructing = restoredStep !== null;
    if (sceneView.current) return sceneView.step(held, pressed, reconstructing);
    if (canUndoPieces()) undo.track(session.game.state);
    const puzzleStep = restoredStep ?? (runs.journal ? runs.journal.entry.steps - 1 : null);
    const trackPuzzle = session.mode.puzzle && puzzleStep !== null;
    if (trackPuzzle) puzzleReview.track(session.game.state, puzzleStep);
    session.recorder?.input(held, pressed);
    const hadActive = Boolean(session.game.state.active);
    // 고정하면 레벨(중력)이 오를 수 있어 step() 전에 잰다
    const instantGravity = session.game.gravity === Infinity;
    const events = session.game.step({ held, pressed });
    if (session.firstSprint) sprintGuide.observe(events, reconstructing);
    if (session.versus) {
      const cpuInput = session.versus.bot.input();
      session.versus.recorder.input(cpuInput.held, cpuInput.pressed);
      session.versus.cpu.step(cpuInput);
      settleBattleFrame(session.game, session.versus.cpu, events);
    }
    if (session.melee) session.melee.match.step(events, session.melee.record);
    if (trackPuzzle) puzzleReview.finish(session.game.state, events);
    if (hasHintControls(session.mode) && events.some(event => event.type === "lock")) resetLessonHint();
    const extra = session.finesse?.frame(held, pressed, hadActive, events) ?? 0;
    const alert =
      !reconstructing && extra > 0 && !instantGravity
        ? finesseAlertFor(session.mode, getSettings().finesseAlert)
        : "off";
    // 끝난 판(마지막 피스의 실수)은 결과를 남긴다. 새 판이 시작되므로 이번 프레임의 나머지는 버린다
    if (alert === "restart" && !session.game.state.over) {
      restartForFinesse();
      announceText([t("피네스 +{n}", { n: extra }), t("다시 시작")], true);
      sfx.play("miss");
      return;
    }
    // 구간: Sprint는 줄 수, Master는 레벨
    const marks = session.mode.splits ?? session.mode.sections;
    if (marks) {
      const previous = session.splits;
      const { state } = session.game;
      session.splits = advanceSplits(
        marks,
        session.splits,
        session.mode.sections ? state.level : state.stats.lines,
        state.frame
      );
      if (
        session.mode.splits &&
        !reconstructing &&
        accentEnabled(getSettings().visual, "record") &&
        tookSplitLead(previous, session.splits, session.pbSplits)
      ) {
        hudView.pulseSplitLead();
      }
    }
    if (session.race) {
      if (!session.race.player.done) session.race.player.step();
      if (!reconstructing) hudView.updateRaceProgress();
    }
    if (reconstructing) return;
    inputDisplay.show(held, pressed);
    for (const e of events) {
      if (!session.versus || e.type !== "lock" || !e.lines) announce(e);
    }
    // 같은 고정의 줄 삭제 글씨에 덮이지 않게 그다음에 띄운다
    if (alert !== "off") announceText([t("피네스 +{n}", { n: extra })]);
    renderer.addEvents(events);
    sfx.events(events);
    if (alert === "sound" || alert === "restart") sfx.play("miss");
    feedback(events);
    if (events.some(e => e.type === "gameOver" || e.type === "finish")) finish();
  };

  const tick = () => {
    if (session.screen === "countdown") {
      keyboard.takePressed(); // 카운트다운 중 누른 키는 버린다(누르고 있는 키는 시작하자마자 반영).
      touch.takePressed();
      gestures.takePressed();
      session.countdown -= 1;
      if (session.countdown <= 0) {
        setScreen("play");
        session.goTimer = GO_FRAMES;
        countdownEl.dataset.phase = "go";
        $("countdown-label").textContent = t("시작!");
        sfx.play("go");
      }
      return;
    }
    if (session.screen === "replay") return replayView.tick();
    if (session.screen !== "play" || !session.game) return;
    if (session.goTimer > 0 && --session.goTimer === 0) countdownEl.hidden = true;
    const modeMask = sceneView.current?.target ? ~(BTN.HOLD | BTN.SOFT) : session.mode.lesson ? ~BTN.SOFT : -1;
    const rulesMask = session.rules.allow180 === false ? modeMask & ~BTN.R180 : modeMask;
    const burstMask = session.mode.burst ? rulesMask : rulesMask & ~BTN.BURST;
    const allowed = session.mode.melee ? burstMask : burstMask & ~BTN.TARGET;
    session.padIgnored &= pad.held;
    const buttonHeld = keyboard.held | (pad.held & ~session.padIgnored) | touch.held;
    const buttonPressed = keyboard.takePressed() | touch.takePressed();
    const training = gestureTrainingOn();
    const held = (gestures.held | (training ? 0 : buttonHeld)) & allowed;
    const pressed = (gestures.takePressed() | (training ? 0 : buttonPressed)) & allowed;
    runs.journal?.input(held, pressed);
    advanceRun(held, pressed);
    runs.save(false);
  };

  let padCount = 0;
  const frame = now => {
    if (runs.restoring) {
      session.last = now;
      requestAnimationFrame(frame);

      return;
    }
    pad.poll();
    // gamepadconnected 이벤트는 버튼을 한 번 눌러야 오는 브라우저가 있어 개수 변화로도 확인한다.
    if (pad.connected !== padCount) {
      padCount = pad.connected;
      renderKeyHelp();
      renderSprintGuide();
    }
    session.acc += Math.min(now - session.last, MAX_CATCH_UP_MS);
    session.last = now;
    if (
      session.screen !== "play" &&
      session.screen !== "countdown" &&
      !(session.screen === "replay" && !replayView.paused)
    )
      session.acc = 0;
    while (session.acc >= FRAME_MS) {
      tick();
      session.acc -= FRAME_MS;
    }
    // 리플레이는 되짚어 보는 화면이라 사라지는 블록도 모두 보인다
    renderer.draw(session.game, undefined, session.screen === "replay");
    if (session.screen === "replay" && replayView.player?.cpu) replayCpuRenderer.draw(replayView.player.cpu);
    if (session.race && !sceneView.current && session.screen !== "replay" && raceBoardVisible.matches)
      raceRenderer.draw(session.race.player.game);
    if (session.versus && session.screen !== "replay" && raceBoardVisible.matches) cpuRenderer.draw(session.versus.cpu);
    meleeView.draw();
    // 화면이 꺼지지 않게: 카운트다운·플레이와 다시 보기가 도는 동안만
    wakeLock.update(
      session.screen === "play" ||
        session.screen === "countdown" ||
        (session.screen === "replay" && !replayView.paused && replayView.player?.done === false)
    );
    hudView.update();
    inputDisplay.paint();
    requestAnimationFrame(frame);
  };

  return { advanceRun, frame };
};
