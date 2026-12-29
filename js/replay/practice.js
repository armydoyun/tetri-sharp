// 새 엔진에서 같은 입력을 재생해 생성기의 위치도 연습 시작점에 맞춘다.
import { createPlayer } from "./replay.js";
import { restoreState, snapshotState } from "../modes/undo.js";

/** 생성 직후, 해당 프레임의 나머지 입력이 적용되기 전 상태에서 분기한다. */
export const createSceneAttempt = (replay, findMode, spawnFrame) => {
  let start = null;
  let preparing = true;
  const playback = createPlayer(replay, findMode, state => {
    if (preparing && playback.frame === spawnFrame) start = snapshotState(state);
  });
  if (spawnFrame === 0) {
    // 리플레이 시작점에서는 기록된 첫 입력 없이 첫 피스를 생성한다.
    playback.game.step();
  } else {
    while (playback.frame < spawnFrame && !playback.done) playback.step();
  }
  preparing = false;
  if (!start || playback.game.state.over) return null;
  const { game } = playback;
  restoreState(game.state, start);
  return withFreshInput(game);
};

const withFreshInput = game => {
  // 리플레이의 눌린 키와 횡이동 충전은 새 조작으로 가져오지 않는다.
  game.state.prevHeld = 0;
  game.state.das = { dir: 0, charge: 0, arrAcc: 0 };
  game.state.safeLock = 0;
  return game;
};

/** 같은 생성 시점을 기준으로 원래 판과 연습 시도의 소요 시간을 잰다. */
export const splitAttemptOutcome = (state, startFrame, target, originalEndFrame) => {
  const frames = state.frame - startFrame;
  const original = originalEndFrame - startFrame;
  if (state.stats.lines >= target) return { frames, original, delta: frames - original };
  if (state.over) return { frames, original, delta: null };
  return null;
};

/** 게임 오버 전에 생성된 최근 네 피스 중 가장 앞의 생성 시점을 고른다. */
export const findSurvivalRescue = (replay, findMode) => {
  if (replay.mode !== "survival" || !replay.result.over) return null;
  const spawns = [];
  const playback = createPlayer(replay, findMode, () => {
    if (spawns.at(-1) !== playback.frame) {
      spawns.push(playback.frame);
      if (spawns.length > 4) spawns.shift();
    }
  });
  while (!playback.done) playback.step();
  const { state } = playback.game;
  if (!spawns.length || !state.over || state.frame !== replay.result.frames) return null;
  return { spawnFrame: spawns[0], originalFrame: state.frame, originalBlocked: state.garbage.blocked };
};

// 쓰레기 타이머까지 정확히 맞추기 위해 생성 프레임을 끝까지 돌린다.
export const createSurvivalAttempt = (replay, findMode, spawnFrame) => {
  const player = createPlayer(replay, findMode);
  while (player.frame < spawnFrame && !player.done) player.step();
  if (player.done || !player.game.state.active) return null;
  return withFreshInput(player.game);
};
