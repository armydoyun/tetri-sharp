// 진입점: 화면 흐름(메뉴 → 카운트다운 → 플레이 → 결과), 게임 루프, 입력, 설정, 기록을 연결한다.
// 로직은 고정 60Hz로 진행하고 화면은 모니터 주사율대로 그린다.
import { BTN, createGame } from "./core/engine.js";
import { createRenderer } from "./render/canvas.js";
import { accentEnabled } from "./render/gameplay-accents.js";
import { createKeyboard } from "./input/keyboard.js";
import { createTouch, touchVisible } from "./input/touch.js";
import { compilePadmap, createGamepad } from "./input/gamepad.js";
import { compileKeymap } from "./input/keymap.js";
import { isRankedRules } from "./modes/ranks.js";
import { createRuleSlots } from "./storage/rule-slots.js";
import { createAchievements } from "./storage/achievements.js";
import { createAchievementsUI } from "./ui/achievements.js";
import { ENDLESS, MODES, RECORD_MODES, findMode as findBaseMode } from "./modes/index.js";
import { dailyMode, findDaily } from "./modes/daily.js";
import { recentDailyKeys } from "./modes/daily-calendar.js";
import { decodeReplayCode, encodeReplayCode, replayLink } from "./replay/share.js";
import { createDailyUI } from "./ui/daily.js";
import { createDailyPuzzleUI } from "./ui/daily-puzzle.js";
import { dailyPuzzleMode } from "./modes/daily-puzzle.js";
import { createDailyPuzzleProgress } from "./storage/daily-puzzle.js";
import { createStore } from "./storage/store.js";
import { runFingerprint } from "./storage/suspended-run.js";
import { loadSettings, sanitizeSettings, saveSettings, toEngineHandling } from "./storage/settings.js";
import { createRecords } from "./storage/records.js";
import { createSettingsUI } from "./ui/settings.js";
import { createRulesUI, noRuleChanges, ruleChanges } from "./ui/rules.js";
import { createAsk } from "./ui/ask.js";
import { button } from "./ui/components.js";
import { createRecordsUI } from "./ui/records.js";
import { createStatsUI } from "./ui/stats.js";
import { createPracticeUI } from "./ui/practice.js";
import { createExpeditionUI } from "./ui/expedition.js";
import { EXPEDITION_STAGES } from "./modes/expedition.js";
import { createExpeditionProgress } from "./storage/expedition-progress.js";
import { practiceMode } from "./modes/practice.js";
import { advanceSplits, tookSplitLead } from "./modes/splits.js";
import { hydrateIcons, icon } from "./ui/icons.js";
import { keycap } from "./ui/keycap.js";
import {
  replayMatches,
  createPlayer,
  createRecorder,
  createReplayStore,
  sanitizeReplay,
  verifyReplay,
} from "./replay/replay.js";
import { recordKey } from "./storage/records.js";
import { MODERN, PRESETS } from "./rules/presets.js";
import { ruleLabel } from "./i18n/rule-label.js";
import { makeCustomRules, sanitizeRuleBody } from "./rules/sanitize.js";
import { createSfx } from "./audio/sfx.js";
import { DOWNSTACK_LESSONS } from "./modes/downstack.js";
import { BUILD_LESSONS } from "./modes/build-lessons.js";
import { BATTLE_LESSONS } from "./modes/battle-lessons.js";
import { GESTURE_LESSONS } from "./modes/gesture-lessons.js";
import { INTRO_LESSONS } from "./modes/intro-lessons.js";
import { createPracticeProgress } from "./storage/practice-progress.js";
import { SPRINT_HISTORY_KEY, createSprintHistory } from "./storage/sprint-history.js";
import { FINESSE_LESSONS } from "./modes/finesse-lessons.js";
import { createFinesseTracker } from "./modes/finesse.js";
import { createReplayPlayer } from "./app/replay-player.js";
import { createScenePractice } from "./app/scene-practice.js";
import { createRunSaver } from "./app/run-saver.js";
import { createSession } from "./app/session.js";
import { ROTATIONS } from "./rules/rotation/index.js";
import { STYLES, WIN, settleBattleFrame, versusMode, versusStatKey } from "./modes/versus.js";
import { createBot } from "./ai/bot.js";
import { createGestures } from "./input/gestures.js";
import { createUndo } from "./modes/undo.js";
import { createHelpUI } from "./ui/help.js";
import { PUZZLES, createPuzzleProgress, findPuzzle, puzzleMode } from "./modes/puzzles.js";
import { describeSteps } from "./modes/puzzle-hint.js";
import { createSolver, SOLVER_UNAVAILABLE } from "./app/solver.js";
import { decodePuzzle, searchOptions } from "./modes/custom-puzzle.js";
import { customPuzzleMode } from "./modes/custom-puzzle-mode.js";
import { sceneToPuzzle } from "./modes/puzzle-edit.js";
import { createPuzzleEditor } from "./ui/puzzle-editor.js";
import { createCustomPuzzles } from "./storage/custom-puzzles.js";
import { createPuzzleUI } from "./ui/puzzles.js";
import { TIME_SHIFT_ID, TIME_SHIFT_STAGES, timeShiftDemo, timeShiftMode, timeShiftTurns } from "./modes/time-shift.js";
import { encodeTimeShiftChallenge } from "./modes/time-shift-share.js";
import { createTimeShiftProgress } from "./storage/time-shift-progress.js";
import { createTimeShiftUI } from "./ui/time-shift.js";
import { packStageMode } from "./modes/puzzle-pack.js";
import { createPuzzlePacks } from "./storage/puzzle-packs.js";
import { createPuzzlePacksUI } from "./ui/puzzle-packs.js";
import { createShareUI } from "./ui/share.js";
import { createVersusUI } from "./ui/versus.js";
import { lang, t, translateDom } from "./i18n/index.js";
import { createFeedback } from "./app/feedback.js";
import { createPuzzleReview, reconstructPuzzleReview, reviewReason } from "./app/puzzle-review.js";
import { showPuzzleReview } from "./ui/puzzle-review.js";
import { createInputDisplay } from "./app/input-display.js";
import { createKeyHelp } from "./app/key-help.js";
import { createSprintGuide } from "./app/sprint-guide.js";
import { setupBackup } from "./app/backup.js";
import { downloadJson } from "./app/download.js";
import { importStartupLink, reloadOnLinkHash } from "./app/link-import.js";
import { setupBackGuard } from "./app/back-guard.js";
import { closeRun, saveResult } from "./app/finish.js";
import { isShortGame, resultModel } from "./app/result-model.js";
import { drawResults } from "./ui/results.js";
import { RULE_CHOICES, createHome, createMenuNotice } from "./ui/home.js";
import { createHud, modeObjective, setText, showModeHud } from "./ui/hud.js";

const FRAME_MS = 1000 / 60;
const MAX_CATCH_UP_MS = 250; // 시간이 크게 튀면(탭 복귀 등) 한꺼번에 따라잡지 않는다.
const READY_FRAMES = 40; // "READY"
/** 카운트다운 길이 설정 → 프레임 */
const COUNTDOWN_FRAMES = { normal: READY_FRAMES, short: 15, off: 0 };
const SAVE_INTERVAL = 600; // 강제 종료에 대비해 10초마다 저장한다.
const GO_FRAMES = 20; // "GO!" — 이 동안에는 이미 플레이 중

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const canvas = /** @type {HTMLCanvasElement} */ ($("board"));
const panels = {
  menu: $("menu"),
  pause: $("pause"),
  confirm: $("confirm"),
  results: $("results"),
  sceneResult: $("scene-result"),
};
const countdownEl = $("countdown");
const store = createStore();
const records = createRecords(store);
const practiceProgress = createPracticeProgress(store);
const expeditionProgress = createExpeditionProgress(store);
const timeShiftProgress = createTimeShiftProgress(store);
const sprintHistory = createSprintHistory(store);
const sprintGuide = createSprintGuide($("sprint-guide"));
let settings = loadSettings(store);
let bindings = compileKeymap(settings.keymap);
let padBindings = compilePadmap(settings.padmap);

/** 화면 색: 시스템이면 표시를 지워 미디어 쿼리를 따르고, 아니면 html[data-scheme]으로 덮는다 */
const applyScheme = () => {
  if (settings.scheme === "system") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = settings.scheme;
  // 게임 화면: 늘 어둡게(기본) 또는 화면 색 따르기 — css/tokens.css
  document.body.dataset.gameSurface = settings.gameSurface;
  document.body.classList.toggle("show-inputs", settings.visual.inputs === "on");
  refreshBoardColors();
};

const renderer = createRenderer(canvas, { getVisual: () => settings.visual });
/** 지금 쓸 효과음 묶음(테마 키): 고정했으면 그 테마의 소리, 아니면 게임 테마의 소리 */
const soundSetFor = (themeId = settings.visual.theme) => (settings.sound === "theme" ? themeId : settings.sound);
const sfx = createSfx({ getVolume: () => settings.volume, getSet: () => soundSetFor() });
const racePanel = $("race-panel");
const raceBoard = /** @type {HTMLCanvasElement} */ ($("race-board"));
const raceBoardVisible = window.matchMedia("(width > 720px)");
const raceRenderer = createRenderer(raceBoard, {
  compact: true,
  getVisual: () => settings.visual,
});

// ---- CPU 대전: 상대 엔진 + CPU 입력 ----
const versusPanel = $("versus-panel");
const cpuRenderer = createRenderer(/** @type {HTMLCanvasElement} */ ($("cpu-board")), {
  compact: true,
  getVisual: () => settings.visual,
});
const replayCpuRenderer = createRenderer(/** @type {HTMLCanvasElement} */ ($("replay-cpu-board")), {
  getVisual: () => settings.visual,
});
const refreshBoardColors = () => {
  renderer.invalidate();
  replayCpuRenderer.invalidate();
};
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refreshBoardColors);
applyScheme();
/** "CPU · 쉬움", 균형이 아닌 성향이면 "CPU · 쉬움 · 4줄 노림" */
const versusTitle = versus => {
  const style = STYLES.find(x => x.id === versus.style);
  return style && style.id !== "balanced"
    ? t("CPU · {level} · {style}", { level: versus.name, style: style.name })
    : t("CPU · {level}", { level: versus.name });
};
/** 난이도별 전적 */
const versusStats = () => {
  const raw = store.get("versus:stats", {});
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
};
const addVersusResult = (levelId, won) => {
  const all = versusStats();
  const s = all[levelId] && typeof all[levelId] === "object" ? all[levelId] : { win: 0, loss: 0 };
  all[levelId] = { win: (s.win | 0) + (won ? 1 : 0), loss: (s.loss | 0) + (won ? 0 : 1) };
  store.set("versus:stats", all);
};

/** 모드 찾기: 오늘의 도전(날짜별) + 나머지 */
const findMode = id => findDaily(id) ?? findPuzzle(id) ?? findBaseMode(id);

// ---- 규칙 선택 (Modern / Retro / Arcade / Custom) ----

