// 끝난 판 → 결과 화면에 보일 것(제목·수치·문구·세 칸·나머지 줄·구간 기록·버튼). DOM·저장소를 만지지 않는 순수 함수다.
// 저장은 app/finish.js, 그리기는 ui/results.js. 모드 종류별 결과 줄과 버튼 이름은 app/mode-views/.
import { SURVIVAL_MILESTONES } from "../modes/index.js";
import { PUZZLES } from "../modes/puzzles.js";
import { TIME_SHIFT_STAGES } from "../modes/time-shift.js";
import { analyzeSplits, formatDelta } from "../modes/splits.js";
import { isRankedRules } from "../modes/ranks.js";
import { formatScore, formatTime } from "../modes/format.js";
import { sectionTimes } from "../storage/section-bests.js";
import { ruleLabel } from "../i18n/rule-label.js";
import { t } from "../i18n/index.js";
import { reviewReason } from "./puzzle-review.js";
import { resultViewOf } from "./mode-views/index.js";
import { formatSplitComparison } from "./mode-views/common.js";

/**
 * 너무 일찍 끝난 판: 결과의 비율 값을 —로, 공유·추천 연습을 끄고 기록표와 "마지막 판"에 남기지 않는다(F11·F21).
 * 20초 안에 막혔고, 줄을 하나도 못 지웠거나 피스를 10개도 못 놓은 판. 하드 드롭 연타(1초에 12피스, 0줄)도 여기에 든다.
 * 깬 판(퍼즐 등)과 20초 넘게 버틴 판(Survival 등)은 아니다.
 */
const SHORT_GAME_SECONDS = 20;
const SHORT_GAME_PIECES = 10;
export const isShortGame = (mode, state) => {
  // 퍼즐은 원래 피스 몇 개로 금방 끝난다 → "너무 일찍 끝난 판"이 아니다(4차 평가 F37)
  if (mode.puzzle) return false;
  if (state.over === "clear" || state.frame >= SHORT_GAME_SECONDS * 60) return false;
  // 도전 모드는 피스 몇 개로도 기록이 나온다(콤보) → 아무것도 못 이은 판만 짧은 판이다
  if (mode.challenge) return !mode.isRecordable(state);
  // 버틴 시간이 기록인 모드(Survival)는 줄을 안 지워도 제대로 된 판일 수 있다 → 피스 수만 본다
  const survives = mode.record?.metric === "frames" && mode.record.order === "desc";
  return state.stats.pieces < SHORT_GAME_PIECES || (!survives && state.stats.lines === 0);
};

export const formatSurvivalGoal = frames => formatTime(frames).split(".")[0];

/** 달리기 결과 한 줄: 시간 기록 모드는 시간 차, 점수 모드는 점수 차 */
export const raceResultText = (mode, state, best, friend = "") => {
  if (friend) {
    if (state.over !== mode.race.finish)
      return t("끝까지 가지 못했어요 · {name} 기록 {record}", { name: friend, record: mode.formatRecord(best) });
    const d = state.frame - best.frames;
    return d === 0
      ? t("{name}와(과) 같은 시간이에요.", { name: friend })
      : t(d < 0 ? "{name}보다 {n}초 빨라요." : "{name}보다 {n}초 느려요.", {
          name: friend,
          n: (Math.abs(d) / 60).toFixed(2),
        });
  }
  if (state.over !== mode.race.finish)
    return t("끝까지 가지 못했어요 · 상대 기록 {record}", { record: mode.formatRecord(best) });
  if (mode.record.metric === "score") {
    const diff = state.score - (best.score ?? 0);
    return diff === 0
      ? t("내 최고 기록과 같은 점수예요.")
      : t(diff > 0 ? "이전 최고 기록보다 {n}점 높아요." : "이전 최고 기록보다 {n}점 낮아요.", {
          n: formatScore(Math.abs(diff)),
        });
  }
  const delta = state.frame - best.frames;
  return delta === 0
    ? t("내 최고 기록과 같은 시간이에요.")
    : t(delta < 0 ? "이전 최고 기록보다 {n}초 빨라요." : "이전 최고 기록보다 {n}초 느려요.", {
        n: (Math.abs(delta) / 60).toFixed(2),
      });
};

