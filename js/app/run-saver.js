// 이어서 하기: 진행 중인 판을 입력 기록(journal)으로 이 기기에 저장하고, 다음에 그 기록을 다시 돌려 같은 자리로 되살린다.
//  - 기록·저장·지우기, 다른 창에서 저장된 판이 바뀌었는지 확인, 새 판이 저장된 판을 지울 때 묻기
//  - 첫 화면 "이어서 하기" 단추와 되살리는 절차(되살리는 중 표시 → 기록 다시 돌리기 → 체크포인트 대조 → 실패하면 알림)
// 판을 시작하고 한 프레임 진행하는 일은 게임 쪽(main.js)이 hooks로 맡는다 — 이 모듈은 게임 규칙을 모른다.
import { createRelaxedBoards } from "../storage/relaxed-board.js";
import { createRunJournal, readSuspendedRun, replayRunJournal, SUSPENDED_RUN_KEY } from "../storage/suspended-run.js";
import { sanitizeSettings } from "../storage/settings.js";
import { decodePuzzle } from "../modes/custom-puzzle.js";
import { customPuzzleMode } from "../modes/custom-puzzle-mode.js";
import { packStageMode } from "../modes/puzzle-pack.js";
import {
  TIME_SHIFT_ID,
  findTimeShiftStage,
  timeShiftDemo,
  timeShiftMode,
  validTimeShiftMoves,
} from "../modes/time-shift.js";
import { dailyPuzzleMode } from "../modes/daily-puzzle.js";
import { formatTime } from "../modes/format.js";
import { t } from "../i18n/index.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");

/**
 * @param {{
 *   store: ReturnType<typeof import("../storage/store.js").createStore>,
 *   findMode: (id: string) => any,
 *   lessons: ReadonlyArray<ReadonlyArray<any>>,
 *   ask: (options: any) => Promise<boolean>,
 *   saveInterval: number,
 *   live: {
 *     journalInfo: () => { mode: any, rules: any, handling: any, name: string, resultPbSplits: any, pbSplits: any },
 *     game: () => any,
 *     sceneEnded: () => boolean,
 *     fingerprint: () => string,
 *     paused: () => boolean,
 *   },
 *   hooks: {
 *     canRestore: () => boolean,
 *     prepare: (entry: any, mode: any, handling: any) => void,
 *     applyAction: (kind: string, value: any) => void,
 *     applyInput: (held: number, pressed: number) => void,
 *     adopted: (mode: any) => void,
 *     failed: () => void,
 *     unavailable: () => void,
 *     restored: () => void,
 *   },
 * }} deps
 */