let ruleChoice = RULE_CHOICES.includes(store.get("lastRules", null)) ? store.get("lastRules", null) : "modern";
// 내 규칙(이름 붙인 Custom 규칙 여러 개). customBody는 지금 고른 규칙의 내용
const ruleSlots = createRuleSlots(store);
let customBody = ruleSlots.active().body;
/** 지금 고른 규칙 */
const currentRules = () => (ruleChoice === "custom" ? makeCustomRules(customBody) : PRESETS[ruleChoice]);
/** 규칙 id → 규칙: 프리셋이거나 지금 쓰는 Custom 규칙일 때만(다른 Custom 내용은 기록에 id만 있다) */
const rulesById = id => {
  if (PRESETS[id]) return PRESETS[id];
  const slot = ruleSlots.read().slots.find(x => makeCustomRules(x.body).id === id);
  return slot ? makeCustomRules(slot.body) : null;
};

// ---- 판 상태(js/app/session.js) ----
const session = createSession({
  mode: findMode(store.get("lastMode", null)),
  rules: currentRules(),
  isRestoring: () => runs.restoring,
});

// ---- 이어서 하기 ----
/** 이어서 하기(js/app/run-saver.js): 기록·저장·되살리기. 판을 시작하고 진행하는 일은 아래 hooks가 맡는다 */
const runs = createRunSaver({
  store,
  findMode,
  lessons: [
    INTRO_LESSONS,
    GESTURE_LESSONS,
    BATTLE_LESSONS,
    BUILD_LESSONS,
    DOWNSTACK_LESSONS,
    FINESSE_LESSONS,
    EXPEDITION_STAGES,
  ],
  // ask는 아래에서 정의된다: 부를 때 찾는다
  ask: options => ask(options),
  saveInterval: SAVE_INTERVAL,
  live: {
    journalInfo: () => ({
      mode: session.mode,
      rules: session.rules,
      handling: settings.handling,
      name: session.runPlayerName,
      resultPbSplits: session.resultPbSplits,
      pbSplits: session.pbSplits,
      arsSpinFacing:
        session.rules.rotation === "ars" &&
        session.rules.tspin === "threeCorner" &&
        session.game?.legacyArsSpin === false,
    }),
    game: () => session.game,
    sceneEnded: () => Boolean(sceneView.current?.ended),
    fingerprint: () =>
      runFingerprint(session.game, sceneView.current ? null : (session.versus?.cpu ?? session.race?.player.game)),
    paused: () => session.screen === "paused",
  },
  hooks: {
    canRestore: () => session.screen === "menu",
    /** 저장된 판과 같은 시드·규칙으로 판(또는 장면 연습)을 연다 */
    prepare(entry, m, handling) {
      session.restoredSteps = 0;
      if (entry.scene) {
        const source = sanitizeReplay(entry.scene.source, findMode);
        if (!source || source.mode !== m.id) throw new Error("scene");
        replayView.start(source, "menu", "", true);
        replayView.seek(entry.scene.returnFrame, true);
        const { split, target, rescue } = entry.scene;
        sceneView.enter(split, target, rescue, { ...entry, handling });
        if (!sceneView.current) throw new Error("scene");
      } else {
        const savedRules =
          m.puzzle || m.timeShift || m.expedition != null || isGuidedPractice(m)
            ? m.rules
            : (PRESETS[entry.rules.id] ?? makeCustomRules(entry.rules));
        const replay = entry.target && sanitizeReplay(entry.target.replay, findMode);
        if (entry.target && (!replay || replay.mode !== m.id)) throw new Error("race");
        start(m, savedRules, replay ? { ...entry.target, replay } : null, entry.seed, { ...entry, handling });
      }
      countdownEl.hidden = false;
      countdownEl.dataset.phase = "ready";
      $("countdown-label").textContent = t("저장된 판을 불러오는 중…");
    },
    applyAction(kind, value) {
      if (kind === "handling") applyRunHandling(sanitizeSettings({ handling: value }).handling);
      if (kind === "undo" && !undo.undo(session.game.state)) throw new Error("undo");
      // 퍼즐의 첫 수 보기는 판을 바꾸지 않는 표시라 다시 할 것이 없다(연습의 힌트만 단계가 남는다)
      if (kind === "hint" && !session.mode.puzzle) applyLessonHint();
    },
    applyInput(held, pressed) {
      if (session.game.state.over) throw new Error("finished");
      advanceRun(held, pressed, session.restoredSteps++);
      if ((session.game.state.over && session.game.state.over !== "rewind") || sceneView.current?.ended)
        throw new Error("finished");
    },
    adopted(m) {
      if (m.trialCode) puzzleEditor.load(m.trialCode);
    },
    failed() {
      if (sceneView.current) sceneView.exit();
      replayView.stop();
      toMenu();
      countdownEl.hidden = true;
      showMenuNotice(t("저장된 판을 이어서 할 수 없어요."));
    },
    unavailable() {
      showMenuNotice(t("저장된 시간차 판의 단계나 기록이 현재 버전과 맞지 않아요."));
    },
    /** 되살린 뒤: 화면 시계를 새로 맞추고 카운트다운부터 */
    restored() {
      if (session.game.state.over === "rewind") return finish();
      if (session.race) hudView.updateRaceProgress();
      if (sceneView.current?.split) sceneView.updateSplitProgress(session.game.state);
      renderer.clearEffects();
      session.acc = 0;
      session.last = performance.now();
      session.countdown = session.mode.timeShift ? 0 : (COUNTDOWN_FRAMES[settings.access.countdown] ?? READY_FRAMES);
      countdownEl.hidden = !session.countdown;
      $("countdown-label").textContent = t("준비");
      setScreen(session.countdown ? "countdown" : "play");
      $("pause-game").focus({ preventScroll: true });
      runs.save();
    },
  },
});

// ---- 표시 도우미 ----

const { showMenuNotice, showLinkError } = createMenuNotice();
/** 데이터 작업(백업·리플레이 파일) 결과: 설정이 열려 있으면 설정의 알림 칸, 아니면 첫 화면 알림 줄 */
const notifyData = text => {
  if (settingsUI.isOpen) settingsUI.notify(text);
  else showMenuNotice(text);
};