export const survivalResultText = (frame, previousBest) => {
  const reached = SURVIVAL_MILESTONES.findLast(goal => goal <= frame);
  const goal = reached
    ? t("{time} 구간 달성", { time: formatSurvivalGoal(reached) })
    : t("첫 목표 {time} 미달성", { time: formatSurvivalGoal(SURVIVAL_MILESTONES[0]) });
  if (!previousBest) return goal;

  const delta = frame - previousBest.frames;
  const comparison =
    delta === 0
      ? t("이전 최고와 같은 시간")
      : t(delta > 0 ? "이전 최고보다 {n}초 더 버팀" : "이전 최고보다 {n}초 덜 버팀", {
          n: (Math.abs(delta) / 60).toFixed(2),
        });
  return `${goal} · ${comparison}`;
};

/**
 * 구간 기록(Sprint)과 추천 연습. 구간이 없는 모드면 null.
 * finesseScene은 밀린 구간이 없고 비교할 최고 구간도 없을 때만 부른다(리플레이 분석).
 */
const splitsModel = ({ mode, splits, resultPbSplits, hasReplay, tooShort, canRaceBest, finesseScene }) => {
  if (!mode.splits) return null;
  const { rows, slowest } = analyzeSplits(mode.splits, splits, resultPbSplits);

  let practice = null;
  // 너무 일찍 끝난 판(연타 등)에서 고른 "추천 연습"은 뜻이 없다
  if (hasReplay && mode.family === "sprint" && !tooShort) {
    const target = !slowest && rows.every(row => row.delta === null) ? finesseScene() : null;
    if (slowest || target) {
      practice = {
        label: slowest
          ? t("추천 연습 · {from}–{to}줄", slowest)
          : t("추천 연습 · {piece} 피네스", { piece: target.piece }),
        slowest,
        target,
      };
    }
  }

  return {
    compareLabel: t("최고 기록 대비"),
    raceBestHidden: false,
    rows: rows.map(({ to, frames, delta }, index) => {
      const from = mode.splits[index - 1] ?? 0;
      const startFrame = splits[index - 1] ?? 0;
      const label = t("{from}–{to}줄", { from, to });
      const priorDelta = index === 0 ? 0 : rows[index - 1].delta;
      return {
        label,
        replayLabel: t("{segment} 구간 다시 보기", { segment: label }),
        startFrame,
        slowest: slowest?.to === to,
        time: formatTime(frames - startFrame),
        delta: formatSplitComparison(delta === null || priorDelta === null ? null : (delta - priorDelta) / 60),
      };
    }),
    note: slowest
      ? t("가장 많이 밀린 구간 {from}–{to}줄 ({delta}초)", {
          from: slowest.from,
          to: slowest.to,
          delta: formatDelta(slowest.lost / 60),
        })
      : rows.length === 0
        ? t("{n}줄부터 구간 기록이 남아요.", { n: mode.splits[0] })
        : rows.every(row => row.delta === null)
          ? ""
          : t("완료한 비교 구간에서 잃은 시간이 없어요."),
    // 첫 구간에 닿기 전에 끝났으면 머리줄뿐인 빈 표 대신 안내만 보인다
    tableHidden: rows.length === 0,
    /** 접힌 "자세히"의 요약: 가장 밀린 구간이 있으면 함께 적는다 */
    summary: slowest
      ? t("자세히 · {from}–{to}줄 {delta}초", {
          from: slowest.from,
          to: slowest.to,
          delta: formatDelta(slowest.lost / 60),
        })
      : t("자세히"),
    practice,
    raceBestDisabled: !canRaceBest,
  };
};

/**
 * Master의 100레벨 구간 시간. 비교 상대는 이 판 전의 최고 구간(저장하지 않은 판은 없음).
 * @param {{ mode: any, splits: number[], sectionBests?: (number | null)[] }} run
 */
const sectionsModel = ({ mode, splits, sectionBests }) => {
  let fresh = 0;
  const rows = sectionTimes(splits).map((frames, index) => {
    const from = mode.sections[index - 1] ?? 0;
    const to = mode.sections[index];
    const best = sectionBests?.[index] ?? null;
    const newBest = Boolean(sectionBests) && (best === null || frames < best);
    if (newBest) fresh++;
    const label = `${from}–${to}`;
    return {
      label,
      replayLabel: t("레벨 {segment} 구간 다시 보기", { segment: label }),
      startFrame: splits[index - 1] ?? 0,
      slowest: false,
      newBest,
      time: formatTime(frames),
      delta: formatSplitComparison(best === null ? null : (frames - best) / 60),
    };
  });
  const note = rows.length
    ? fresh
      ? t("새 구간 기록 {n}개", { n: fresh })
      : ""
    : t("레벨 {n}부터 구간 시간이 남아요.", { n: mode.sections[0] });
  return {
    rows,
    compareLabel: t("최고 구간 대비"),
    note,
    tableHidden: rows.length === 0,
    summary: fresh ? t("자세히 · 새 구간 기록 {n}개", { n: fresh }) : t("자세히"),
    practice: null,
    raceBestHidden: true,
    raceBestDisabled: true,
  };
};

