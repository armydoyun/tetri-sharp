// 끝난 판의 저장 효과만 모은다. 순서가 뜻을 갖는다(docs/REDESIGN_BLUEPRINT.md §2.2): 바꾸지 않는다.
// 화면에 보일 값은 app/result-model.js가 만들고 ui/results.js가 그린다.
import { MAX_RANKED } from "../replay/replay.js";
import { recordKey } from "../storage/records.js";
import { versusStatKey, WIN } from "../modes/versus.js";
import { meleeStatKey } from "../modes/melee.js";
import { isShortGame } from "./result-model.js";

/**
 * 화면을 바꾸기 전: 실패한 퍼즐의 마지막 수를 잡고(기록을 지우기 전이어야 한다), 진행 중인 판의 기록을 정리한다.
 * @returns {any} 복기할 수(없으면 null)
 */
export const closeRun = ({ mode, state, runs, puzzleReview }) => {
  const failedPuzzleMove = mode.puzzle ? puzzleReview.failed(state, runs.journal?.entry) : null;
  if (mode.timeShift && state.over === "rewind") runs.save();
  else runs.clear();
  return failedPuzzleMove;
};

/**
 * 기록·진행도·전적·업적·리플레이를 저장한다.
 * @param {{
 *   mode: any, rules: any, state: any, splits: number[], playerName: string, reviewPractice: boolean,
 *   guided: boolean, usedHint: boolean | undefined, counted: boolean,
 *   versus: { cpu: any, recorder: any } | null, recorder: { finish: (state: any) => any } | null,
 *   melee?: { match: { cpus: any[] }, recorders: { finish: (state: any) => any }[] } | null,
 * }} run
 *   counted: 누적 통계에 셀 판(기본 모드·오늘의 도전·CPU 대전·생존전)
 * @param {Record<string, any>} stores  저장소들과 addVersusResult·addMeleeResult·achievementContext
 */
export const saveResult = (run, stores) => {
  const { mode, rules, state, reviewPractice, versus, melee, recorder } = run;
  const cleared = state.over === "clear";

  const sprintPlayed = mode.family === "sprint" && state.stats.pieces > 0;
  if (cleared && run.guided) stores.practiceProgress.mark(mode.id, run.usedHint);

  const timeShiftSaved = mode.timeShiftSource !== "official" || !cleared || stores.timeShiftProgress.mark(mode.id);
  if (cleared && mode.expedition != null) stores.expeditionProgress.mark(mode.id, mode.earnsBonus(state));

  // 너무 일찍 끝난 판은 기록표에 넣지 않는다 → "새 기록"·순위도 없고, 최고 기록은 이전 것 그대로다
  const tooShort = isShortGame(mode, state);
  let outcome = null;
  if (!tooShort && mode.isRecordable(state)) {
    const entry = {
      frames: state.frame,
      lines: state.stats.lines,
      pieces: state.stats.pieces,
      score: state.score,
      level: state.level,
      ...mode.entryFields?.(state),
      ...(mode.splits ? { splits: run.splits } : {}),
      playerName: run.playerName,
      date: new Date().toISOString(),
    };
    outcome = stores.records.add(mode, rules, entry);
    // 추이 그래프도 기록표와 같은 판만
    stores.trend.add(mode, rules, entry);
  }
  const best = stores.records.best(mode, rules);
  // Master 최고 구간: 비교 상대는 고치기 전의 값
  const sectionBests =
    mode.sections && !tooShort && mode.isRecordable(state)
      ? stores.sectionBests.update(mode, rules, run.splits)
      : undefined;
  // 누적 통계: 여기(끝난 판)에서만 더한다. 너무 일찍 끝난 판은 세지 않는다
  if (run.counted && !tooShort) stores.playTotals.add(state);

  if (mode.versus) stores.addVersusResult(versusStatKey(mode.versus.id, mode.versus.style), state.over === WIN);
  if (mode.melee)
    stores.addMeleeResult(meleeStatKey(mode.melee.count, mode.melee.id), {
      rank: state.melee.rank ?? state.melee.alive,
      kos: state.melee.kos,
    });
  // 퍼즐: 깬 단계를 남긴다
  if (!reviewPractice && mode.puzzle?.number && cleared) stores.puzzleProgress.markCleared(mode.puzzle.id);
  if (!reviewPractice && mode.dailyPuzzle && cleared) stores.dailyPuzzleProgress.mark(mode.dailyPuzzle.key);
  const packStage = mode.packStage;
  const packSaved =
    !packStage || reviewPractice || !cleared || stores.puzzlePacks.markCleared(packStage.code, packStage.index);
  if (!reviewPractice && mode.trialCode && cleared) stores.puzzleEditor.markCleared(mode.trialCode);
  // 받은 퍼즐: 풀었는지·가장 빠른 시간·첫 수 보기를 썼는지
  if (!reviewPractice && mode.puzzleCode && !mode.trialCode && !mode.dailyPuzzle && !mode.packStage)
    stores.customs.recordReceived(mode.puzzleCode, {
      solved: cleared,
      hinted: Boolean(state.puzzle?.hinted),
      frames: state.frame,
    });
  // 업적: 이번 판에 처음 이룬 것(플레이 업적은 실제 모드·오늘의 도전·CPU 대전에서만)
  const freshAchievements = stores.achievements.evaluate(stores.achievementContext(state));

  const lastReplay = recorder ? recorder.finish(state) : null;
  // 대전·생존전은 상대와 함께라야 재현된다: 결과 화면의 다시 보기에만 쓰고 저장·공유하지 않는다
  if (lastReplay && versus) lastReplay.cpu = versus.recorder.finish(versus.cpu.state);
  if (lastReplay && melee) lastReplay.cpus = melee.recorders.map((r, i) => r.finish(melee.match.cpus[i].state));
  if (lastReplay && !versus && !melee && !tooShort) {
    stores.replays.saveLast(lastReplay);
    if (outcome && outcome.rank < MAX_RANKED)
      stores.replays.saveRanked(recordKey(mode, rules), lastReplay, stores.records.list(mode, rules));
  }

  return {
    sprintPlayed,
    outcome,
    best,
    freshAchievements,
    packSaved,
    timeShiftSaved,
    tooShort,
    lastReplay,
    sectionBests,
  };
};