const showPanel = name => {
  if (
    name === "pause" &&
    (sceneView.current?.split || sceneView.current?.target || sceneView.current?.rescue) &&
    sceneView.current.ended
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

/** @type {ReturnType<typeof createGamepad> | null} 아래에서 만든 뒤 채운다 */
let padRef = null;
const keyHelp = createKeyHelp({
  target: $("key-help"),
  getSettings: () => settings,
  getRules: () => session.game?.rules ?? currentRules(),
  padConnected: () => Boolean(padRef?.connected),
});
const keysOf = keyHelp.keysOf;
const renderKeyHelp = () => {
  keyHelp.render();
  const active = session.game?.rules ?? currentRules();
  const rotate180 = /** @type {HTMLButtonElement} */ (document.querySelector('[data-touch="R180"]'));
  rotate180.disabled = active.allow180 === false;
  // 홀드가 없는 규칙(레트로·시간차): 눌러도 아무 일이 없는 버튼은 자리만 남기고 끈다
  const hold = /** @type {HTMLButtonElement} */ (document.querySelector('[data-touch="HOLD"]'));
  hold.disabled = active.hold?.enabled === false;
};

const rulesTrial = {
  ...ENDLESS,
  id: "rules-trial",
  name: t("규칙 시험 플레이"),
  description: t("무한 모드에서 지금 규칙을 시험해요. 기록은 남지 않아요."),
  practice: true,
  noReplay: true,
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

// ---- 첫 화면(js/ui/home.js) ----

const home = createHome({
  read: () => ({ ruleSet: currentRules(), ruleChoice, customBody }),
  findMode,
  records,
  ruleSlots,
  versusStats: () => versusStats(),
  expeditionProgress,
  timeShiftProgress,
  puzzleProgress: () => puzzleProgress,
  achievements: () => achievements,
  onRuleChoice: id => {
    ruleChoice = id;
    store.set("lastRules", id);
    home.render();
    renderKeyHelp();
  },
  onRuleSlot: index => {
    ruleSlots.select(index);
    customBody = ruleSlots.active().body;
    home.render();
    renderKeyHelp();
  },
  onShareRules: () => rulesUI.open("share"),
  onStart: m => start(m),
  onVersus: () => versusUI.open(),
  onDaily: () => dailyUI.open(),
  onExpedition: () => expeditionUI.open(),
});

// ---- 오늘의 도전 ----

const dailyEntry = key => {
  const mode = dailyMode(key);
  const best = records.best(mode, MODERN);
  return { mode, best, replay: best ? replays.forEntry(recordKey(mode, MODERN), best) : null };
};

/** 받은 코드로 겨루기. 문제가 있으면 알림 문구를 돌려준다 */
const raceFromCode = async text => {
  const raw = await decodeReplayCode(text);
  const replay = raw && sanitizeReplay(raw, findMode);
  if (!replay) return t("읽을 수 없는 코드예요");
  const m = findDaily(replay.mode);
  // 끝까지 간 결과만(Sprint·Dig는 완료, Ultra는 시간 종료 — 모드의 달리기 완주 조건)
  if (!m || replay.rules.id !== MODERN.id || replay.result.over !== (m.race?.finish ?? "clear"))
    return t("오늘의 도전을 끝까지 간 결과 코드만 겨룰 수 있어요");
  let targetSplits = [];
  const verified = verifyReplay(replay, findMode, state => {
    if (m.splits) targetSplits = advanceSplits(m.splits, targetSplits, state.stats.lines, state.frame);
  });
  if (!verified.ok) return t("이 코드는 결과를 다시 만들 수 없어요. 다른 버전일 수 있어요");
  const r = replay.result;
  const best = { frames: r.frames, lines: r.lines, pieces: r.pieces, score: r.score };
  start(m, MODERN, { replay, best, splits: targetSplits, friend: replay.name || t("상대") });
  return null;
};

const dailyUI = createDailyUI({
  dialog: /** @type {HTMLDialogElement} */ ($("daily")),
  dates: recentDailyKeys,
  getEntry: dailyEntry,
  makeCode: replay => encodeReplayCode(replay, records.playerName),
  makeLink: code => replayLink(code, location.href),
  onStart: mode => start(mode, MODERN),
  onWatch: replay => replayView.start(replay, "menu", "", true),
  onRace: raceFromCode,
});
/**
 * 대화상자를 닫은 뒤 연 버튼으로 포커스를 돌려준다. close 이벤트는 조금 늦게 오므로,
 * 그 사이 사용자가 다른 조작으로 옮겨 갔으면(보이는 조작에 포커스가 있으면) 빼앗지 않는다.
 * close 시점에는 포커스가 아직 닫힌 대화상자 안(화면에 없는 조작)에 남아 있을 수 있다.
 * @param {Element | null} target
 */
const returnFocus = target => {
  const active = document.activeElement;
  const lost = !active || active === document.body || active === document.documentElement;
  if (lost || !active.getClientRects().length) {
    home.reveal(target);
    /** @type {HTMLElement | null} */ (target)?.focus();
  }
};

/** 일시정지 카드에서 도움말·설정을 연 버튼의 id */
let toolOpener = "";
/**
 * 일시정지 중에 연 도움말·설정을 닫았다: 카드를 다시 보이고, 카드에서 열었으면 연 버튼으로 돌려준다.
 * 그 사이 조작 방식이 바뀌어 버튼이 사라졌거나 머리글에서 열었으면 카드의 첫 버튼에 둔다.
 */
const showPauseAgain = () => {
  showPanel("pause");
  // 도움말에서 설정으로 넘어간 사이의 close: 마지막 대화상자를 닫을 때 돌려준다
  if (!toolOpener || anyDialogOpen()) return;
  if ($(toolOpener).getClientRects().length) $(toolOpener).focus();
  toolOpener = "";
};

$("daily").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus(home.row("daily"));
});
const puzzleReview = createPuzzleReview();
// ---- 정보 칸(js/ui/hud.js) ----

const hudView = createHud({
  read: () => ({
    game: session.game,
    mode: session.mode,
    screen: session.screen,
    versus: session.versus,
    race: session.race,
    splits: session.splits,
    pbSplits: session.pbSplits,
    effects: settings.visual.effects === "full",
    sceneSplit: Boolean(sceneView.current?.split),
  }),
  onSceneProgress: state => sceneView.updateSplitProgress(state),
  shouldMeasure: () => session.screen === "play" && Boolean(hasHintControls(session.mode) || session.mode.timeShift),
});

// ---- 화면 흐름 ----

const setScreen = next => {
  session.screen = next;
  document.body.dataset.screen = next;
  keyboard.setEnabled(next === "play" || next === "countdown");
  touch.setEnabled(next === "play" || next === "countdown");
  applyTouch();
  document.body.classList.toggle(
    "is-practice",
    Boolean(session.mode.practice && !isGuidedPractice()) && next !== "menu"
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
  document.body.classList.toggle("has-lesson-hints", hasHintControls(session.mode) && next !== "menu");
  document.body.classList.toggle("is-finesse-lesson", Boolean(session.mode.lesson) && next !== "menu");
  // 기록이 남는 판(기본 모드·오늘의 도전·CPU 대전): 일시정지 중에는 보드와 다음 피스를 가린다(css/stage.css, 5차 검수 G4)
  document.body.classList.toggle("is-ranked", next !== "menu" && playCounts());
  const title = session.mode.versus ? versusTitle(session.mode.versus) : session.mode.name;
  const modeTitle = session.reviewPractice ? t("마지막 수 연습 · {name}", { name: title }) : title;
  $("session-title").textContent = next === "menu" ? "" : sceneView.current ? sceneView.title() : modeTitle;
  $("session-title").classList.remove("is-secret");
  $("mode-objective-text").textContent = next === "menu" || next === "replay" ? "" : modeObjective(session.mode);
  $("time-shift-preview-status").textContent = "";
  if (session.mode.timeShift && next !== "menu") hudView.measureSideHud();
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
  } else if (m !== rulesTrial && !confirmed && runs.replacesSaved()) {
    runs.confirmReplace(() => start(m, selectedRules, target, retrySeed, restored, true));
    return;
  }
  session.confirming = null;
  if (session.screen === "replay") replayView.stop();
  session.mode = m;
  session.firstSprint =
    m.id === "sprint40" &&
    !target &&
    !session.finishedSprintHere &&
    !sprintHistory.rulesIds().length &&
    !records.rulesIdsFor(m).length;
  sprintGuide.reset();
  puzzleReview.reset();
  session.failedPuzzleMove = null;
  session.reviewPractice = false;
  if (!runs.restoring && !m.practice && !m.timeShift && m.expedition == null && m.id !== "custom-puzzle")
    store.set("lastMode", m.id);
  session.rules = selectedRules;
  // 결과·메뉴에서 이 판을 연 패드 버튼(A 등)이 아직 눌려 있으면 새 판의 조작으로 새지 않게 뗄 때까지 무시한다
  session.padIgnored = padRef?.held ?? 0;
  session.recordCheckJob?.cancel();
  session.recordCheckJob = null;
  session.runPlayerName = restored?.name ?? records.playerName;
  const seed = target?.replay.seed ?? retrySeed ?? m.fixedSeed ?? (Math.random() * 2 ** 32) >>> 0;
  $("race-label").textContent = target?.friend ? t("{name}의 기록", { name: target.friend }) : t("내 최고 기록");
  session.race = target ? { target, player: createPlayer(target.replay, findMode) } : null;
  racePanel.hidden = !session.race;
  const legacyArsSpin = Boolean(restored && restored.arsSpinFacing !== true);
  session.game = createGame({
    rules: session.rules,
    handling: toEngineHandling(restored?.handling ?? settings.handling),
    seed,
    mode: m,
    legacyArsSpin,
  });
  hudView.updateRaceProgress();
  // 대전: CPU도 같은 시드(같은 블록 순서)로 시작한다. 상대와 함께라야 재현되므로 리플레이는 남기지 않는다.
  if (m.versus) {
    const cpu = createGame({ rules: session.rules, seed, mode: m, legacyArsSpin });
    session.versus = {
      cpu,
      bot: createBot({ game: cpu, rotation: ROTATIONS[session.rules.rotation], level: m.versus, seed }),
      recorder: createRecorder({ seed, mode: m, rules: session.rules, handling: cpu.handling, legacyArsSpin }),
    };
    $("versus-name").textContent = versusTitle(m.versus);
  } else session.versus = null;
  versusPanel.hidden = !session.versus;
  document.body.classList.toggle("is-versus", Boolean(session.versus));
  session.recorder = m.noReplay
    ? null
    : createRecorder({ seed, mode: m, rules: session.rules, handling: session.game.handling, legacyArsSpin });
  session.finesse = createFinesseTracker(session.game, ROTATIONS[session.rules.rotation]);
  session.splits = [];
  showModeHud(m);
  session.resultPbSplits = m.splits ? records.best(m, session.rules)?.splits : undefined;
  if (m.splits && !session.resultPbSplits) {
    const best = raceTargetFor(m, session.rules);
    if (best) {
      let restored = [];
      const check = verifyReplay(best.replay, findMode, state => {
        restored = advanceSplits(m.splits, restored, state.stats.lines, state.frame);
      });
      if (check.ok) session.resultPbSplits = restored;
    }
  }
  session.pbSplits = target?.splits ?? session.resultPbSplits;
  if (restored) {
    session.resultPbSplits = restored.resultPbSplits;
    session.pbSplits = restored.pbSplits;
  }
  session.acc = 0;
  session.countdown =
    hasLessonHints(m) || m.battleLesson || m.timeShift
      ? 0
      : (COUNTDOWN_FRAMES[settings.access.countdown] ?? READY_FRAMES);
  if (hasHintControls(m)) resetLessonHint();
  updateBackLabels();
  session.goTimer = 0;
  undo.reset();
  showPanel(null);
  fb.clearAction();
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
  say(t("{mode} 시작", { mode: session.mode.name }));
};

/** @param {Parameters<typeof timeShiftMode>[2]} source */
const startTimeShift = (stage = TIME_SHIFT_STAGES[0], past = null, source = "official") => {
  const m = timeShiftMode(past, stage, source);
  start(m, m.rules);
};

/**
 * 시간차 되감기 전: 기록한 수로 두 번째 플레이를 풀 수 있는지 풀이 Worker에서 찾아 알린다(화면은 멈추지 않는다).
 * 풀 수 없으면 다시 기록이 주 버튼이 된다. 6수 단계는 짧게만 찾고, 찾았을 때만 알린다(모르면 말하지 않는다).
 * @param {ReturnType<typeof createGame>} checked
 */
const checkTimeShiftRecord = checked => {
  const stage = session.mode.timeShift;
  const job = solver.timeShiftSolvable(
    stage,
    checked.state.timeShift.moves,
    timeShiftTurns(stage) > 3 ? 300000 : 1000000
  );
  session.recordCheckJob = job;
  job.promise.then(result => {
    if (session.recordCheckJob !== job) return;
    session.recordCheckJob = null;
    if (session.game !== checked || session.screen !== "results" || checked.state.over !== "rewind") return;
    $("race-result").textContent =
      result === true
        ? t("이 기록으로 목표를 이룰 수 있어요.")
        : result === false
          ? t("이 기록으로는 목표를 이룰 수 없어요. 다시 기록해 보세요.")
          : "";
    panels.results.querySelector('[data-action="retry"]').classList.toggle("btn-primary", result === false);
    panels.results.querySelector('[data-action="next-puzzle"]').classList.toggle("btn-primary", result !== false);
  });
};

const timeShiftChallengeMoves = () => {
  if (session.mode.timeShiftSource !== "official") return null;
  if (session.game?.state.over === "rewind") return session.game.state.timeShift.moves;
  return session.game?.state.over === "clear" ? session.mode.past : null;
};

const shareTimeShift = () => {
  const code = encodeTimeShiftChallenge(session.mode.timeShift, timeShiftChallengeMoves());
  if (!code) return;
  const link = location.protocol.startsWith("http") ? new URL(location.href) : null;
  if (link) link.hash = `time-shift=${code}`;
  timeShiftUI.share(code, link?.href);
};

const rewindTimeShift = () => {
  const recording = session.game;
  startTimeShift(session.mode.timeShift, recording.state.timeShift.moves);
  if (
    session.game === recording ||
    settings.visual.effects !== "full" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  canvas.animate([{ opacity: 0.3 }, { opacity: 1 }], { id: "time-shift-rewind", duration: 260, easing: "ease-out" });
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
  if (session.screen !== "paused" || sceneView.current?.ended) return;
  session.confirming = null;
  showPanel(null);
  setScreen(session.pausedFrom);
};

// ---- 진행 중인 판을 버리기 전에 묻기(R 다시 시작 · 로고로 첫 화면) ----

/** 게임이 진행 중(끝나지 않음)이라 버리면 잃는 게 있는가 */
const inProgress = () => session.screen === "play" || session.screen === "countdown" || session.screen === "paused";

/**
 * 판을 마치거나 그만둘 때 돌아갈 목록: 퍼즐·연습이면 그 목록(방금 한 단계에 포커스), 아니면 null(첫 화면).
 * 목록은 첫 화면 위에 열리므로, 목록을 닫으면 그대로 첫 화면이다.
 */
const backList = () => {
  if (session.mode.timeShift) {
    const id = session.mode.id;
    return { label: t("시간차 단계 목록"), open: () => timeShiftUI.open(id) };
  }
  if (session.mode.expedition != null) {
    const id = session.mode.id;
    return { label: t("규칙 원정 목록"), open: () => expeditionUI.open(id) };
  }
  if (sceneView.current) return null;
  if (session.mode === rulesTrial) return { label: t("규칙 편집"), open: rulesUI.returnFromTrial };
  if (session.mode.dailyPuzzle) {
    const { key } = session.mode.dailyPuzzle;
    return { label: t("오늘의 퍼즐"), open: () => dailyPuzzleUI.open(key) };
  }
  if (session.mode.packStage) {
    const { code, index } = session.mode.packStage;
    return { label: t("퍼즐 팩"), open: () => puzzlePacksUI.details(code, index) };
  }
  const number = session.mode.puzzle?.number;
  if (number) return { label: t("퍼즐 목록"), open: () => puzzleUI.open(number) };
  // 만든 퍼즐: 시험 플레이·내 퍼즐이면 내 퍼즐 목록, 받은 퍼즐이면 받은 퍼즐 목록
  if (session.mode.puzzle?.custom)
    return {
      label: t("퍼즐 목록"),
      open: () =>
        puzzleUI.open(
          undefined,
          session.mode.trialCode || customs.findByCode(session.mode.puzzleCode) ? "mine" : "received"
        ),
    };
  const group = session.mode.gestureLesson
    ? "gesture-training"
    : session.mode.intro
      ? "intro"
      : session.mode.lesson
        ? "finesse-lesson"
        : session.mode.downstack
          ? "downstack"
          : session.mode.buildLesson
            ? "build-training"
            : session.mode.battleLesson
              ? "battle-training"
              : null;
  const stageId = session.mode.id;
  if (group) return { label: t("연습 목록"), open: () => practiceUI.open(group, stageId) };
  if (session.mode.practice)
    return { label: t("연습 목록"), open: () => practiceUI.open(stageId.replace(/^practice-/, "")) };
  return null;
};

/** 결과·일시정지의 "첫 화면" 단추: 퍼즐·연습이면 "퍼즐 목록"·"연습 목록" */
const updateBackLabels = () => {
  const back = backList();
  const listLabel = back && (session.mode === rulesTrial ? back.label : t("목록으로"));
  /** @type {HTMLElement} */ (panels.results.querySelector('[data-action="menu"] .btn-label')).textContent =
    listLabel || t("첫 화면");
  if (!sceneView.current)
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
  if (sceneView.current) return;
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
    : restart
      ? session.mode.timeShift && session.mode.past
        ? t("두 번째 플레이를 다시 할까요?")
        : t("다시 시작할까요?")
      : back
        ? t("{list}으로 갈까요?", { list: back.label })
        : t("첫 화면으로 갈까요?");
  const ok = /** @type {HTMLElement} */ (panels.confirm.querySelector('[data-confirm="ok"]'));
  /** @type {HTMLElement} */ (ok.querySelector(".confirm-ok-icon")).replaceChildren(icon(restart ? "restart" : "menu"));
  /** @type {HTMLElement} */ (ok.querySelector(".confirm-ok-text")).textContent = record
    ? t("처음부터")
    : restart
      ? t("다시 시작")
      : back
        ? t("{list}으로", { list: back.label })
        : t("첫 화면으로");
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

/** 업적을 셀 수 있는 판: 메뉴의 실제 모드·오늘의 도전·CPU 대전(연습·퍼즐·장면 연습 제외) */
const playCounts = () =>
  !sceneView.current && (MODES.includes(session.mode) || Boolean(session.mode.daily) || Boolean(session.mode.versus));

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
  puzzlesCleared: puzzleProgress.cleared(),
  puzzles: PUZZLES,
});

/**
 * 판을 중간에 그만둘 때(첫 화면으로·다시 하기): 그때까지 이룬 플레이 업적(첫 줄·4줄 등)은 남긴다.
 * 예전에는 끝까지 가야만 판정해서, 줄을 지우고 나가면 업적이 안 쌓였다. 누적 합계에는 더하지 않는다.
 */
const keepAbandonedAchievements = () => {
  if (!session.game || session.game.state.over || !playCounts()) return [];
  return achievements.evaluate(achievementContext(session.game.state, true));
};

const acceptConfirm = () => {
  const kind = session.confirming;
  if (!kind) return;
  session.confirming = null;
  const kept = keepAbandonedAchievements();
  if (kind === "restart") start(session.mode, session.rules, session.race?.target);
  else if (kind === "record") startTimeShift(session.mode.timeShift);
  else {
    runs.clear();
    if (sceneView.current) {
      sceneView.exit();
      replayView.stop();
    }
    leaveToMenu();
    if (kept.length) showMenuNotice(t("업적 달성 · {names}", { names: kept.map(a => a.name).join(", ") }));
  }
};

for (const btn of panels.confirm.querySelectorAll("[data-confirm]")) {
  btn.addEventListener("click", () => (btn.getAttribute("data-confirm") === "ok" ? acceptConfirm() : cancelConfirm()));
}

/**
 * 첫 화면에서 로고를 3초 안에 일곱 번(피스 일곱 종류) 누르면 숨은 테마가 열리고 그 테마로 바뀐다.
 * 이미 열렸으면 테마만 다시 바꿔 준다. 여섯 번까지는 아무 반응이 없다.
 */
let logoTapTimes = /** @type {number[]} */ ([]);
let secretTimer = 0;
const logoTaps = () => {
  const now = performance.now();
  logoTapTimes = [...logoTapTimes.filter(time => now - time < 3000), now];
  if (logoTapTimes.length < 7) return;
  logoTapTimes = [];
  const fresh = achievements.unlock("secret-sharp");
  settings = sanitizeSettings({ ...settings, visual: { ...settings.visual, theme: "sharp" } });
  saveSettings(store, settings);
  home.renderAchievementProgress();
  const message = fresh ? t("무언가 열렸어요") : t("샤프");
  // 화면 읽기용 알림 줄(첫 화면 아래)과 함께, 휴대폰에서도 바로 보이게 머리글에서 반응한다:
  // 로고 T가 한 바퀴 돌고 '#'이 강조색으로, 머리글 가운데에 한 줄, 진동(켜 둔 경우)
  showMenuNotice(message);
  const logo = $("go-home");
  const title = $("session-title");
  logo.classList.remove("is-found");
  void logo.offsetWidth; // 다시 찾았을 때도 애니메이션이 처음부터
  logo.classList.add("is-found");
  title.textContent = message;
  title.classList.add("is-secret");
  clearTimeout(secretTimer);
  secretTimer = setTimeout(() => {
    logo.classList.remove("is-found");
    title.classList.remove("is-secret");
    if (session.screen === "menu") title.textContent = "";
  }, 3000);
  if (settings.access.vibrate === "on") navigator.vibrate?.([20, 40, 20, 40, 60]);
  sfx.play("clear2");
};

/** 대화상자가 하나라도 열려 있으면 게임·메뉴 단축키는 그 대화상자에 맡긴다 */
const anyDialogOpen = () =>
  [
    settingsUI,
    rulesUI,
    recordsUI,
    statsUI,
    practiceUI,
    versusUI,
    dailyUI,
    dailyPuzzleUI,
    achievementsUI,
    helpUI,
    puzzleUI,
    shareUI,
    timeShiftUI,
  ].some(ui => ui.isOpen) ||
  puzzleReviewDialog.open ||
  askDialog.open;

/** 로고: 첫 화면으로. 게임 중이면 먼저 묻는다 */
$("go-home").addEventListener("click", () => {
  if (anyDialogOpen()) return;
  if (session.screen === "menu") {
    logoTaps();
    return window.scrollTo(0, 0);
  }
  if (sceneView.current) sceneView.exit();
  if (session.mode === rulesTrial) return leaveToMenu();
  if (inProgress()) return askConfirm("menu");
  if (session.screen === "replay") replayView.stop();
  toMenu();
});

/** 결과 화면의 구간 이름: 그 구간 처음부터 다시 보기 */
const watchResultSegment = (replay, startFrame) => {
  replayView.start(replay, "results", "", true);
  replayView.seek(startFrame, true);
};

/** 결과 화면의 추천 연습: 밀린 구간, 비교할 구간이 없으면 피네스 장면 */
const practiceFromResult = (replay, { slowest, target }) => {
  replayView.start(replay, "results", "", true);
  if (target) {
    replayView.seek(target.spawnFrame, true);
    sceneView.enter(null, target);
    return;
  }
  const index = session.mode.splits.indexOf(slowest.to);
  const endFrame = session.splits[index];
  replayView.seek(session.splits[index - 1] ?? 0, true);
  // 구간 경계에 등장 대기가 있으면 다음 피스를 먼저 보여 준다.
  if (replayView.player && !replayView.player.game.state.active) {
    while (!replayView.player.done && !replayView.player.game.state.active) replayView.player.step();
    replayView.updateBar();
  }
  sceneView.enter({ from: slowest.from, to: slowest.to, endFrame });
};

/** 끝난 판: 저장 효과(app/finish.js) → 결과 모델(app/result-model.js) → 그리기(ui/results.js) */
const finish = () => {
  if (!session.game) return;
  if (session.mode === rulesTrial) return leaveToMenu();
  const state = session.game.state;
  session.failedPuzzleMove = closeRun({ mode: session.mode, state, runs, puzzleReview });
  setScreen("results");
  countdownEl.hidden = true;
  const saved = saveResult(
    {
      mode: session.mode,
      rules: session.rules,
      state,
      splits: session.splits,
      playerName: session.runPlayerName,
      reviewPractice: session.reviewPractice,
      versus: session.versus,
      recorder: session.recorder,
      guided: Boolean(isGuidedPractice()),
      usedHint: lessonHintState(state)?.usedHint,
    },
    {
      sprintHistory,
      practiceProgress,
      timeShiftProgress,
      expeditionProgress,
      records,
      addVersusResult,
      puzzleProgress,
      dailyPuzzleProgress,
      puzzlePacks,
      puzzleEditor,
      customs,
      achievements,
      achievementContext,
      replays,
    }
  );
  session.finishedSprintHere ||= saved.sprintPlayed;
  session.lastReplay = saved.lastReplay;
  session.recorder = null;
  const model = resultModel({
    ...saved,
    mode: session.mode,
    rules: session.rules,
    state,
    splits: session.splits,
    resultPbSplits: session.resultPbSplits,
    race: session.race?.target,
    versus: session.versus,
    versusRecord: session.mode.versus
      ? versusStats()[versusStatKey(session.mode.versus.id, session.mode.versus.style)]
      : undefined,
    reviewPractice: session.reviewPractice,
    failedPuzzleMove: session.failedPuzzleMove,
    firstSprint: session.firstSprint,
    countsAchievements: playCounts(),
    hasNextStage: Boolean(nextStage()),
    shareChallenge: Boolean(timeShiftChallengeMoves()),
    pack: session.mode.packStage && puzzlePacks.find(session.mode.packStage.code),
    timeShiftCleared: session.mode.timeShift ? timeShiftProgress.read() : [],
    puzzlesCleared: session.mode.puzzle ? puzzleProgress.cleared().size : 0,
    finesseInputs: session.finesse?.lastInputs,
    keymap: settings.keymap,
    canRaceBest: Boolean(session.mode.splits && raceTargetFor(session.mode, session.rules)),
    finesseScene: () => replayView.analyze(saved.lastReplay).finesseScene,
  });
  fb.clearAction();
  countdownEl.hidden = true;
  const replay = saved.lastReplay;
  drawResults(model, {
    onSegment: replay ? startFrame => watchResultSegment(replay, startFrame) : null,
    onPractice: practice => practiceFromResult(replay, practice),
    onTimeShiftReset: stage => startTimeShift(stage),
    onFreePractice: () => start(findMode("practice-free"), session.rules),
  });
  if (model.rewind) checkTimeShiftRecord(session.game);
  say(model.announce);
  showPanel("results");
};

// ---- 반응: 액션 표시(보드 위 큰 글씨) · 진동 · 화면 읽기 알림 ----
const fb = createFeedback({
  actionEl: $("action"),
  versusEl: $("versus-feedback"),
  srStatus: $("sr-status"),
  getSettings: () => settings,
  describeLeft: () => (session.game ? session.mode.hudLines(session.game.state) : null),
});
const { announce, announceText, say } = fb;
const feedback = fb.react;

// ---- 입력 ----

const settingsUI = createSettingsUI({
  dialog: /** @type {HTMLDialogElement} */ ($("settings")),
  getSettings: () => settings,
  onChange: next => {
    // 저장소가 막혀 있어도 이번 실행 동안은 반영되도록 메모리 값을 먼저 바꾼다.
    settings = sanitizeSettings(next);
    if (!accentEnabled(settings.visual, "record")) hudView.cancelSplitPulse();
    sfx.setVolume();
    saveSettings(store, settings);
    bindings = compileKeymap(settings.keymap);
    padBindings = compilePadmap(settings.padmap);
    applyTouch();
    applyScheme();
    if (session.game && session.screen !== "replay") {
      applyRunHandling(settings.handling);
      runs.journal?.action("handling", settings.handling);
      runs.save();
    }
    renderKeyHelp();
  },
  onPreviewSound: () => sfx.play("clear2"),
  onPreviewTheme: themeId => sfx.preview(soundSetFor(themeId)),
  openedThemes: () => (achievements.unlocked()["secret-sharp"] ? ["sharp"] : []),
  // 모드 이름처럼 시작할 때 만든 글자까지 바꾸려면 다시 불러오는 게 가장 확실하다.
  onLanguage: () => location.reload(),
  // 데이터 탭: 백업과 리플레이 파일(첫 화면에서 연 경우에만 불러오기). 버튼을 누를 때 부르므로 아래 정의를 쓴다.
  data: {
    canImport: () => session.screen === "menu",
    exportBackup: () => backupActions.exportBackup(),
    importBackup: () => backupActions.importBackup(),
    openReplay: () => /** @type {HTMLInputElement} */ ($("replay-file")).click(),
    // 기록 지우기(F25): 기록표·리플레이·Sprint 기록 흐름·CPU 전적. 설정·내 규칙·연습·퍼즐 진행도·업적은 남긴다
    clearRecords: () => {
      store.set("records", {});
      store.set("replay:best", {});
      store.set("replay:last", null);
      store.set(SPRINT_HISTORY_KEY, null);
      store.set("versus:stats", {});
      session.lastReplay = null;
    },
  },
  onClose: () => {
    // 첫 화면은 다시 그리되(언어·화면 색 등), 포커스는 연 버튼(머리글 설정)으로 돌려준다
    if (session.screen === "menu") {
      toMenu(false, true);
      returnFocus($("open-settings"));
    } else if (session.screen === "paused") showPauseAgain();
    else if (session.screen === "results") showPanel("results");
  },
});

/** 앱 안 확인 대화상자(브라우저 확인창 대신) */
const askDialog = /** @type {HTMLDialogElement} */ ($("ask"));
const ask = createAsk(askDialog);

const previewRuleImport = body => {
  const changes = ruleChanges(body);
  return ask({
    title: t("받은 규칙 미리보기"),
    message: changes.length ? t("모던 기본값과 다른 설정") : noRuleChanges(),
    details: changes,
    okLabel: t("내 규칙에 저장"),
    okIcon: "folder",
  });
};

const rulesUI = createRulesUI({
  dialog: /** @type {HTMLDialogElement} */ ($("rules-editor")),
  getRules: () => customBody,
  onChange: body => {
    ruleSlots.update(body);
    customBody = ruleSlots.active().body;
  },
  // 편집기의 내 규칙 줄(이름·새 규칙·지우기)과 받은 코드: 바꾼 뒤 지금 고른 규칙을 다시 읽는다
  slots: {
    ...ruleSlots,
    add: (name, body) => {
      const added = ruleSlots.add(name, body);
      customBody = ruleSlots.active().body;
      return added;
    },
    remove: () => {
      const removed = ruleSlots.remove();
      customBody = ruleSlots.active().body;
      return removed;
    },
  },
  onClose: () => {
    home.render();
    renderKeyHelp();
    home.reveal($("edit-rules"));
    /** @type {HTMLElement | null} */ ($("edit-rules"))?.focus();
  },
  onTrial: () => start(rulesTrial, makeCustomRules(customBody)),
  previewImport: previewRuleImport,
});

$("edit-rules").addEventListener("click", () => rulesUI.open());

const hasLessonHints = m => Boolean(m.downstack || m.buildLesson);
/** 힌트 단추를 보이는 판: 파내기·빌드 연습, 퍼즐(첫 수 보기) */
const hasHintControls = m => hasLessonHints(m) || Boolean(m.puzzle);
const lessonHintState = state => state.downstack ?? state.buildLesson;
const isGuidedPractice = (m = session.mode) =>
  m.lesson || hasLessonHints(m) || m.intro || m.battleLesson || m.gestureLesson;
const nextPracticeLesson = () =>
  session.mode.gestureLesson
    ? GESTURE_LESSONS[session.mode.gestureLesson]
    : session.mode.buildLesson
      ? BUILD_LESSONS[session.mode.buildLesson]
      : session.mode.battleLesson
        ? BATTLE_LESSONS[session.mode.battleLesson]
        : session.mode.intro
          ? INTRO_LESSONS[session.mode.intro]
          : session.mode.downstack
            ? DOWNSTACK_LESSONS[session.mode.downstack.index + 1]
            : session.mode.lesson
              ? FINESSE_LESSONS[session.mode.lesson.index + 1]
              : null;
const nextStage = () => {
  if (session.mode.packStage) return packStageMode(session.mode.packStage.code, session.mode.packStage.index + 1);
  if (session.mode.timeShift) {
    if (session.mode.timeShiftSource === "demo") return timeShiftMode();
    if (session.mode.timeShiftSource === "friend") return null;
    const index = TIME_SHIFT_STAGES.findIndex(stage => stage.id === session.mode.id);
    const stage = TIME_SHIFT_STAGES[index + 1];
    return stage ? timeShiftMode(null, stage) : null;
  }
  return session.mode.expedition != null ? EXPEDITION_STAGES[session.mode.expedition + 1] : nextPracticeLesson();
};
const downstackHint = $("downstack-hint");
// 이름만 바꾼다(단추 안의 단축키 표시는 그대로)
const hintLabel = /** @type {HTMLElement} */ (downstackHint.querySelector(".btn-label"));
const resetLessonHint = () => {
  cancelPuzzleHint();
  // "규칙대로" 떨어지는 만든 퍼즐은 손 빠르기에 따라 달라 첫 수를 찾을 수 없다(자리는 남기고 끈다)
  /** @type {HTMLButtonElement} */ (downstackHint).disabled = session.mode.puzzle?.gravity === "rules";
  hintLabel.textContent = session.mode.puzzle ? t("첫 수 보기") : t("힌트");
  $("downstack-status").textContent = "";
  if (session.game?.state.puzzle) session.game.state.puzzle.hintCells = [];
};

/**
 * 퍼즐 첫 수 보기: 지금 피스를 놓을 자리(점선 칸)와 누를 순서. 한 번 더 누르면 숨긴다.
 * 지금 판에서 더 풀 수 없으면(이미 다른 자리에 놓았으면) 다시 하라고 알려 준다.
 */
/** 퍼즐 풀이 탐색(첫 수 보기·퍼즐 만들기의 자동 확인)을 화면 밖에서 */
const solver = createSolver();
/** 찾는 중인 첫 수 탐색(Worker). 판이 바뀌거나 다시 누르면 취소한다 */
let puzzleHintSearch = /** @type {null | { cancel: () => void }} */ (null);
const cancelPuzzleHint = () => {
  puzzleHintSearch?.cancel();
  puzzleHintSearch = null;
};
const togglePuzzleHint = () => {
  const p = session.game.state.puzzle;
  if (p.hintCells?.length || puzzleHintSearch) return resetLessonHint();
  const { active, hold, holdUsed } = session.game.state;
  // 아직 나오지 않은 목록 피스: 지금까지 목록에서 나온 피스 = 놓은 것 + 움직이는 것 + 홀드 칸 - 처음 홀드 피스
  const drawn = p.placed + 1 + (hold ? 1 : 0) - (session.mode.puzzle.holdStart ? 1 : 0);
  const rest = session.mode.puzzle.pieces.slice(drawn);
  const asked = { game: session.game, placed: p.placed, active: { ...active }, hold };
  const search = solver.run({
    type: "first",
    kind: session.mode.puzzle.kind,
    count: p.need,
    lines: session.mode.puzzle.lines ?? 0,
    rotation: session.rules.rotation,
    board: session.game.state.board.cells.slice(),
    active: asked.active,
    combo: p.combo,
    total: p.lines ?? 0,
    hold,
    holdUsed,
    rest,
    opts: {
      ...(session.mode.puzzle.custom ? searchOptions(session.mode.puzzle.custom) : {}),
      legacyArsSpin: session.game.legacyArsSpin,
    },
  });
  puzzleHintSearch = search;
  $("downstack-status").textContent = t("첫 수를 찾는 중…");
  hintLabel.textContent = t("찾기 멈추기");
  search.promise.then(move => {
    if (puzzleHintSearch !== search) return;
    puzzleHintSearch = null;
    const now = session.game?.state.active;
    // 찾는 사이에 피스를 움직였거나 놓았으면 그 판의 답이 아니다
    const same =
      session.game === asked.game &&
      session.game.state.puzzle?.placed === asked.placed &&
      now?.x === asked.active.x &&
      now?.y === asked.active.y &&
      now?.rot === asked.active.rot &&
      now?.type === asked.active.type &&
      now?.lastAction === asked.active.lastAction &&
      now?.kick === asked.active.kick &&
      now?.spinMoved === asked.active.spinMoved &&
      session.game.state.hold === asked.hold;
    if (move === undefined || !same) return resetLessonHint();
    hintLabel.textContent = t("첫 수 보기");
    if (move === SOLVER_UNAVAILABLE) {
      $("downstack-status").textContent = t("백그라운드 풀이기를 열 수 없어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (!move) {
      $("downstack-status").textContent = t("이 판에서는 더 풀 수 없어요. 다시 시작해 보세요");
      return;
    }
    if ("exhausted" in move) {
      $("downstack-status").textContent = t("피스가 많아 첫 수를 다 찾아보지 못했어요");
      return;
    }
    if (!("cells" in move)) return;
    session.game.state.puzzle.hintCells = move.cells;
    session.game.state.puzzle.hinted = true;
    const spinLast = ["mini", "tsd", "tst"].includes(session.mode.puzzle.kind);
    const steps = describeSteps(move.steps, spinLast);
    $("downstack-status").textContent = move.hold
      ? t("첫 수 · 홀드한 뒤 {steps}", { steps })
      : t("첫 수 · {steps}", { steps });
    hintLabel.textContent = t("힌트 숨기기");
  });
};
const downstackRetry = $("downstack-retry");
for (const control of [downstackHint, downstackRetry]) {
  // 버튼에 키보드 포커스가 있으면 Space는 버튼을 실행한다.
  control.addEventListener("keydown", event => {
    if (event.code === "Space") event.stopPropagation();
  });
}
const applyLessonHint = () => {
  $("downstack-status").textContent = session.mode.hint(session.game.state);
  hintLabel.textContent = t(["힌트", "자리 힌트", "힌트 숨기기"][lessonHintState(session.game.state).hintLevel]);
};
downstackHint.addEventListener("click", event => {
  if (!hasHintControls(session.mode) || session.screen !== "play" || !session.game?.state.active) return;
  if (session.mode.puzzle) togglePuzzleHint();
  else applyLessonHint();
  runs.journal?.action("hint");
  if (event.detail > 0) downstackHint.blur();
});
downstackRetry.addEventListener("click", () => {
  if (hasHintControls(session.mode) && session.screen === "play") start(session.mode, session.rules);
});

const practiceUI = createPracticeUI({
  dialog: /** @type {HTMLDialogElement} */ ($("practice")),
  onPick: drill => start(practiceMode(drill)),
  progress: practiceProgress,
  onStage: lesson => start(lesson, lesson.rules),
  isTouch: () => isTouchScreen(),
});
$("open-practice").addEventListener("click", () => practiceUI.open());

const expeditionUI = createExpeditionUI({
  dialog: /** @type {HTMLDialogElement} */ ($("expedition")),
  progress: expeditionProgress,
  onStage: stage => start(stage, stage.rules),
});
$("expedition").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus(home.row("expedition"));
});

