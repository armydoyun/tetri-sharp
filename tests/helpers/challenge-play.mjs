// 도전 모드(콤보 레이스·TSD)를 실제 입력으로 두는 도우미. 한 "동작"은 [버튼, 누르고 있을 프레임]이고 그 뒤 한 프레임 뗀다
// (브라우저 시험이 같은 순서로 keydown → 프레임 → keyup → 프레임을 보내면 같은 판이 된다).
import { BTN, createGame } from "../../js/core/engine.js";
import { MODERN } from "../../js/rules/presets.js";
import { sanitizeSettings, toEngineHandling } from "../../js/storage/settings.js";

export const HANDLING = toEngineHandling(sanitizeSettings(null).handling);

/** 동작들을 프레임별 입력으로 */
export const inputsOf = moves =>
  moves.flatMap(([button, frames]) => [
    { held: button, pressed: button },
    ...Array.from({ length: frames - 1 }, () => ({ held: button, pressed: 0 })),
    { held: 0, pressed: 0 },
  ]);

export const startGame = (mode, seed, rules = MODERN) => createGame({ rules, seed, mode, handling: HANDLING });

export const play = (game, moves, onInput) => {
  for (const input of inputsOf(moves)) {
    onInput?.(input);
    game.step(input);
  }
  return game;
};

/** 지금 피스를 둘 수 있는 입력 후보: (홀드) → 회전 → 옆으로 → [바닥까지 내려 회전] → 하드 드롭 */
export const placements = game => {
  let softFrames = 0;
  if (game.state.active) softFrames = Math.ceil((game.ghostY() - game.state.active.y) / (HANDLING.sdf / 60)) + 1;
  const out = [];
  for (const hold of [[], [[BTN.HOLD, 1]]])
    for (const rot of [[], [[BTN.CW, 1]], [[BTN.R180, 1]], [[BTN.CCW, 1]]])
      for (let dx = -5; dx <= 5; dx++) {
        const shift = Array.from({ length: Math.abs(dx) }, () => [dx < 0 ? BTN.LEFT : BTN.RIGHT, 1]);
        const base = [...hold, ...rot, ...shift];
        out.push([...base, [BTN.HARD, 1]]);
        for (const spin of [BTN.CW, BTN.CCW])
          out.push([...base, [BTN.SOFT, Math.max(1, softFrames + 6)], [spin, 1], [BTN.HARD, 1]]);
      }
  return out;
};

/** 탐색으로 찾아 둔 입력열(MODERN 규칙, 시드 2^31). 규칙·생성기·시작 모양을 바꾸면 다시 찾아야 한다 */
export const SEED = 2 ** 31;
/** 콤보 레이스: 첫 피스부터 4번 잇달아 지운다(3콤보) */
export const COMBO_MOVES = [
  [16, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [2, 1],
  [4, 58],
  [16, 1],
  [8, 1],
  [16, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [4, 58],
  [16, 1],
  [8, 1],
];
/** TSD 도전: 빈 판에서 T-spin 더블 한 번 */
export const TSD_MOVES = [
  [128, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [1, 1],
  [8, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [4, 55],
  [32, 1],
  [8, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [8, 1],
  [128, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [4, 55],
  [32, 1],
  [8, 1],
  [16, 1],
  [2, 1],
  [4, 55],
  [16, 1],
  [8, 1],
];
/** 그 뒤 TSD가 아닌 줄 삭제가 나올 때까지 */
export const TSD_BREAK_MOVES = [
  [128, 1],
  [32, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [32, 1],
  [2, 1],
  [2, 1],
  [4, 61],
  [32, 1],
  [8, 1],
  [64, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [4, 61],
  [32, 1],
  [8, 1],
  [128, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [4, 61],
  [16, 1],
  [8, 1],
];

/** 퍼펙트 클리어 연속: 빈 판에서 피스 10개로 첫 PC */
export const PC_MOVES = [
  [128, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [2, 1],
  [8, 1],
  [128, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [4, 58],
  [32, 1],
  [8, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [8, 1],
  [1, 1],
  [8, 1],
  [128, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [4, 55],
  [16, 1],
  [8, 1],
  [128, 1],
  [16, 1],
  [2, 1],
  [2, 1],
  [4, 58],
  [16, 1],
  [8, 1],
  [128, 1],
  [2, 1],
  [2, 1],
  [2, 1],
  [8, 1],
  [16, 1],
  [4, 61],
  [16, 1],
  [8, 1],
  [16, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [1, 1],
  [4, 58],
  [16, 1],
  [8, 1],
];
