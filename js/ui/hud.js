// 정보 칸 그리기: 수치 칸, 목표 문구, 최고 기록과 달리기 진행 막대, 좁은 화면의 정보 칸 높이.
// 판 상태는 main.js가 가진다. 여기서는 읽는 함수를 받아 그리기만 한다.
import { createTimeShiftTrack } from "./time-shift-track.js";
import { createPuzzleGoalHud } from "../app/puzzle-goal-hud.js";
import { formatSurvivalGoal, isShortGame } from "../app/result-model.js";
import { formatSplitComparison } from "../app/mode-views/common.js";
import { SURVIVAL_MILESTONES } from "../modes/index.js";
import { BURST_FRAMES, BURST_GAUGE } from "../modes/burst.js";
import { formatScore, formatTime } from "../modes/format.js";
import { splitDelta } from "../modes/splits.js";
import { CHECKED_AUTO, CHECKED_TRIED } from "../modes/custom-puzzle.js";
import { ruleSummary } from "../modes/custom-puzzle-mode.js";
import { t } from "../i18n/index.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/** 글자가 달라질 때만 바꾼다(매 프레임 불려도 DOM을 건드리지 않는다) */
export const setText = (element, text) => {
  if (element.textContent !== text) element.textContent = text;
};

const puzzleInstructions = {
  pc: "주어진 피스로 판 비우기",
  quad: "우물을 남기고 채운 뒤 마지막 I로 4줄 지우기",
  tuck: "소프트 드롭으로 내린 뒤 처마 아래로 밀어 넣어 2줄 지우기",
  combo: "피스마다 한 줄 이상 지워 콤보 끊지 않기",
  spin: "틈 근처까지 내린 뒤 돌려 끼워 넣어 2줄 지우기",
  mini: "T를 마지막에 돌려 넣어 T-spin Mini로 줄 지우기",
};

/** @param {import("../modes/custom-puzzle.js").FullPuzzle} p */
function customPuzzleDetails(p) {
  const summary = ruleSummary(p);
  const checked =
    p.checked & CHECKED_TRIED
      ? t("만든 사람이 직접 풀어 봤어요")
      : p.checked & CHECKED_AUTO
        ? t("자동 확인으로 풀 수 있는 퍼즐")
        : "";
  return [summary, checked, p.desc].filter(Boolean).join(" · ");
}

/** 정보 칸 위의 목표 문구 */
export function modeObjective(m) {
  if (m.timeShift) return m.description;
  if (m.objective) return m.objective;
  if (m.expedition != null) return `${m.description} ${t("추가 목표 · {goal}", { goal: m.bonus })}`;
  if (m.dailyPuzzle || m.practice) return m.description;
  if (m.puzzle?.custom) return customPuzzleDetails(m.puzzle.custom);
  if (!m.puzzle) return "";
  const instruction = puzzleInstructions[m.puzzle.kind];
  return instruction ? t(instruction) : t("T 하나로 {kind} 만들기", { kind: m.description });
}

/**
 * 모드가 쓰는 수치 칸만 남긴다(끈 칸도 자리는 CSS가 정한다).
 * stats(설정 hudStats)는 초당 피스를 보이는 모드의 판에만 적용한다: 끈 초당 피스는 빼고, 고른 수치를 더한다.
 * 더한 칸(.is-extra)은 휴대폰 세로에서 둘째 줄로 간다.
 * @param {any} m @param {boolean} [replay] @param {{ pps: boolean, kpp: boolean, finesse: boolean }} [stats]
 */
export const showModeHud = (m, replay = false, stats) => {
  const items = m.hud ?? ["time", "score", "level", "lines", "pieces", "pps"];
  const live = !replay && stats && items.includes("pps") ? stats : null;
  const added = live ? ["kpp", "finesse"].filter(key => live[key] && !items.includes(key)) : [];
  for (const cell of document.querySelectorAll(".hud [data-hud]")) {
    const item = cell.getAttribute("data-hud");
    const shown = (items.includes(item) || added.includes(item)) && !(item === "pps" && live && !live.pps);
    cell.classList.toggle("is-off", !shown || (replay && ["split", "section", "time"].includes(item)));
    cell.classList.toggle("is-extra", shown && (added.includes(item) || (item === "pps" && added.length > 0)));
  }
  document.body.classList.toggle("has-live-stats", added.length > 0);
};

/**
 * @param {{
 *   read: () => {
 *     game: any, mode: any, screen: string, versus: any, race: any,
 *     splits: number[], pbSplits: number[] | undefined, effects: boolean, sceneSplit: boolean,
 *   },
 *   onSceneProgress: (state: any) => void,
 *   shouldMeasure: () => boolean,
 * }} options  onSceneProgress: 장면 연습의 구간 진행, shouldMeasure: 정보 칸 크기가 바뀔 때 다시 잴지
 */