const timeShiftDialog = /** @type {HTMLDialogElement} */ ($("time-shift-stages"));
const timeShiftUI = createTimeShiftUI({
  dialog: timeShiftDialog,
  progress: timeShiftProgress,
  onStage: stage => startTimeShift(stage),
  onDemo: () => {
    const demo = timeShiftDemo();
    start(demo, demo.rules);
  },
  onChallenge: ({ stage, moves }) => startTimeShift(stage, moves, "friend"),
});
$("open-time-shift").addEventListener("click", () => timeShiftUI.open());
timeShiftDialog.addEventListener("close", () => {
  if (session.screen === "menu") returnFocus(home.row(TIME_SHIFT_ID));
  if (session.screen === "results") returnFocus(panels.results.querySelector('[data-action="export"]:not(:disabled)'));
});

// ---- 퍼즐 ----
const puzzleProgress = createPuzzleProgress(store);
const dailyPuzzleProgress = createDailyPuzzleProgress(store);
const dailyPuzzleDialog = /** @type {HTMLDialogElement} */ ($("daily-puzzle"));
const dailyPuzzleUI = createDailyPuzzleUI({
  dialog: dailyPuzzleDialog,
  solver,
  progress: dailyPuzzleProgress,
  getVisual: () => settings.visual,
  onPlay: day => {
    const m = dailyPuzzleMode(day.code, day);
    if (m) start(m, m.rules);
  },
});
/** @param {HTMLDialogElement} dialog @param {string} id @param {() => void} open */
const bindPuzzleOpener = (dialog, id, open) => {
  const opener = $(id);
  opener.addEventListener("click", () => open());
  dialog.addEventListener("close", () => {
    if (!dialog.open && session.screen === "menu") returnFocus(opener);
  });
};
bindPuzzleOpener(dailyPuzzleDialog, "open-daily-puzzle", () => dailyPuzzleUI.open());

