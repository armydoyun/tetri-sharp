// 판의 시작·일시정지·재개·확인(버릴까 묻기)·나가기. 판 상태는 session.js가 가지고, 여기서 화면(body[data-screen])과 함께 바꾼다.
// 결과 화면(finish)·돌아갈 목록(backList)·설정·리플레이 화면은 main.js가 조립해 넘긴다. 뒤에 만들어지는 모듈은 부를 때 찾는다.
import { createGame } from "../core/engine.js";
import { createBot } from "../ai/bot.js";
import { AMOUNT_FAMILIES, MODES } from "../modes/index.js";
import { PUZZLES } from "../modes/puzzles.js";
import { isRankedRules } from "../modes/ranks.js";
import { advanceSplits } from "../modes/splits.js";
import { createFinesseTracker } from "../modes/finesse.js";
import { TIME_SHIFT_STAGES, timeShiftMode } from "../modes/time-shift.js";
import { WIN } from "../modes/versus.js";
import { createMelee } from "../modes/melee.js";
import { createPlayer, createRecorder, replayMatches, verifyReplay } from "../replay/replay.js";
import { recordKey } from "../storage/records.js";
import { toEngineHandling } from "../storage/settings.js";
import { ROTATIONS } from "../rules/rotation/index.js";
import { button } from "../ui/components.js";
import { modeObjective, showModeHud } from "../ui/hud.js";
import { icon } from "../ui/icons.js";
import { keycap } from "../ui/keycap.js";
import { t } from "../i18n/index.js";
import { isShortGame } from "./result-model.js";
import { hasHintControls, hasLessonHints, isGuidedPractice, versusTitle } from "./mode-views/traits.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const READY_FRAMES = 40; // "READY"
/** 카운트다운 길이 설정 → 프레임 */
const COUNTDOWN_FRAMES = { normal: READY_FRAMES, short: 15, off: 0 };
/** 이 설정의 카운트다운 프레임 수 */
export const countdownFrames = settings => COUNTDOWN_FRAMES[settings.access.countdown] ?? READY_FRAMES;

/**
 * @param {{
 *   session: ReturnType<typeof import("./session.js").createSession>,
 *   rulesTrial: any,
 *   findMode: (id: string) => any,
 *   getSettings: () => any,
 *   currentRules: () => any,
 *   runs: ReturnType<typeof import("./run-saver.js").createRunSaver>,
 *   store: any,
 *   records: any,
 *   replays: any,
 *   sprintHistory: any,
 *   puzzleProgress: () => any,
 *   achievements: () => any,
 *   panels: Record<string, HTMLElement>,
 *   home: any,
 *   hudView: any,
 *   meleeView: any,
 *   renderer: any,
 *   sfx: any,
 *   sprintGuide: any,
 *   puzzleReview: any,
 *   showMenuNotice: (text: string) => void,
 *   renderKeyHelp: () => void,
 *   keysOf: (action: string) => string[],
 *   applyTouch: () => void,
 *   setInputEnabled: (on: boolean) => void,
 *   padHeld: () => number,
 *   releaseInput: () => void,
 *   resetLessonHint: () => void,
 *   backList: () => null | { label: string, open: () => void },
 *   replayView: () => any,
 *   sceneView: () => any,
 *   undo: () => any,
 *   fb: () => any,
 * }} deps
 */