export const createHud = ({ read, onSceneProgress, shouldMeasure }) => {
  const cells = {
    timeLabel: $("hud-time-label"),
    time: $("hud-time"),
    survivalGoal: $("hud-survival-goal"),
    score: $("hud-score"),
    level: $("hud-level"),
    linesLabel: $("hud-lines-label"),
    lines: $("hud-lines"),
    pieces: $("hud-pieces"),
    pps: $("hud-pps"),
    kpp: $("hud-kpp"),
    split: $("hud-split"),
    section: $("hud-section"),
    streak: $("hud-streak"),
    finesse: $("hud-finesse"),
    attack: $("hud-attack"),
  };
  const raceProgress = /** @type {HTMLProgressElement} */ ($("race-progress"));
  const raceLabel = $("race-progress-label");
  const raceOwnProgress = /** @type {HTMLProgressElement} */ ($("race-own-progress"));
  const puzzleGoalHud = createPuzzleGoalHud($("puzzle-goal-hud"));
  const timeShiftTrack = createTimeShiftTrack($("time-shift-track"));
  const burstMeter = $("burst-meter");
  const burstLabel = $("burst-label");
  const burstValue = $("burst-value");
  const burstBar = /** @type {HTMLProgressElement} */ ($("burst-bar"));
  const burstHint = $("burst-hint");
  const burstButton = /** @type {HTMLButtonElement} */ (document.querySelector('[data-touch="BURST"]'));
  let splitPulse;
  let lastHud;

  const lessonHud = document.querySelector(".stage-side");
  /** 정보 칸 높이를 재서 좁은 세로 화면의 보드 높이 계산(--lesson-hud-h)에 넘긴다 */
  const measureSideHud = () => {
    if (!lessonHud) return;
    const height = `${Math.ceil(lessonHud.getBoundingClientRect().height)}px`;
    if (document.body.style.getPropertyValue("--lesson-hud-h") !== height)
      document.body.style.setProperty("--lesson-hud-h", height);
  };
  if (lessonHud) {
    new ResizeObserver(() => {
      if (shouldMeasure()) measureSideHud();
    }).observe(lessonHud);
  }

  /** 몰아 지우기: 모으는 중에는 게이지, 발동 중에는 남은 시간과 모은 줄. 발동 버튼은 게이지가 찼을 때만 */
  const updateBurst = burst => {
    const running = burst.left > 0;
    const ready = !running && burst.gauge >= BURST_GAUGE;
    const state = running ? "active" : ready ? "ready" : "charging";
    if (burstMeter.dataset.state !== state) burstMeter.dataset.state = state;
    // 발동 중에는 안내를 가리되 자리는 남긴다
    burstHint.classList.toggle("is-invisible", running);
    setText(burstLabel, running ? t("모은 줄 {n}", { n: burst.rows }) : t("게이지"));
    setText(
      burstValue,
      running
        ? t("{s}초 남음", { s: (burst.left / 60).toFixed(1) })
        : ready
          ? t("발동 가능")
          : `${burst.gauge}/${BURST_GAUGE}`
    );
    const max = running ? BURST_FRAMES : BURST_GAUGE;
    if (burstBar.max !== max) burstBar.max = max;
    const value = running ? burst.left : burst.gauge;
    if (burstBar.value !== value) burstBar.value = value;
    if (burstButton.disabled === ready) burstButton.disabled = !ready;
  };

  const update = () => {
    const { game, mode, screen, versus, splits, pbSplits, effects, sceneSplit } = read();
    const frame = game?.state.frame ?? 0;
    if (lastHud?.game === game && lastHud.frame === frame && lastHud.mode === mode && lastHud.screen === screen) return;
    lastHud = { game, frame, mode, screen };
    puzzleGoalHud.update(game, screen === "menu" || screen === "replay" ? null : mode.puzzle, effects);
    if (sceneSplit && game) onSceneProgress(game.state);
    if (game?.state.burst) updateBurst(game.state.burst);
    const stats = game?.state.stats ?? { pieces: 0, lines: 0 };
    const lines = game ? mode.hudLines(game.state) : { label: t("줄"), value: "0" };
    const time = game ? mode.hudTime(game.state) : { label: t("시간"), frames: 0 };
    setText(cells.timeLabel, time.label);
    setText(cells.time, formatTime(time.frames));
    if (mode.id === "survival") {
      const next = SURVIVAL_MILESTONES.find(goal => frame < goal);
      const goal = next ? formatSurvivalGoal(next) : t("달성");
      setText(cells.survivalGoal, goal);
    }
    setText(cells.score, formatScore(game?.state.score ?? 0));
    setText(cells.level, game ? (mode.hudLevel?.(game.state) ?? String(game.state.level)) : "1");
    setText(cells.linesLabel, lines.label);
    setText(cells.lines, lines.value);
    // 시간차: 순서표·예고가 바뀐 자리에서 바로 잰다. 다음 프레임의 ResizeObserver를 기다리면 그 사이 화면이 넘친다
    let sideChanged = timeShiftTrack.update(screen === "menu" ? null : mode, game?.state);
    if (mode.past && screen === "play") {
      const { preview } = game.state.timeShift;
      const blocked = game.state.active && !preview;
      const status = $("time-shift-preview-status");
      const tone = blocked ? "blocked" : preview?.cleared ? "goal" : "";
      setText(
        status,
        blocked
          ? t("지금 놓으면 과거 블록이 들어올 자리가 없어요.")
          : preview?.cleared
            ? t("지금 놓으면 목표를 달성해요.")
            : ""
      );
      if (status.dataset.tone !== tone) {
        status.dataset.tone = tone;
        sideChanged = true;
      }
    }
    if (sideChanged && mode.timeShift && screen !== "menu") measureSideHud();
    setText(cells.pieces, String(stats.pieces));
    setText(cells.attack, String(game?.state.garbage?.sent ?? 0));
    if (versus) {
      setText($("versus-cpu-sent"), String(versus.cpu.state.garbage.sent));
      setText($("versus-cpu-incoming"), String(versus.cpu.state.garbage.pending));
    }
    const practice = game?.state.practice;
    setText(cells.streak, practice ? `${practice.streak} / ${practice.bestStreak}` : "0 / 0");
    const fin = game?.state.finesse;
    setText(cells.finesse, fin ? `${fin.faults} / ${fin.judged}` : "0 / 0");
    // 너무 일찍 끝난 판: 결과 카드처럼 정보 칸도 —(피스 몇 개의 초당 속도는 뜻이 없다)
    const pps = frame ? (stats.pieces / (frame / 60)).toFixed(2) : "0.00";
    const short = screen === "results" && game && isShortGame(mode, game.state);
    setText(cells.pps, short ? "—" : pps);
    // 판 통계(ui/stats.js)의 KPP와 같은 셈
    const kpp = stats.pieces ? (game.state.tally.inputs / stats.pieces).toFixed(2) : "0.00";
    setText(cells.kpp, short ? "—" : kpp);
    if (mode.sections) {
      // 지금 구간에서 흐른 시간. 마지막 구간까지 마쳤으면 그 구간의 시간
      const done = splits.length === mode.sections.length;
      const from = splits.at(done ? -2 : -1) ?? 0;
      setText(cells.section, formatTime(game ? (done ? splits.at(-1) : frame) - from : 0));
    }
    const delta = game && mode.splits ? splitDelta(splits, pbSplits) : null;
    setText(cells.split, formatSplitComparison(delta));
    const ahead = delta === null ? undefined : String(delta < 0);
    if (cells.split.dataset.ahead !== ahead) {
      if (ahead === undefined) delete cells.split.dataset.ahead;
      else cells.split.dataset.ahead = ahead;
    }
  };

  const updateRaceProgress = () => {
    const { game, mode, race } = read();
    if (!race || !game) return;
    const p = mode.race.progress(race.player.game.state);
    if (raceProgress.max !== p.max) raceProgress.max = p.max;
    if (raceProgress.value !== p.value) raceProgress.value = p.value;
    setText(raceLabel, race.player.done ? mode.formatRecord(race.target.best) : p.text);
    const own = mode.race.progress(game.state);
    if (raceOwnProgress.max !== own.max) raceOwnProgress.max = own.max;
    if (raceOwnProgress.value !== own.value) raceOwnProgress.value = own.value;
    setText($("race-own-label"), own.text);
  };

  /** 최고 구간을 앞질렀을 때 "최고 기록 대비" 칸을 한 번 강조 */
  const pulseSplitLead = () => {
    splitPulse?.cancel();
    splitPulse = cells.split.parentElement.animate(
      [
        { outline: "var(--border-w) solid var(--accent)", outlineOffset: "calc(-1 * var(--border-w))" },
        { outline: "var(--border-w) solid transparent", outlineOffset: "calc(-1 * var(--border-w))" },
      ],
      { id: "split-lead", duration: 420, easing: "ease-out" }
    );
  };
  const cancelSplitPulse = () => splitPulse?.cancel();

  return { update, updateRaceProgress, measureSideHud, pulseSplitLead, cancelSplitPulse };
};