const puzzleDialog = /** @type {HTMLDialogElement} */ ($("puzzles"));
const playCustomPuzzle = (code, trial = false) => {
  const puzzle = decodePuzzle(code);
  if (!puzzle) {
    showLinkError(t("링크의 퍼즐을 읽을 수 없었어요."));
    return;
  }
  const custom = customPuzzleMode(puzzle);
  start({ ...custom, puzzleCode: code, trialCode: trial ? code : null }, custom.rules);
};
/** 내 퍼즐·받은 퍼즐(이 기기) */
const customs = createCustomPuzzles(store);
const puzzlePacks = createPuzzlePacks(store);
const puzzlePacksDialog = /** @type {HTMLDialogElement} */ ($("puzzle-packs"));
const puzzlePacksUI = createPuzzlePacksUI({
  dialog: puzzlePacksDialog,
  packs: puzzlePacks,
  customs,
  onPlay(code, index) {
    const stage = packStageMode(code, index);
    if (stage) start(stage, stage.rules);
  },
});
bindPuzzleOpener(puzzlePacksDialog, "open-puzzle-packs", puzzlePacksUI.open);
const puzzleEditor = createPuzzleEditor({
  dialog: puzzleDialog,
  comparisonDialog: /** @type {HTMLDialogElement} */ ($("puzzle-comparison")),
  getVisual: () => settings.visual,
  solver,
  customs,
  onTry: code => playCustomPuzzle(code, true),
});
const puzzleUI = createPuzzleUI({
  dialog: puzzleDialog,
  progress: puzzleProgress,
  customs,
  onPick: p => start(puzzleMode(p), MODERN),
  onCreate: () => puzzleEditor.openNew(),
  onEdit: id => puzzleEditor.openEntry(id),
  onPlayMade: id => puzzleEditor.playEntry(id),
  onDuplicate: id => puzzleEditor.openDuplicate(id),
  onPlayReceived: code => playCustomPuzzle(code),
  onCopyReceived: code => puzzleEditor.openCopy(code),
});
bindPuzzleOpener(puzzleDialog, "open-puzzles", () => puzzleUI.open());
puzzleDialog.addEventListener("close", () => {
  if (!puzzleDialog.open && session.screen === "results" && session.mode.trialCode)
    /** @type {HTMLElement | null} */ (panels.results.querySelector('[data-action="export"]'))?.focus();
});
$("practice").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus($("open-practice"));
});