export const createRun = ({
  session,
  rulesTrial,
  findMode,
  getSettings,
  currentRules,
  runs,
  store,
  records,
  replays,
  sprintHistory,
  puzzleProgress,
  achievements,
  panels,
  home,
  hudView,
  meleeView,
  renderer,
  sfx,
  sprintGuide,
  puzzleReview,
  showMenuNotice,
  renderKeyHelp,
  keysOf,
  applyTouch,
  setInputEnabled,
  padHeld,
  releaseInput,
  resetLessonHint,
  backList,
  replayView,
  sceneView,
  undo,
  fb,
}) => {
  const racePanel = $("race-panel");
  const versusPanel = $("versus-panel");
  const countdownEl = $("countdown");

  const showPanel = name => {
    if (
      name === "pause" &&
      (sceneView().current?.split || sceneView().current?.target || sceneView().current?.rescue) &&
      sceneView().current.ended
    )
      name = "sceneResult";
    for (const [key, el] of Object.entries(panels)) el.hidden = key !== name;
    // 결과 화면은 버튼이 아니라 패널 자체에 포커스를 둔다: 하드 드롭(Space)을 연타하다 끝났을 때
    // 그 입력이 "다시 하기"를 눌러 결과를 건너뛰지 않게. 다시 하기·메뉴는 단축키(R·Esc)나 클릭으로.
    // 첫 화면은 toMenu가 포커스를 정한다(마지막 모드·이어서 하기, 대화상자를 닫으면 연 버튼). 여기서 첫 버튼에 두면
    // 맨 위로 옮긴 처음 안내의 "안내 보기"가 포커스를 가져간다(5차 검수 U60)
    const target =
      name === "results" || name === "sceneResult"
        ? panels[name]
        : name && name !== "menu"
          ? /** @type {HTMLElement | null} */ (panels[name].querySelector("button:not(:disabled)"))
          : null;
    target?.focus();
    if (!name && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const setScreen = next => {
    session.screen = next;
    document.body.dataset.screen = next;
    setInputEnabled(next === "play" || next === "countdown");
    applyTouch();
    document.body.classList.toggle(
      "is-practice",
      Boolean(session.mode.practice && !isGuidedPractice(session.mode)) && next !== "menu"
    );
    document.body.classList.toggle("is-expedition", session.mode.expedition != null && next !== "menu");
    document.body.classList.toggle("is-time-shift", Boolean(session.mode.timeShift) && next !== "menu");
    document.body.classList.toggle("is-trial", Boolean(session.mode.trialCode) && next !== "menu");
    document.body.classList.toggle(
      "is-trial-failed",
      next === "results" &&
        Boolean(session.mode.trialCode) &&
        Boolean(session.game?.state.over) &&
        session.game?.state.over !== "clear"
    );
    document.body.classList.toggle("has-burst", Boolean(session.mode.burst) && next !== "menu");
    document.body.classList.toggle("has-lesson-hints", hasHintControls(session.mode) && next !== "menu");
    document.body.classList.toggle(
      "has-objective",
      Boolean(session.mode.objective) && next !== "menu" && next !== "replay"
    );
    document.body.classList.toggle("is-finesse-lesson", Boolean(session.mode.lesson) && next !== "menu");
    // 기록이 남는 판(기본 모드·오늘의 도전·CPU 대전·생존전): 일시정지 중에는 보드와 다음 피스를 가린다(css/stage.css, 5차 검수 G4)
    document.body.classList.toggle("is-ranked", next !== "menu" && playCounts());
    const title = session.mode.versus ? versusTitle(session.mode.versus) : session.mode.name;
    const modeTitle = session.reviewPractice ? t("마지막 수 연습 · {name}", { name: title }) : title;
    $("session-title").textContent = next === "menu" ? "" : sceneView().current ? sceneView().title() : modeTitle;
    $("session-title").classList.remove("is-secret");
    $("mode-objective-text").textContent = next === "menu" || next === "replay" ? "" : modeObjective(session.mode);
    $("time-shift-preview-status").textContent = "";
    const { timeShift, objective, practice } = session.mode;
    if ((timeShift || objective || practice) && next !== "menu") hudView.measureSideHud();
  };

  /** @param {boolean} [initial] 처음 열 때 @param {boolean} [keepFocus] 포커스는 옮기지 않는다(대화상자를 닫고 다시 그릴 때) */
  const toMenu = (initial = false, keepFocus = false) => {
    session.confirming = null;
    session.reviewPractice = false;
    const fromGame = session.screen !== "menu" && session.screen !== "replay";
    session.game = null;
    session.race = null;
    racePanel.hidden = true;
    session.versus = null;
    versusPanel.hidden = true;
    document.body.classList.remove("is-versus");
    session.melee = null;
    meleeView.show(null);
    setScreen("menu");
    countdownEl.hidden = true;
    home.render();
    runs.renderContinue();
    /** @type {HTMLButtonElement} */ ($("watch-last")).disabled = !replays.last();
    showPanel("menu");
    home.focus(session.mode, { continueButton: runs.button, initial, fromGame, keepFocus });
  };

  const start = (
    m,
    selectedRules = currentRules(),
    target = null,
    retrySeed = /** @type {number | undefined} */ (undefined),
    restored = null,
    confirmed = false
  ) => {
    if (runs.restoring) {
      if (!restored) return;
    } else if (m !== rulesTrial && !m.persistentBoard && !confirmed && runs.replacesSaved()) {
      runs.confirmReplace(() => start(m, selectedRules, target, retrySeed, restored, true));
      return;
    }
    session.confirming = null;
    if (session.screen === "replay") replayView().stop();
    session.mode = m;
    // 처음 안내는 어느 분량이든 스프린트를 한 번도 하지 않았을 때만
    session.firstSprint =
      m.family === "sprint" &&
      !target &&
      !session.finishedSprintHere &&
      AMOUNT_FAMILIES.sprint.every(s => !sprintHistory.rulesIds(s).length && !records.rulesIdsFor(s).length);
    sprintGuide.reset();
    puzzleReview.reset();
    session.failedPuzzleMove = null;
    session.reviewPractice = false;
    if (!runs.restoring && !m.practice && !m.timeShift && m.expedition == null && m.id !== "custom-puzzle")
      store.set("lastMode", m.id);
    // 끝이 없는 판: 저장해 둔 판이 있으면 그 판의 규칙·생성기 그대로 이어 간다
    const board = m.persistentBoard ? runs.savedBoard() : null;
    session.rules = board?.rules ?? m.rulesFor?.(selectedRules) ?? selectedRules;
    // 결과·메뉴에서 이 판을 연 패드 버튼(A 등)이 아직 눌려 있으면 새 판의 조작으로 새지 않게 뗄 때까지 무시한다
    session.padIgnored = padHeld();
    session.recordCheckJob?.cancel();
    session.recordCheckJob = null;
    session.runPlayerName = restored?.name ?? records.playerName;
    const seed = board?.seed ?? target?.replay.seed ?? retrySeed ?? m.fixedSeed ?? (Math.random() * 2 ** 32) >>> 0;
    $("race-label").textContent = target?.friend ? t("{name}의 기록", { name: target.friend }) : t("내 최고 기록");
    session.race = target ? { target, player: createPlayer(target.replay, findMode) } : null;
    racePanel.hidden = !session.race;
    session.game = createGame({
      rules: session.rules,
      handling: toEngineHandling(restored?.handling ?? getSettings().handling),
      seed,
      mode: m,
    });
    if (board) session.game.restore(board.snapshot);
    hudView.updateRaceProgress();
    // 대전: CPU도 같은 시드(같은 블록 순서)로 시작한다. 상대와 함께라야 재현되므로 리플레이는 남기지 않는다.
    if (m.versus) {
      const cpu = createGame({ rules: session.rules, seed, mode: m });
      session.versus = {
        cpu,
        bot: createBot({ game: cpu, rotation: ROTATIONS[session.rules.rotation], level: m.versus, seed }),
        recorder: createRecorder({ seed, mode: m, rules: session.rules, handling: cpu.handling }),
      };
      $("versus-name").textContent = versusTitle(m.versus);
    } else session.versus = null;
    versusPanel.hidden = !session.versus;
    document.body.classList.toggle("is-versus", Boolean(session.versus));
    // 생존전: CPU 여럿도 같은 시드. 다시 보기에서 빠르게 감으려고 CPU가 누른 입력도 함께 적어 둔다
    if (m.melee) {
      const match = createMelee({ me: session.game, mode: m, seed });
      const recorders = match.cpus.map(cpu =>
        createRecorder({ seed, mode: m, rules: session.rules, handling: cpu.handling })
      );
      session.melee = { match, recorders, record: (i, input) => recorders[i].input(input.held, input.pressed) };
    } else session.melee = null;
    meleeView.show(session.melee?.match ?? null);
    session.recorder = m.noReplay
      ? null
      : createRecorder({ seed, mode: m, rules: session.rules, handling: session.game.handling });
    session.finesse = createFinesseTracker(session.game, ROTATIONS[session.rules.rotation]);
    session.splits = [];
    showModeHud(m, false, getSettings().hudStats);
    session.resultPbSplits = m.splits ? records.best(m, session.rules)?.splits : undefined;
    session.pbSplits = target?.splits ?? session.resultPbSplits;
    if (restored) {
      session.resultPbSplits = restored.resultPbSplits;
      session.pbSplits = restored.pbSplits;
    }
    session.acc = 0;
    session.countdown = hasLessonHints(m) || m.battleLesson || m.timeShift ? 0 : countdownFrames(getSettings());
    if (hasHintControls(m)) resetLessonHint();
    updateBackLabels();
    session.goTimer = 0;
    undo().reset();
    showPanel(null);
    fb().clearAction();
    renderer.clearEffects();
    hudView.cancelSplitPulse();
    renderKeyHelp();
    setScreen("countdown");
    window.scrollTo(0, 0);
    countdownEl.hidden = false;
    countdownEl.dataset.phase = "ready";
    $("countdown-label").textContent = t("준비");
    // 카운트다운 "없음": 바로 시작
    if (runs.restoring) return;
    if (m !== rulesTrial) {
      runs.begin(seed, target);
      runs.save();
    }
    if (session.countdown <= 0) {
      countdownEl.hidden = true;
      setScreen("play");
      sfx.play("go");
    } else sfx.play("ready");
    fb().say(t("{mode} 시작", { mode: session.mode.name }));
  };

  /** 이 모드·규칙의 최고 기록과 그 리플레이(둘이 같은 판이고, 끝까지 간 판일 때만) */
  const raceTargetFor = (m, ruleSet) => {
    if (!m.race) return null;
    const best = records.best(m, ruleSet);
    if (!best) return null;
    const replay = replays.best(recordKey(m, ruleSet));
    if (
      !replay ||
      replay.mode !== m.id ||
      replay.rules.id !== ruleSet.id ||
      replay.result.over !== m.race.finish ||
      !replayMatches(replay, best)
    )
      return null;
    return { replay, best };
  };

  const startRace = (m, selected = currentRules()) => {
    const target = raceTargetFor(m, selected);
    if (!target) return;
    let targetSplits = [];
    const verified = verifyReplay(target.replay, findMode, state => {
      if (m.splits) targetSplits = advanceSplits(m.splits, targetSplits, state.stats.lines, state.frame);
    });
    if (!verified.ok || verified.actual.over !== m.race.finish) {
      const message = t("이 최고 기록은 현재 버전에서 재현할 수 없어요. 새 최고 기록이 필요해요.");
      if (session.screen === "results") $("results-split-note").textContent = message;
      else showMenuNotice(message);
      return;
    }
    start(m, selected, { ...target, splits: targetSplits });
  };

  /** @param {Parameters<typeof timeShiftMode>[2]} source */
  const startTimeShift = (stage = TIME_SHIFT_STAGES[0], past = null, source = "official") => {
    const m = timeShiftMode(past, stage, source);
    start(m, m.rules);
  };

  const pause = () => {
    if (runs.restoring) return;
    if (session.screen !== "play" && session.screen !== "countdown") return;
    session.pausedFrom = session.screen;
    setScreen("paused");
    showPanel("pause");
    $("resume-save-status").textContent = "";
    runs.save();
  };

  $("pause-game").addEventListener("click", pause);

  const resume = () => {
    if (session.screen !== "paused" || sceneView().current?.ended) return;
    session.confirming = null;
    showPanel(null);
    setScreen(session.pausedFrom);
  };

  // ---- 진행 중인 판을 버리기 전에 묻기(R 다시 시작 · 로고로 첫 화면) ----

  /** 게임이 진행 중(끝나지 않음)이라 버리면 잃는 게 있는가 */
  const inProgress = () => session.screen === "play" || session.screen === "countdown" || session.screen === "paused";

  /** 결과·일시정지의 "첫 화면" 단추: 퍼즐·연습이면 "퍼즐 목록"·"연습 목록" */
  const updateBackLabels = () => {
    const back = backList();
    const listLabel = back && (session.mode === rulesTrial ? back.label : t("목록으로"));
    /** @type {HTMLElement} */ (panels.results.querySelector('[data-action="menu"] .btn-label')).textContent =
      listLabel || t("첫 화면");
    if (!sceneView().current)
      /** @type {HTMLElement} */ (panels.pause.querySelector('[data-action="menu"] .btn-label')).textContent =
        listLabel || t("첫 화면으로");
    updateTimeShiftPause();
  };

  /**
   * 시간차 일시정지: 다시 시작이 어느 플레이를 다시 하는지 이름으로 보이고,
   * 공식 단계의 두 번째 플레이에서는 첫 번째 플레이(기록)로 돌아가는 "처음부터"를 더한다.
   * 받은 도전은 기록이 친구 것이라 처음부터가 없다.
   */
  const updateTimeShiftPause = () => {
    if (sceneView().current) return;
    $("pause-time-shift-reset")?.remove();
    /** @type {HTMLElement} */ (panels.pause.querySelector('[data-action="retry"] .btn-label')).textContent =
      session.mode.timeShift && session.mode.timeShiftSource !== "demo"
        ? session.mode.past
          ? t("2차 재도전")
          : t("다시 기록")
        : t("다시 시작");
    if (session.mode.timeShiftSource !== "official" || !session.mode.past) return;
    panels.pause.querySelector('[data-action="menu"]').before(
      button({
        id: "pause-time-shift-reset",
        label: t("처음부터"),
        icon: "restart",
        onClick: () => askConfirm("record"),
      })
    );
  };

  /** 첫 화면으로 — 퍼즐·연습이면 그 목록을 위에 연다 */
  const leaveToMenu = () => {
    const back = backList();
    if (session.mode === rulesTrial) session.mode = findMode(store.get("lastMode", null));
    toMenu(false, Boolean(back));
    // Esc로 왔으면 같은 키 입력이 방금 연 목록을 바로 닫는다(대화상자의 Esc 닫기) → 키 처리가 끝난 뒤에 연다
    if (back) setTimeout(back.open, 0);
  };

  const askConfirm = kind => {
    if (!inProgress() || session.confirming) return;
    // 판이 저장되는 모드는 나가도 잃는 것이 없다 → 묻지 않고 저장하고 나간다
    if (kind === "menu" && session.mode.persistentBoard) {
      pause();
      runs.save();
      runs.clear();
      leaveToMenu();
      return;
    }
    session.confirmWasPaused = session.screen === "paused";
    pause();
    session.confirming = kind;
    const record = kind === "record";
    const restart = kind === "restart" || record;
    panels.confirm.querySelector(".confirm-cancel-text").textContent = session.confirmWasPaused
      ? t("취소")
      : t("계속하기");
    // "계속하기"는 판으로 돌아가니 재생 표시, "취소"는 일시정지 화면으로 돌아가니 뒤로 표시
    /** @type {HTMLElement} */ (panels.confirm.querySelector(".confirm-cancel-icon")).replaceChildren(
      icon(session.confirmWasPaused ? "arrow-left" : "play")
    );
    const back = backList();
    $("confirm-title").textContent = record
      ? t("첫 번째 플레이부터 다시 기록할까요?")
      : restart && session.mode.persistentBoard
        ? t("판을 지우고 새로 시작할까요?")
        : restart
          ? session.mode.timeShift && session.mode.past
            ? t("두 번째 플레이를 다시 할까요?")
            : t("다시 시작할까요?")
          : back
            ? t("{list}으로 갈까요?", { list: back.label })
            : t("첫 화면으로 갈까요?");
    const ok = /** @type {HTMLElement} */ (panels.confirm.querySelector('[data-confirm="ok"]'));
    /** @type {HTMLElement} */ (ok.querySelector(".confirm-ok-icon")).replaceChildren(
      icon(restart ? "restart" : "menu")
    );
    /** @type {HTMLElement} */ (ok.querySelector(".confirm-ok-text")).textContent = record
      ? t("처음부터")
      : restart
        ? t("다시 시작")
        : back
          ? t("{list}으로", { list: back.label })
          : t("첫 화면으로");
    $("confirm-desc").textContent =
      restart && session.mode.persistentBoard
        ? t("저장해 둔 판과 줄 수가 지워져요.")
        : t("진행 중인 판은 저장되지 않고 사라져요.");
    const first = keysOf("RESTART")[0];
    /** @type {HTMLElement} */ (ok.querySelector(".confirm-ok-key")).replaceChildren(
      ...(kind === "restart" && first ? [keycap(first)] : [])
    );
    showPanel("confirm");
  };

  const cancelConfirm = () => {
    if (!session.confirming) return;
    session.confirming = null;
    if (session.confirmWasPaused) showPanel("pause");
    else resume();
  };

  /** 업적을 셀 수 있는 판: 메뉴의 실제 모드·오늘의 도전·CPU 대전·생존전(연습·퍼즐·장면 연습 제외) */
  const playCounts = () =>
    !sceneView().current &&
    !session.mode.persistentBoard &&
    (MODES.includes(session.mode) ||
      Boolean(session.mode.daily) ||
      Boolean(session.mode.versus) ||
      Boolean(session.mode.melee));

  /** 업적 판정에 넘길 이번 판 정보 */
  const achievementContext = (state, abandoned = false) => ({
    mode: session.mode,
    state,
    // Custom 규칙 판은 플레이 업적(첫 줄·4줄 등)만 센다. 모드 업적·누적은 기본 규칙 판만(기록 비교) — 2차 평가 F22
    real: playCounts() && isRankedRules(session.rules),
    played: playCounts(),
    won: Boolean(session.mode.versus) && state.over === WIN,
    short: isShortGame(session.mode, state),
    abandoned,
    puzzlesCleared: puzzleProgress().cleared(),
    puzzles: PUZZLES,
  });

  /**
   * 판을 중간에 그만둘 때(첫 화면으로·다시 하기): 그때까지 이룬 플레이 업적(첫 줄·4줄 등)은 남긴다.
   * 예전에는 끝까지 가야만 판정해서, 줄을 지우고 나가면 업적이 안 쌓였다. 누적 합계에는 더하지 않는다.
   */
  const keepAbandonedAchievements = () => {
    if (!session.game || session.game.state.over || !playCounts()) return [];
    return achievements().evaluate(achievementContext(session.game.state, true));
  };

  const acceptConfirm = () => {
    const kind = session.confirming;
    if (!kind) return;
    session.confirming = null;
    const kept = keepAbandonedAchievements();
    if (kind === "restart" && session.mode.persistentBoard) {
      runs.discardBoard();
      // 새 판은 지금 고른 규칙으로
      start(session.mode);
    } else if (kind === "restart") start(session.mode, session.rules, session.race?.target);
    else if (kind === "record") startTimeShift(session.mode.timeShift);
    else {
      runs.clear();
      if (sceneView().current) {
        sceneView().exit();
        replayView().stop();
      }
      leaveToMenu();
      if (kept.length) showMenuNotice(t("업적 달성 · {names}", { names: kept.map(a => a.name).join(", ") }));
    }
  };

  for (const btn of panels.confirm.querySelectorAll("[data-confirm]")) {
    btn.addEventListener("click", () =>
      btn.getAttribute("data-confirm") === "ok" ? acceptConfirm() : cancelConfirm()
    );
  }

  /**
   * 피네스 실수로 다시 시작(설정 finesseAlert). 직접 "다시 시작"한 것과 같다: 그만둔 판은 기록표·리플레이·스프린트
   * 최근 판에 남지 않고, 이미 이룬 플레이 업적만 남는다.
   */
  const restartForFinesse = () => {
    keepAbandonedAchievements();
    // 방금 누른 하드 드롭·방향키가 새 판으로 새지 않게 뗀 것으로 친다(패드는 start가 padIgnored로 거른다)
    releaseInput();
    start(session.mode, session.rules, session.race?.target, undefined, null, true);
  };

  return {
    restartForFinesse,
    showPanel,
    setScreen,
    toMenu,
    start,
    startRace,
    raceTargetFor,
    startTimeShift,
    pause,
    resume,
    inProgress,
    updateBackLabels,
    leaveToMenu,
    askConfirm,
    cancelConfirm,
    acceptConfirm,
    playCounts,
    achievementContext,
    keepAbandonedAchievements,
  };
};