export const createRunSaver = ({ store, findMode, lessons, ask, saveInterval, live, hooks }) => {
  let journal = null;
  let practice = false;
  /** 이 창이 마지막으로 저장한(또는 시작할 때 본) 저장된 판의 id — 다른 창이 바꿨는지 가린다 */
  let savedRunId = null;
  let lastSavedStep = -1;
  let restoring = false;
  /** 느긋한 무한의 판(이어서 하기 칸과 따로) */
  const boards = createRelaxedBoards(store);
  /** 지금 두는 느긋한 무한 판. stamp: 마지막으로 읽거나 쓴 저장 id(다른 창이 바꿨는지 가린다) */
  let board = /** @type {null | { seed: number, stamp: string | null, frame: number }} */ (null);
  const button = /** @type {HTMLButtonElement} */ ($("continue-run"));

  const savedRun = () => readSuspendedRun(store.get(SUSPENDED_RUN_KEY, null));

  /** 저장된 판의 모드(연습 단계·만든 퍼즐 포함). 지금 버전에 없는 모드면 null */
  const runMode = entry => {
    if (entry.mode.startsWith("time-shift-")) {
      const version = entry.timeShiftVersion;
      if (!Number.isInteger(version)) return null;
      const stage = findTimeShiftStage(entry.mode, version);
      if (!stage) return null;
      const source = entry.timeShiftSource;
      if (!["official", "friend", "demo"].includes(source)) return null;
      if (source !== "official") {
        if (entry.timeShiftBoundary !== undefined || !validTimeShiftMoves(entry.timeShiftPast, stage)) return null;
        if (source === "demo") return stage.id === TIME_SHIFT_ID ? timeShiftDemo() : null;
        return timeShiftMode(entry.timeShiftPast, stage, "friend");
      }
      if (entry.timeShiftBoundary !== undefined) {
        if (entry.timeShiftBoundary !== "rewind" || entry.timeShiftPast !== null) return null;
      }
      if (entry.timeShiftPast === null) return timeShiftMode(null, stage);
      return validTimeShiftMoves(entry.timeShiftPast, stage) ? timeShiftMode(entry.timeShiftPast, stage) : null;
    }
    if (entry.mode === "custom-puzzle") {
      if (entry.packStage) {
        const stage = packStageMode(entry.packStage.code, entry.packStage.index);
        return stage?.puzzleCode === entry.puzzle ? stage : null;
      }
      if (entry.dailyPuzzle) return dailyPuzzleMode(entry.puzzle, entry.dailyPuzzle);
      const puzzle = decodePuzzle(entry.puzzle);
      return puzzle
        ? { ...customPuzzleMode(puzzle), puzzleCode: entry.puzzle, trialCode: entry.trial ? entry.puzzle : null }
        : null;
    }
    const found = lessons.flat().find(item => item.id === entry.mode) ?? findMode(entry.mode);
    return found.id === entry.mode ? found : null;
  };

  /** 첫 화면 "이어서 하기" 단추: 저장된 판이 있으면 모드·시간·줄 수와 함께 보인다 */
  const renderContinue = () => {
    const raw = store.get(SUSPENDED_RUN_KEY, null);
    const entry = readSuspendedRun(raw);
    const m = entry && runMode(entry);
    button.hidden = !m;
    if (!m && typeof raw?.mode === "string" && raw.mode.startsWith("time-shift-")) hooks.unavailable();
    if (m)
      $("continue-run-info").textContent = t("{mode} · {time} · {lines}줄", {
        mode: m.name,
        time: formatTime(entry.frame),
        lines: entry.lines,
      });
  };

  /** 새 판의 기록을 시작한다(되살리는 중에는 기록을 이어 쓰므로 하지 않는다) */
  const begin = (seed, target, scene = null) => {
    if (restoring) return;
    practice = false;
    board = null;
    if (live.journalInfo().mode.persistentBoard) {
      journal = null;
      board = { seed, stamp: boards.load()?.id ?? null, frame: -Infinity };
      return;
    }
    savedRunId = savedRun()?.id ?? null;
    lastSavedStep = -1;
    const { mode, rules, handling, name, resultPbSplits, pbSplits } = live.journalInfo();
    journal = createRunJournal({
      id: newId(),
      mode: mode.id,
      seed,
      rules,
      handling,
      name,
      target,
      puzzle: mode.puzzleCode,
      dailyPuzzle: mode.dailyPuzzle,
      packStage: mode.packStage,
      ...(mode.timeShift
        ? {
            timeShiftVersion: mode.timeShift.version,
            timeShiftPast: mode.past,
            timeShiftSource: mode.timeShiftSource,
          }
        : {}),
      trial: Boolean(mode.trialCode),
      scene,
      resultPbSplits,
      pbSplits,
    });
  };

  /** 지금 판을 저장한다. force가 아니면 마지막 저장 뒤 saveInterval 걸음이 지났을 때만 */
  const status = text => {
    if (live.paused()) $("resume-save-status").textContent = text;
  };

  const saveBoard = force => {
    const game = live.game();
    if (!game) return;
    const { frame } = game.state;
    if (!force && frame - board.frame < saveInterval) return;
    board.frame = frame;
    if ((boards.load()?.id ?? null) !== board.stamp) return status(t("다른 창에서 저장된 판이 바뀌었어요."));
    const id = newId();
    if (boards.save({ id, seed: board.seed, rules: live.journalInfo().rules, snapshot: game.snapshot() })) {
      board.stamp = id;
      status(t("창을 닫아도 이 판은 이 기기에 남아요."));
    } else status(t("저장 공간을 확인해 주세요. 이번 진행을 저장하지 못했어요."));
  };

  const save = (force = true) => {
    if (board) return saveBoard(force);
    const game = live.game();
    const rewind = game?.state.over === "rewind" && game.state.timeShift;
    if (practice || restoring || !journal || !game || (game.state.over && !rewind) || live.sceneEnded()) return;
    const entry = journal.entry;
    if (!force && entry.steps - lastSavedStep < saveInterval) return;
    const current = savedRun();
    if ((current?.id ?? null) !== savedRunId) {
      lastSavedStep = entry.steps;
      status(t("다른 창에서 저장된 판이 바뀌었어요."));
      return;
    }
    const snapshot = {
      ...entry,
      ...(rewind ? { timeShiftBoundary: "rewind" } : {}),
      frame: game.state.frame,
      lines: game.state.stats.lines,
      fingerprint: live.fingerprint(),
    };
    if (store.set(SUSPENDED_RUN_KEY, snapshot)) {
      savedRunId = entry.id;
      lastSavedStep = entry.steps;
      status(t("창을 닫아도 이 판은 이 기기에 남아요."));
    } else {
      // 재시도 간격을 유지하고, 일시정지·창 닫기 때는 다시 시도한다.
      lastSavedStep = entry.steps;
      status(t("저장 공간을 확인해 주세요. 이번 진행을 저장하지 못했어요."));
    }
  };

  /** 이 판의 기록을 버린다(끝났거나 다른 판으로 넘어갔다). 저장된 판이 이 판이면 지운다 */
  const clear = () => {
    board = null;
    if (!practice && journal && savedRun()?.id === journal.entry.id) store.set(SUSPENDED_RUN_KEY, null);
    journal = null;
  };

  /** 이어서 할 판이 저장돼 있는데 다른 판을 시작하려 하는가(그러면 먼저 묻는다) */
  const replacesSaved = () => {
    const current = savedRun();
    return Boolean(current) && !(journal && current.id === savedRunId);
  };

  /** 저장된 판을 버릴지 앱 안의 확인 대화상자로 묻고, 그러자고 하면 then을 부른다 */
  const confirmReplace = then =>
    ask({
      title: t("저장된 판을 지울까요?"),
      message: t("이어서 할 수 있게 저장해 둔 판이 있어요. 새 판을 시작하면 그 판은 지워져요."),
      okLabel: t("지우고 새 판 시작"),
      okIcon: "play",
    }).then(ok => {
      if (ok) then();
    });

  /** 저장된 판을 되살린다: 같은 시드·규칙으로 시작해 기록한 입력을 다시 돌리고, 체크포인트가 맞으면 이어 간다 */
  const restore = async () => {
    if (!hooks.canRestore() || restoring) return;
    const entry = savedRun();
    const m = entry && runMode(entry);
    if (!m) return;
    const handling = sanitizeSettings({ handling: entry.handling }).handling;
    restoring = true;
    document.body.inert = true;
    let success = false;
    try {
      hooks.prepare(entry, m, handling);
      await replayRunJournal(entry, { applyAction: hooks.applyAction, applyInput: hooks.applyInput });
      if (
        savedRun()?.id !== entry.id ||
        live.fingerprint() !== entry.fingerprint ||
        live.game().state.over !== (entry.timeShiftBoundary ?? null)
      )
        throw new Error("checkpoint");
      hooks.adopted(m);
      savedRunId = entry.id;
      practice = false;
      journal = createRunJournal(null, {
        ...entry,
        id: newId(),
        ...(m.timeShift ? { timeShiftVersion: m.timeShift.version, timeShiftPast: m.past } : {}),
      });
      lastSavedStep = -1;
      success = true;
    } catch {
      hooks.failed();
    } finally {
      document.body.inert = false;
      restoring = false;
    }
    if (success) hooks.restored();
  };

  button.addEventListener("click", restore);

  return {
    /** 첫 화면의 "이어서 하기" 단추(포커스를 둘 때) */
    button,
    /** 지금 판의 기록(입력·동작을 덧붙인다). 기록하지 않는 판이면 null */
    get journal() {
      return journal;
    },
    /** 저장된 판을 되살리는 중 */
    get restoring() {
      return restoring;
    },
    renderContinue,
    /** 저장해 둔 느긋한 무한의 판(없으면 null) */
    savedBoard: boards.load,
    /** 그 판을 버린다(새 판으로 다시 시작) */
    discardBoard() {
      board = null;
      boards.discard();
    },
    begin,
    beginPractice(entry) {
      board = null;
      practice = true;
      journal = createRunJournal(null, entry);
    },
    save,
    clear,
    replacesSaved,
    confirmReplace,
  };
};