const versusUI = createVersusUI({
  dialog: /** @type {HTMLDialogElement} */ ($("versus")),
  getStats: versusStats,
  onPick: (level, style) => start(versusMode(level, style)),
  getStyle: () => String(store.get("versus:style", "balanced")),
  setStyle: style => store.set("versus:style", style),
});
$("versus").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus(home.row("versus"));
});

const statsUI = createStatsUI({ dialog: /** @type {HTMLDialogElement} */ ($("stats")) });
$("stats").addEventListener("close", () => {
  if (session.screen !== "results") return;
  const stats = /** @type {HTMLDialogElement} */ ($("stats"));
  if (stats.returnValue === "splits") {
    const details = /** @type {HTMLDetailsElement} */ ($("results-more"));
    details.open = true;
    details.querySelector("summary")?.focus({ preventScroll: true });
    $("results-splits").scrollIntoView({ block: "nearest" });
  } else {
    /** @type {HTMLElement | null} */ (document.querySelector('[data-action="stats"]'))?.focus();
  }
});

const achievements = createAchievements(store);
const achievementsUI = createAchievementsUI({
  dialog: /** @type {HTMLDialogElement} */ ($("achievements")),
  achievements,
});
$("open-achievements").addEventListener("click", () => achievementsUI.open());
$("achievements").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus($("open-achievements"));
});

const recordsUI = createRecordsUI({
  dialog: /** @type {HTMLDialogElement} */ ($("records")),
  modes: RECORD_MODES,
  records,
  sprintHistory,
  replayFor: (key, entry) => replays.forEntry(key, entry),
  onWatch: replay => replayView.start(replay, "menu", "", true),
  // 내 기록과 달리기(첫 화면에서 옮겨 왔다): 프리셋 규칙이나 지금 쓰는 Custom 규칙일 때
  canRace: (modeId, rulesId) => {
    const ruleSet = rulesById(rulesId);
    return Boolean(ruleSet && raceTargetFor(findMode(modeId), ruleSet));
  },
  onRace: (modeId, rulesId) => {
    const ruleSet = rulesById(rulesId);
    if (ruleSet) startRace(findMode(modeId), ruleSet);
  },
});
$("open-records").addEventListener("click", () =>
  recordsUI.open({ modeId: session.mode.id, rulesId: currentRules().id })
);
$("records").addEventListener("close", () => {
  if (session.screen === "menu") returnFocus($("open-records"));
});

/** @param {string} action @param {string} [code] 누른 키 @param {"key" | "touch"} [source] */
const handleSystem = (action, code = "", source = "key") => {
  if (runs.restoring) return;
  if (anyDialogOpen()) return;
  if (sceneView.current) {
    if (action === "restart") sceneView.reset();
    else if (action === "pause" && code !== "Escape") {
      if (session.screen === "paused") resume();
      else pause();
    }
    return;
  }
  if (session.screen === "replay") {
    if (action === "restart") replayView.restart();
    else if (action === "pause" && code === "Escape") replayView.stop();
    else if (action === "pause" && replayView.player && !replayView.player.done) replayView.togglePause();
    return;
  }
  // 묻는 중: R은 한 번 더 누르면 다시 시작, Esc는 취소
  if (session.confirming) {
    if (action === "pause") cancelConfirm();
    else if (action === "restart" && session.confirming === "restart") acceptConfirm();
    return;
  }
  // 진행 중인 판은 묻고, 끝난 판(결과 화면)은 바로 다시 시작.
  // 설정 "다시 시작 키: 한 번에"면 키보드·게임패드의 R은 묻지 않는다(5차 검수 G1) — 터치 버튼은 잘못 누르기 쉬워 늘 묻는다
  if (action === "restart" && inProgress()) {
    if (settings.access.restart !== "instant" || source === "touch") return askConfirm("restart");
    keepAbandonedAchievements();
    return start(session.mode, session.rules, session.race?.target);
  }
  if (action === "restart" && session.screen === "results")
    return start(session.mode, session.rules, session.race?.target);
  if (action === "undo") return undoPiece();
  // 힌트(퍼즐 첫 수 보기·파내기·빌드 연습)와 결과 화면의 다음 단계
  if (action === "hint") {
    if (session.screen === "play" && hasHintControls(session.mode)) downstackHint.click();
    return;
  }
  if (action === "next") {
    const next = /** @type {HTMLButtonElement} */ (panels.results.querySelector('[data-action="next-puzzle"]'));
    if (session.screen === "results" && !next.hidden) next.click();
    return;
  }
  if (action !== "pause") return;
  if (session.screen === "play" || session.screen === "countdown") pause();
  else if (session.screen === "paused") resume();
  else if (session.screen === "results") leaveToMenu();
};

const keyboard = createKeyboard({ getBindings: () => bindings, onSystem: handleSystem });
const touch = createTouch({
  root: $("touchpad"),
  onSystem: action => handleSystem(action, "", "touch"),
  vibrate: () => settings.access.vibrate === "on",
});

// ---- 편의: 제스처 조작 · 되돌리기 · 진동 · 화면 읽기 알림 ----

/** 보드 한 칸의 화면 폭(px): 캔버스 폭 ÷ 칸 수(넓으면 20, 좁으면 16) */
const boardCellPx = () =>
  canvas.getBoundingClientRect().width /
  (window.matchMedia(
    "(max-width: 720px) and (not ((orientation: landscape) and (max-height: 520px) and (pointer: coarse)))"
  ).matches
    ? 16
    : 20);
const gestures = createGestures({
  root: /** @type {HTMLElement} */ (document.querySelector(".board-wrap")),
  cellSize: boardCellPx,
});
/** 제스처 방식을 쓰는가: 설정이 제스처이고 터치 조작이 보이는 기기 */
const gestureTrainingOn = () =>
  session.screen !== "menu" && session.screen !== "replay" && session.mode.gestureLesson && isTouchScreen();
const gesturesOn = () =>
  gestureTrainingOn() || (settings.touchMode === "gestures" && touchVisible(settings.touch, isTouchScreen()));

