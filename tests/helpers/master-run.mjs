// 테스트용: 봇으로 Master를 목표 레벨까지 둔 "이어서 하기" 저장본을 만든다. 브라우저는 입력을 다시 돌려 같은 자리에 선다.
import { createGame } from "../../js/core/engine.js";
import { MODERN } from "../../js/rules/presets.js";
import { ROTATIONS } from "../../js/rules/rotation/index.js";
import { createBot } from "../../js/ai/bot.js";
import { MASTER } from "../../js/modes/index.js";
import { advanceSplits } from "../../js/modes/splits.js";
import { createRunJournal, runFingerprint } from "../../js/storage/suspended-run.js";
import { sanitizeSettings, toEngineHandling } from "../../js/storage/settings.js";

export const masterRun = (level, seed = 7) => {
  const { handling } = sanitizeSettings(null);
  const game = createGame({ rules: MODERN, seed, mode: MASTER, handling: toEngineHandling(handling) });
  const bot = createBot({ game, rotation: ROTATIONS.srs, level: { pps: 3, mistake: 0, hold: true }, seed });
  const journal = createRunJournal({ id: "master-run", mode: "master", seed, rules: MODERN, handling, name: "" });
  let reached = [];
  while (game.state.level < level) {
    if (game.state.over) throw new Error(`봇이 레벨 ${game.state.level}에서 끝났다`);
    const { held, pressed } = bot.input();
    journal.input(held, pressed);
    game.step({ held, pressed });
    reached = advanceSplits(MASTER.sections, reached, game.state.level, game.state.frame);
  }
  const { state } = game;
  const entry = { ...journal.entry, frame: state.frame, lines: state.stats.lines, fingerprint: runFingerprint(game) };
  return { entry: JSON.parse(JSON.stringify(entry)), reached, state };
};