/**
 * @param {{
 *   mode: any, rules: any, state: any,
 *   outcome: { rank: number, isBest: boolean, previousBest: any } | null, best: any,
 *   tooShort: boolean, lastReplay: any, freshAchievements: ReadonlyArray<{ name: string }>,
 *   packSaved: boolean, timeShiftSaved: boolean,
 *   splits: number[], resultPbSplits: number[] | undefined, sectionBests?: (number | null)[],
 *   race?: { best: any, friend?: string } | null,
 *   versus: { cpu: { state: any } } | null, versusRecord?: { win: number, loss: number },
 *   melee?: any, meleeRecord?: { played: number, bestRank: number, bestKo: number },
 *   reviewPractice: boolean, failedPuzzleMove: any, firstSprint: boolean, countsAchievements: boolean,
 *   hasNextStage: boolean, shareChallenge: boolean,
 *   pack: { cleared: any[], pack: { puzzles: any[] } } | null | undefined,
 *   timeShiftCleared: string[], puzzlesCleared: number,
 *   finesseInputs?: number, keymap: Record<string, readonly string[]>,
 *   canRaceBest: boolean, finesseScene: () => any,
 * }} run  끝난 판의 상태와, 저장 효과(app/finish.js)가 돌려준 값
 */
export const resultModel = run => {
  const { mode, rules, state, outcome, best, tooShort, reviewPractice, failedPuzzleMove, versus, race } = run;
  const rewind = Boolean(mode.timeShift) && state.over === "rewind";
  const survival = mode.id === "survival";
  const hasReplay = Boolean(run.lastReplay);
  /** 상대와 함께라야 재현되는 판(1:1 대전·생존전) */
  const battle = Boolean(versus || run.melee);
  const view = resultViewOf(mode, battle);

  const summary = mode.summary(state);
  const detail = reviewPractice
    ? t("마지막 수 연습")
    : failedPuzzleMove
      ? reviewReason(mode.puzzle, failedPuzzleMove)
      : summary.detail || (["blockOut", "lockOut"].includes(state.over) ? t("피스를 놓을 공간이 부족했어요.") : "");

  const resultNote = mode.battleLesson
    ? t("공격 {attack}줄 · 상쇄 {blocked}줄 · 상대에게 {sent}줄", {
        attack: state.garbage.blocked + state.garbage.sent,
        blocked: state.garbage.blocked,
        sent: state.garbage.sent,
      })
    : survival
      ? survivalResultText(state.frame, outcome ? outcome.previousBest : best)
      : race
        ? raceResultText(mode, state, race.best, race.friend)
        : "";
  // 원래 리플레이가 마지막 판으로 남았을 판에만 알린다(리플레이가 없는 연습 레슨·대전은 길게 해도 남지 않는다)
  const shortNote = tooShort && hasReplay && !battle ? t("너무 일찍 끝난 판은 기록과 리플레이를 남기지 않아요") : "";
  const packNote = !run.packSaved
    ? t("퍼즐 팩을 저장하지 못했어요.")
    : run.pack
      ? t("{n} / {total}단계 완료", { n: run.pack.cleared.length, total: run.pack.pack.puzzles.length })
      : "";
  // 공식 단계를 모두 풀고 마지막 단계를 마쳤으면 완주를 알린다
  const timeShiftComplete =
    mode.timeShiftSource === "official" &&
    state.over === "clear" &&
    !run.hasNextStage &&
    TIME_SHIFT_STAGES.every(stage => run.timeShiftCleared.includes(stage.id));
  const timeShiftNote = !run.timeShiftSaved
    ? t("시간차 완료 진행도를 저장하지 못했어요.")
    : timeShiftComplete
      ? t("공식 스테이지를 모두 풀었어요. 공유로 친구에게 내 기록을 도전으로 보내 보세요.")
      : rewind
        ? t("이 기록으로 풀 수 있는지 확인하는 중…")
        : "";

  const data = { ...run, cpuSent: versus?.cpu.state.garbage.sent };
  const rows = view.rows(data);
  const cells = view.cells?.(data, rows) ?? null;
  const shown = new Set(cells?.map(([name]) => name));
  const splits = mode.sections ? sectionsModel(run) : splitsModel({ ...run, hasReplay });

  // 퍼즐: 깼으면 "다음 단계"를 보인다(마지막 단계면 다시 하기만)
  const hasNext = run.hasNextStage || (mode.puzzle?.number && mode.puzzle.number < PUZZLES.length);
  const next = {
    visible: !reviewPractice && Boolean(rewind || (hasNext && state.over === "clear")),
    label: view.nextLabel(mode, rewind),
  };
  const exportLabel = run.shareChallenge
    ? t("시간차 도전 공유")
    : mode.trialCode
      ? t("퍼즐 편집·공유")
      : t("리플레이 공유");

  return {
    rewind,
    // 시간차는 규칙이 고정이라 규칙 이름을 붙이지 않는다
    modeLine: mode.timeShift ? mode.name : `${mode.name} · ${ruleLabel(rules.name)}`,
    title: timeShiftComplete ? t("시간차 완주!") : summary.title,
    metric: summary.metric ?? "",
    detail,
    newBest: Boolean(outcome?.isBest),
    note: [resultNote, packNote, shortNote, timeShiftNote].filter(Boolean).join(" · "),
    // Custom 규칙 판은 업적이 쌓이지 않는다 → 결과에서 그렇다고 알려 준다(말없이 안 쌓여 고장처럼 보였다)
    achievements: run.freshAchievements.length
      ? t("업적 달성 · {names}", { names: run.freshAchievements.map(a => a.name).join(", ") })
      : run.countsAchievements && !isRankedRules(rules)
        ? t("맞춤 규칙 판은 플레이 업적만 쌓여요")
        : "",
    /** 세 칸인가. 아니면(피네스 연습) stats는 이름 | 값 줄이다 */
    threeCells: Boolean(cells),
    /** 접지 않고 보이는 수치 */
    stats: cells ?? rows,
    /** "자세히" 안에 보이는 나머지 줄 */
    moreStats: cells ? rows.filter(([name]) => !shown.has(name)) : [],
    moreSummary: splits?.summary ?? t("자세히"),
    splits,
    /** 화면 읽기 알림 */
    announce: view.announce
      ? view.announce(summary.title, rows)
      : [summary.title, summary.metric, detail, resultNote].filter(Boolean).join(" "),
    // 주 버튼은 하나: 다음 단계가 있으면 다시 하기는 보조 버튼(시간차 되감기 전 판정이 "풀 수 없음"이면 바뀐다)
    next: { ...next, primary: true },
    retry: { label: view.retryLabel(mode), primary: !next.visible },
    timeShiftReset:
      mode.timeShiftSource === "official" && mode.past ? { label: t("처음부터"), stage: mode.timeShift } : null,
    freePractice: run.firstSprint && state.over !== "clear" ? { label: t("자유 연습") } : null,
    survivalRetrySeed: { visible: survival && hasReplay },
    survivalRescue: { visible: survival && hasReplay && Boolean(state.stats.pieces) },
    watch: {
      // 시간차에는 리플레이가 없다: 늘 꺼진 버튼 대신 자리를 빼고 첫 화면·공유 두 칸(css/results.css)
      visible: !mode.timeShift,
      disabled: !hasReplay && !failedPuzzleMove,
      label: failedPuzzleMove ? t("복기") : t("다시 보기"),
      title: failedPuzzleMove ? t("마지막 수 다시 보기") : "",
    },
    // 놓은 피스가 없거나 너무 일찍 끝난 판은 이미지로 남길 것이 없다. 기록이 없는 시간차·연습 레슨은 판 길이를 따지지 않는다
    image: {
      disabled: state.stats.pieces === 0 || (tooShort && !mode.timeShift && !mode.lesson && !mode.battleLesson),
    },
    // 피스 몇 개 만에 막힌 판: 공유·"마지막 판"으로 남길 만한 판도 아니다(F11)
    share: {
      disabled: !run.shareChallenge && !mode.trialCode && (!hasReplay || battle || tooShort),
      label: mode.trialCode ? t("퍼즐 편집") : t("공유"),
      ariaLabel: exportLabel,
      title: run.shareChallenge || mode.trialCode ? exportLabel : t("리플레이 공유(링크·파일)"),
    },
  };
};