const undo = createUndo();
/**
 * 한 피스 되돌리기를 쓰는 판: 자유 연습, 그리고 내 퍼즐 시험 플레이(퍼즐 다시 보기 P10 — 만든 사람이 "이 수 대신 저 수"를 비교).
 * 받은 퍼즐·기본 퍼즐 풀이에는 쓰지 않는다. 만든 퍼즐은 리플레이를 남기지 않아(noReplay) 기록이 어긋날 일이 없다
 */
const canUndoPieces = () => Boolean((session.mode.practice && !isGuidedPractice()) || session.mode.trialCode);
/** 내 퍼즐 시험이 실패로 끝나 결과 화면에 있다(퍼즐은 틀린 수에서 바로 끝나므로, 되돌리기는 여기서 가장 쓸모 있다) */
const trialFailed = () =>
  session.screen === "results" &&
  Boolean(session.mode.trialCode) &&
  Boolean(session.game?.state.over) &&
  session.game?.state.over !== "clear";

// ---- 키 입력 표시 ----
const inputDisplay = createInputDisplay({ root: $("input-display"), isOn: () => settings.visual.inputs === "on" });

/** 바로 앞 피스로 되돌린다(연습·내 퍼즐 시험). 시험이 실패로 끝났으면 그 수를 되돌려 판으로 돌아간다 */
const undoPiece = () => {
  const fromFailure = trialFailed();
  if (!session.game || !canUndoPieces() || (session.screen !== "play" && session.screen !== "paused" && !fromFailure))
    return;
  if (!undo.undo(session.game.state)) {
    say(t("더 되돌릴 수 없어요"));
    return;
  }
  if (fromFailure) {
    showPanel(null);
    setScreen("play");
  }
  runs.journal?.action("undo");
  renderer.clearEffects();
  announceText([t("되돌리기")]);
  say(t("한 피스 되돌렸어요"));
};
$("undo-piece").addEventListener("click", undoPiece);

/** 터치 버튼 보이기: 설정 + 기기(굵은 포인터). 설정을 바꿀 때만 바뀐다(원칙 2). */
// 터치 화면 판정: 굵은 포인터이거나, 마우스 올리기가 없는 화면에서 터치를 지원할 때(iPhone 등)
const coarse = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : null;
const noHover = typeof matchMedia === "function" ? matchMedia("(hover: none)") : null;
const isTouchScreen = () =>
  Boolean(coarse?.matches) || (Boolean(noHover?.matches) && (navigator.maxTouchPoints ?? 0) > 0);
const renderSprintGuide = () => {
  const touch = touchVisible(settings.touch, isTouchScreen());
  const enabled =
    session.firstSprint &&
    !sceneView.current &&
    (session.screen === "play" || session.screen === "countdown" || session.screen === "paused");
  document.body.classList.toggle("has-sprint-guide", enabled);
  sprintGuide.render({
    enabled,
    active: session.screen === "play",
    touch,
    gestures: gesturesOn(),
    pad: Boolean(padRef?.connected),
    hardDrop: session.rules.hardDrop,
    settings,
  });
};
const applyTouch = () => {
  document.body.classList.toggle("touch-on", touchVisible(settings.touch, isTouchScreen()));
  // 제스처 방식: 보드 아래 버튼 대신 보드를 밀고 두드린다
  document.body.classList.toggle("gestures-mode", gesturesOn());
  gestures.setEnabled((session.screen === "play" || session.screen === "countdown") && gesturesOn());
  renderSprintGuide();
};
coarse?.addEventListener?.("change", applyTouch);
noHover?.addEventListener?.("change", applyTouch);

/** 메뉴·결과·일시정지 화면에서 게임패드로 버튼 사이를 옮겨 다니고 누른다. */
const handlePadMenu = action => {
  if (anyDialogOpen() && !timeShiftDialog.open) return;
  const panel = timeShiftDialog.open ? timeShiftDialog : Object.values(panels).find(p => !p.hidden);
  if (!panel || session.screen === "play" || session.screen === "countdown" || session.screen === "replay") return;
  // 결과의 "자세히"도 누를 수 있는 곳이다. 접힌 <details> 안은 상자가 있어도 보이지 않으니 뺀다
  const buttons = /** @type {HTMLElement[]} */ ([
    ...panel.querySelectorAll("button, #more-modes-toggle, #results-more > summary"),
  ]).filter(
    b =>
      !b.matches(":disabled") &&
      !b.closest("#more-modes:not([open]) #more-mode-list, details:not([open]) > :not(summary)") &&
      b.getClientRects().length > 0
  );
  if (!buttons.length) return;
  const at = buttons.indexOf(/** @type {any} */ (document.activeElement));
  // 아직 아무것도 고르지 않았으면 처음 것부터. 결과 화면은 "자세히"를 건너뛰고 주 버튼부터
  const first = Math.max(
    0,
    buttons.findIndex(b => b.closest("#results .actions"))
  );
  if (action === "select") {
    if (at >= 0) buttons[at].click();
    else buttons[first].focus();
  } else {
    const next = at < 0 ? first : (at + (action === "down" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  }
};

const pad = createGamepad({ onSystem: handleSystem, onMenu: handlePadMenu, getMap: () => padBindings });
padRef = pad;

// ---- 도움말 · 처음 오신 분 안내 ----
const helpUI = createHelpUI({
  dialog: /** @type {HTMLDialogElement} */ ($("help")),
  allows180: () => (session.game?.rules ?? currentRules()).allow180 !== false,
  getSettings: () => (gestureTrainingOn() ? { ...settings, touchMode: "gestures" } : settings),
  isTouch: () => Boolean(gestureTrainingOn()) || touchVisible(settings.touch, isTouchScreen()),
  canStart: () => session.screen === "menu",
  onStart: () => start(findMode("sprint40"), MODERN),
  onIntro: () => start(INTRO_LESSONS[0], MODERN),
  onOpenSettings: tab => {
    pause();
    settingsUI.open(tab);
  },
});
const welcome = $("welcome");
const dismissWelcome = () => {
  welcome.hidden = true;
  store.set("welcomeSeen", true);
};
welcome.hidden = Boolean(store.get("welcomeSeen", false));
$("welcome-open").addEventListener("click", () => {
  dismissWelcome();
  helpUI.open({ fromWelcome: true });
});
$("welcome-close").addEventListener("click", dismissWelcome);
// 처음 온 사람이 설정을 찾지 않아도 소리를 켤 수 있게(설정의 효과음 크기와 같은 값을 바꾼다)
const WELCOME_VOLUME = 60;
const welcomeSound = $("welcome-sound");
const renderWelcomeSound = () => {
  const on = settings.volume > 0;
  welcomeSound.setAttribute("aria-pressed", String(on));
  /** @type {HTMLElement} */ (welcomeSound.querySelector(".btn-label")).textContent = on
    ? t("소리 끄기")
    : t("소리 켜기");
};
welcomeSound.addEventListener("click", () => {
  settings = sanitizeSettings({ ...settings, volume: settings.volume > 0 ? 0 : WELCOME_VOLUME });
  saveSettings(store, settings);
  renderWelcomeSound();
  sfx.setVolume();
  if (settings.volume > 0) sfx.play("clear2");
});
renderWelcomeSound();
for (const id of ["open-help", "pause-help"])
  $(id).addEventListener("click", () => {
    pause();
    toolOpener = id.startsWith("pause-") ? id : "";
    helpUI.open();
  });
$("help").addEventListener("close", () => {
  if (session.screen === "paused") showPauseAgain();
});

for (const id of ["open-settings", "pause-settings"])
  $(id).addEventListener("click", () => {
    pause();
    toolOpener = id.startsWith("pause-") ? id : "";
    settingsUI.open();
  });

const puzzleReviewDialog = /** @type {HTMLDialogElement} */ ($("puzzle-review"));
const openPuzzleReview = () => {
  if (session.screen !== "results" || !session.mode.puzzle || !session.failedPuzzleMove) return;
  const review = session.failedPuzzleMove;
  const failedGame = session.game;
  showPuzzleReview({
    dialog: puzzleReviewDialog,
    review,
    reason: reviewReason(session.mode.puzzle, review),
    visual: settings.visual,
    onReplay: session.lastReplay
      ? () => {
          puzzleReviewDialog.close();
          replayView.start(session.lastReplay, "results", "", true);
        }
      : null,
    onPractice: async () => {
      const practice = await reconstructPuzzleReview(review, session.mode, session.rules);
      if (!puzzleReviewDialog.open || session.game !== failedGame) return;
      puzzleReviewDialog.close();
      session.game = practice.game;
      session.finesse = createFinesseTracker(session.game, ROTATIONS[session.rules.rotation]);
      session.reviewPractice = true;
      session.recorder = null;
      undo.reset();
      puzzleReview.reset();
      runs.beginPractice(practice.entry);
      applyRunHandling(settings.handling);
      runs.journal.action("handling", settings.handling);
      resetLessonHint();
      renderer.clearEffects();
      session.acc = 0;
      showPanel(null);
      setScreen("play");
      say(t("마지막 수 연습"));
    },
  });
};
puzzleReviewDialog.addEventListener("close", () => {
  if (session.screen === "results") $("results-watch").focus({ preventScroll: true });
});

for (const btn of document.querySelectorAll("[data-action]")) {
  btn.addEventListener("click", () => {
    const action = btn.getAttribute("data-action");
    if (action === "scene-retry" || (sceneView.current && action === "retry")) return sceneView.reset();
    if (action === "scene-exit" || (sceneView.current && action === "menu")) return sceneView.exit();
    if (action === "resume") resume();
    if (action === "retry") {
      if (inProgress()) askConfirm("restart");
      else start(session.mode, session.rules, session.race?.target);
    }
    if (
      session.lastReplay &&
      ((action === "retry-seed" && session.mode.splits) ||
        (action === "survival-retry-seed" && session.mode.id === "survival"))
    )
      start(session.mode, session.rules, null, session.lastReplay.seed);
    if (action === "race-best" && session.mode.splits) startRace(session.mode, session.rules);
    if (
      action === "next-puzzle" &&
      session.screen === "results" &&
      session.mode.timeShift &&
      session.game?.state.over === "rewind"
    )
      return rewindTimeShift();
    if (
      action === "next-puzzle" &&
      !session.reviewPractice &&
      session.screen === "results" &&
      session.game?.state.over === "clear"
    ) {
      const next = nextStage();
      if (next) return start(next, next.rules);
      if (session.mode.puzzle?.number && session.mode.puzzle.number < PUZZLES.length)
        return start(puzzleMode(PUZZLES[session.mode.puzzle.number]), MODERN);
    }
    if (action === "menu") {
      if (inProgress() && session.mode !== rulesTrial) askConfirm("menu");
      else leaveToMenu();
    }
    if (action === "watch") {
      if (session.failedPuzzleMove) openPuzzleReview();
      else if (session.lastReplay) replayView.start(session.lastReplay, "results", "", true);
    }
    if (action === "stats" && session.game)
      statsUI.open(
        session.game.state,
        `${session.mode.name} · ${ruleLabel(session.rules.name)}`,
        !!session.mode.splits && session.splits.length > 0
      );
    if (action === "export") {
      if (session.mode.trialCode) puzzleEditor.open();
      else if (timeShiftChallengeMoves()) shareTimeShift();
      else if (session.lastReplay && !session.lastReplay.cpu)
        shareUI.open(session.lastReplay, `${session.mode.name} · ${ruleLabel(session.rules.name)}`);
    }
  });
}

// 창이 포커스를 잃으면 keyup을 못 받는다 → 자동 일시정지.
window.addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  if (session.screen === "paused") runs.save();
  else pause();
});
window.addEventListener("pagehide", () => runs.save());
window.addEventListener("storage", () => {
  if (session.screen === "menu") runs.renderContinue();
});

