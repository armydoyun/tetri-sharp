// 판 상태의 단일 소유자. 화면 흐름(run.js)·루프(loop.js)·입력(system-input.js)·main.js가 함께 읽고 쓰며,
// 리플레이 재생기(replay-player.js)와 장면 연습(scene-practice.js)에도 이 객체를 넘긴다.
// 설정·규칙 선택처럼 판보다 오래 사는 값은 여기 두지 않는다. 화면(body[data-screen])을 바꾸는 일은 run.js의 setScreen만 한다.

/**
 * @typedef {ReturnType<typeof import("../core/engine.js").createGame>} Game
 * @typedef {ReturnType<typeof import("../replay/replay.js").createRecorder>} Recorder
 * @typedef {ReturnType<typeof import("../ai/bot.js").createBot>} Bot
 */

/**
 * @param {{ mode: any, rules: any, isRestoring: () => boolean }} options
 */
export const createSession = ({ mode, rules, isRestoring }) => ({
  /** @type {"menu" | "countdown" | "play" | "paused" | "results" | "replay"} */
  screen: "menu",
  mode,
  /** 이번 판에 쓰는 규칙(게임 중에 Custom을 고쳐도 이번 판 기록은 시작할 때 규칙으로 남는다) */
  rules,
  runPlayerName: "",
  /** @type {Game | null} */
  game: null,
  /** @type {null | { target: any, player: any }} 그 기록과 달리기 */
  race: null,
  /** @type {null | { cpu: Game, bot: Bot, recorder: Recorder }} CPU 대전의 상대 */
  versus: null,
  /**
   * @type {null | { match: ReturnType<typeof import("../modes/melee.js").createMelee>, recorders: Recorder[],
   *   record: (index: number, input: { held: number, pressed: number }) => void }} 생존전의 상대들
   */
  melee: null,
  /** @type {Recorder | null} */
  recorder: null,
  /** 방금 끝난 판의 리플레이 */
  lastReplay: null,
  countdown: 0,
  /** 게임 시작 "GO" 표시 남은 시간 */
  goTimer: 0,
  /** 아직 돌리지 않은 프레임 시간(ms)과 마지막 루프 시각 */
  acc: 0,
  last: performance.now(),
  /** 이번 판의 구간 기록(프레임)과 비교할 최고 기록의 구간 */
  splits: [],
  resultPbSplits: /** @type {number[] | undefined} */ (undefined),
  pbSplits: /** @type {number[] | undefined} */ (undefined),
  /** @type {ReturnType<typeof import("../modes/finesse.js").createFinesseTracker> | null} 이번 판의 피네스 판정 */
  finesse: null,
  firstSprint: false,
  finishedSprintHere: false,
  failedPuzzleMove: null,
  reviewPractice: false,
  /** @type {"play" | "countdown"} */
  pausedFrom: "play",
  /** @type {null | "restart" | "record" | "menu"} 지금 묻고 있는 것. record: 시간차 두 번째 플레이에서 첫 번째 플레이로 */
  confirming: null,
  confirmWasPaused: false,
  /** 판을 시작할 때 눌려 있던 패드 버튼(뗄 때까지 조작으로 받지 않는다) */
  padIgnored: 0,
  /** @type {{ cancel: () => void } | null} 시간차 되감기 전 판정(풀이 Worker) */
  recordCheckJob: null,
  /** 이어서 하기에서 다시 돌린 걸음 수 */
  restoredSteps: 0,
  /** 이어서 하기로 판을 되살리는 중 */
  get restoring() {
    return isRestoring();
  },
  /** 쌓인 프레임 시간을 비운다(화면이 바뀐 뒤 밀린 프레임을 한꺼번에 돌리지 않게) */
  resetClock() {
    this.acc = 0;
  },
});