// ---- 리플레이: 녹화와 재생 화면(재생 화면은 js/app/replay-player.js) ----

const replays = createReplayStore(store, findMode);

/** 리플레이 재생 화면(js/app/replay-player.js) */
const replayView = createReplayPlayer({
  session,
  findMode,
  panels,
  renderer,
  cpuRenderer: replayCpuRenderer,
  fb,
  sfx,
  inputDisplay,
  versusPanel,
  countdownEl,
  setText,
  setScreen,
  showPanel,
  showModeHud,
  toMenu,
  hooks: {
    canRace: replay => canRace(replay),
    onRace: replay => raceReplay(replay),
    onShare: (replay, title) => shareUI.open(replay, title),
    onPractice: () => sceneView.enter(),
    onMakePuzzle: state => puzzleEditor.openScene(sceneToPuzzle(state)),
  },
});

/** 장면 연습(js/app/scene-practice.js) */
const sceneView = createScenePractice({
  session,
  replayView,
  findMode,
  panels,
  countdownEl,
  renderer,
  fb,
  sfx,
  inputDisplay,
  input: { keyboard, touch, gestures },
  getSettings: () => settings,
  getLastReplay: () => session.lastReplay,
  journal: { begin: runs.begin, save: () => runs.save(), clear: runs.clear },
  replacesSavedRun: runs.replacesSaved,
  confirmReplaceRun: runs.confirmReplace,
  showPanel,
  setScreen,
  showModeHud,
  updateBackLabels,
  feedback,
  pause,
});

// ---- 리플레이 파일·단축키 ----
// 리플레이·장면 연습 중 단축키: 장면 연습은 Esc로 리플레이로 돌아가고, 리플레이는 재생기가 처리한다
// (R 처음부터·Esc 닫기는 시스템 키로도 처리한다)
window.addEventListener("keydown", e => {
  if ((session.screen !== "replay" && !sceneView.current) || anyDialogOpen()) return;
  if (sceneView.current) {
    if (!e.repeat && e.code === "Escape") sceneView.exit();
    return;
  }
  replayView.handleKey(e);
});

/** JSON 값을 파일로 내려받게 한다 */
const exportReplay = replay => {
  const stamp = (replay.date || "").replace(/[-:]/g, "").slice(0, 15);
  downloadJson(replay, `tetri-sharp-${replay.mode}-${stamp || "replay"}.json`);
};

/** 불러온 파일을 검사하고 재생한다. 결과가 기록과 다르면 알리고 그래도 재생한다. */
const openReplayText = text => {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const replay = sanitizeReplay(raw, findMode);
  if (!replay) {
    notifyData(t("읽을 수 없는 리플레이 파일이에요."));
    return false;
  }
  const check = verifyReplay(replay, findMode);
  showMenuNotice("");
  settingsUI.close();
  const note = check.ok ? "" : t("저장된 결과와 재생 결과가 달라요. 다른 버전의 파일일 수 있어요.");
  replayView.start(replay, "menu", note);
  return true;
};

$("watch-last").addEventListener("click", () => {
  const replay = replays.last();
  if (replay) replayView.start(replay, "menu", "", true);
});
const fileInput = /** @type {HTMLInputElement} */ ($("replay-file"));
let replayFileRequest = 0;
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (!file) return;

  const request = ++replayFileRequest;
  let text;
  try {
    text = await file.text();
  } catch {
    if (request === replayFileRequest && session.screen === "menu")
      notifyData(t("파일을 읽지 못했어요. 다시 선택해 주세요."));
    return;
  }
  if (request === replayFileRequest && session.screen === "menu") openReplayText(text);
});

// ---- 저장 데이터 백업 ----

/** 백업을 들인 뒤 메모리에 들고 있던 값들을 저장소에서 다시 읽는다. */
const reloadFromStore = () => {
  settings = loadSettings(store);
  bindings = compileKeymap(settings.keymap);
  padBindings = compilePadmap(settings.padmap);
  records.reload();
  applyScheme();
  // 내 규칙이 없는 이전 백업이면 백업의 Custom 규칙을 지금 고른 칸에 넣는다
  const restoredCustom = sanitizeRuleBody(store.get("customRules", MODERN) ?? MODERN);
  if (JSON.stringify(restoredCustom) !== JSON.stringify(ruleSlots.active().body)) ruleSlots.update(restoredCustom);
  customBody = ruleSlots.active().body;
  const last = store.get("lastRules", null);
  ruleChoice = RULE_CHOICES.includes(last) ? last : "modern";
  session.mode = findMode(store.get("lastMode", null));
  session.lastReplay = null;
  applyTouch();
  renderKeyHelp();
  toMenu();
};

const backupActions = setupBackup({
  store,
  findMode,
  fileInput: /** @type {HTMLInputElement} */ ($("backup-file")),
  canImport: () => session.screen === "menu",
  confirmImport: message =>
    ask({ title: t("백업을 불러올까요?"), message: message.split("\n"), okLabel: t("불러오기"), okIcon: "folder" }),
  notify: notifyData,
  onRestored: reloadFromStore,
});

// ---- 루프 ----

const applyRunHandling = handling => {
  session.game.setHandling(toEngineHandling(handling));
  if (!sceneView.current) session.recorder?.handlingChanged(session.game.handling);
};

const advanceRun = (held, pressed, restoredStep = null) => {
  const reconstructing = restoredStep !== null;
  if (sceneView.current) return sceneView.step(held, pressed, reconstructing);
  if (canUndoPieces()) undo.track(session.game.state);
  const puzzleStep = restoredStep ?? (runs.journal ? runs.journal.entry.steps - 1 : null);
  const trackPuzzle = session.mode.puzzle && puzzleStep !== null;
  if (trackPuzzle) puzzleReview.track(session.game.state, puzzleStep);
  session.recorder?.input(held, pressed);
  const hadActive = Boolean(session.game.state.active);
  const events = session.game.step({ held, pressed });
  if (session.firstSprint) sprintGuide.observe(events, reconstructing);
  if (session.versus) {
    const cpuInput = session.versus.bot.input();
    session.versus.recorder.input(cpuInput.held, cpuInput.pressed);
    session.versus.cpu.step(cpuInput);
    settleBattleFrame(session.game, session.versus.cpu, events);
  }
  if (trackPuzzle) puzzleReview.finish(session.game.state, events);
  if (hasHintControls(session.mode) && events.some(event => event.type === "lock")) resetLessonHint();
  const extra = session.finesse?.frame(held, pressed, hadActive, events) ?? 0;
  if (!reconstructing && extra > 0 && session.mode.finesse) announceText([t("피네스 +{n}", { n: extra })]);
  if (session.mode.splits) {
    const previous = session.splits;
    session.splits = advanceSplits(
      session.mode.splits,
      session.splits,
      session.game.state.stats.lines,
      session.game.state.frame
    );
    if (
      !reconstructing &&
      accentEnabled(settings.visual, "record") &&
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
  renderer.addEvents(events);
  sfx.events(events);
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
  const allowed = session.rules.allow180 === false ? modeMask & ~BTN.R180 : modeMask;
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
const loop = now => {
  if (runs.restoring) {
    session.last = now;
    requestAnimationFrame(loop);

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
  renderer.draw(session.game);
  if (session.screen === "replay" && replayView.player?.cpu) replayCpuRenderer.draw(replayView.player.cpu);
  if (session.race && !sceneView.current && session.screen !== "replay" && raceBoardVisible.matches)
    raceRenderer.draw(session.race.player.game);
  if (session.versus && session.screen !== "replay" && raceBoardVisible.matches) cpuRenderer.draw(session.versus.cpu);
  hudView.update();
  inputDisplay.paint();
  requestAnimationFrame(loop);
};

// ---- 리플레이 공유 · 그 기록과 달리기 ----
const shareUI = createShareUI({
  dialog: /** @type {HTMLDialogElement} */ ($("share")),
  makeCode: replay => encodeReplayCode(replay, replay.name || records.playerName),
  makeLink: code => replayLink(code, location.href, "replay"),
  onSaveFile: exportReplay,
});

/** 지금 보는 리플레이와 같은 블록 순서로 달린다(달리기가 되는 모드, 끝까지 간 판만) */
const canRace = replay => {
  const m = findMode(replay.mode);
  return Boolean(m.race) && replay.result.over === m.race.finish;
};
const raceReplay = replay => {
  if (!canRace(replay)) return;
  const m = findMode(replay.mode);
  let targetSplits = [];
  verifyReplay(replay, findMode, state => {
    if (m.splits) targetSplits = advanceSplits(m.splits, targetSplits, state.stats.lines, state.frame);
  });
  const r = replay.result;
  const best = { frames: r.frames, lines: r.lines, pieces: r.pieces, score: r.score };
  start(m, replay.rules, { replay, best, splits: targetSplits, friend: replay.name || t("이 리플레이") });
};

document.documentElement.lang = lang;
translateDom(document.documentElement);
hydrateIcons();
applyTouch();
renderKeyHelp();
toMenu(true);
importStartupLink({
  findMode,
  showLinkError,
  previewRuleImport,
  ruleSlots,
  onRulesAdded: () => {
    customBody = ruleSlots.active().body;
    ruleChoice = "custom";
    store.set("lastRules", "custom");
    showMenuNotice(t("링크로 받은 규칙을 내 규칙에 새로 넣었어요"));
    home.render();
    renderKeyHelp();
    home.reveal($("rule-slot"));
    $("rule-slot").focus();
  },
  replayView,
  dailyUI,
  timeShiftUI,
  puzzlePacks,
  puzzlePacksUI,
  customs,
  playCustomPuzzle,
});
requestAnimationFrame(loop);

// 설치형 앱(GitHub Pages 배포본): 매니페스트가 걸려 있을 때만 서비스 워커를 등록한다.
// 한 파일 배포본(파일로 열기)에는 매니페스트가 없어서 등록하지 않는다.
if (
  "serviceWorker" in navigator &&
  document.querySelector('link[rel="manifest"]') &&
  location.protocol.startsWith("http")
) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    /* 등록이 안 돼도 게임은 그대로 된다 */
  });
}

reloadOnLinkHash();

// ---- 브라우저·휴대폰 뒤로가기 ----
setupBackGuard({
  screen: () => session.screen,
  isRestoring: () => runs.restoring,
  isConfirming: () => Boolean(session.confirming),
  sceneView,
  replayView,
  cancelConfirm,
  pause,
  askLeave: () => askConfirm("menu"),
  leaveToMenu,
});

// 브라우저 테스트가 "앱이 끝까지 떴는지" 확인하는 표시.
document.documentElement.dataset.ready = "1";
