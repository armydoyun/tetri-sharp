// 모드 안내 창(js/ui/mode-guide.js)의 글. 줄 수·시간·배점은 모드 코드의 상수를 가져다 문장에 넣는다.
// 새 모드를 더하면 여기에 항목을 더한다: tests/unit/mode-guide.test.mjs가 빠진 모드를 잡는다.
import {
  AMOUNT_FAMILIES,
  DIG_VISIBLE,
  ENDLESS,
  ENDLESS_MAX_LEVEL,
  MARATHON,
  START_LEVELS,
  MASTER,
  MASTER_MAX,
  SURVIVAL,
  SURVIVAL_LEVEL_FRAMES,
  ULTRA,
  masterGrade,
  masterGravity,
  survivalInterval,
} from "../modes/index.js";
import { BURST, BURST_FRAMES, BURST_GAUGE, burstPoints } from "../modes/burst.js";
import { COMBO, COMBO_FREE_PIECES, PC_ROWS, PC_STREAK, TSD, VANISH, WELL } from "../modes/challenges.js";
import { RELAXED } from "../modes/relaxed.js";
import { LINES_PER_LEVEL, MAX_LEVEL } from "../modes/mode-common.js";
import { DAILY_ROTATION } from "../modes/daily.js";
import { recentDailyKeys } from "../modes/daily-calendar.js";
import { dailyPuzzleLevel } from "../modes/daily-puzzle.js";
import { ATTACK, LEVELS, PERFECT_ATTACK, STYLES } from "../modes/versus.js";
import { BADGES_PER_DOUBLE, COUNTS, MAX_BADGES, STRATEGIES } from "../modes/melee.js";
import { MAX_GARBAGE_RISE } from "../modes/garbage.js";
import { EXPEDITION_CHAPTERS, EXPEDITION_STAGES } from "../modes/expedition.js";
import { TIME_SHIFT_STAGES } from "../modes/time-shift.js";
import { PUZZLES } from "../modes/puzzles.js";
import { MAX_PACK_STAGES, MIN_PACK_STAGES } from "../modes/puzzle-pack.js";
import { formatScore } from "../modes/format.js";
import { VANISH_END } from "../render/vanish.js";
import { t } from "../i18n/index.js";

const FPS = 60;

/** 묶음: [id, 이름]. 적은 순서로 보인다 */
export const GUIDE_GROUPS = Object.freeze(
  /** @type {const} */ ([
    ["basic", t("기본")],
    ["challenge", t("도전")],
    ["battle", t("대전")],
    ["learn", t("연습과 퍼즐")],
  ])
);

/**
 * @typedef {string | { how: "BURST" | "TARGET" }} GuideRule
 *   how: 지금 쓰는 조작으로 하는 방법 한 문장(js/app/activation-hint.js)을 넣는 자리
 * @typedef {Object} GuideEntry
 * @property {string} id
 * @property {string} group
 * @property {string} title
 * @property {string} goal
 * @property {string} end
 * @property {string} [record]  기록이 없으면 뺀다
 * @property {GuideRule[]} [rules]
 */

const list = values => values.join("·");
const amounts = family => list(AMOUNT_FAMILIES[family].map(mode => mode.goal));
/** 중력이 바로 20G가 되는 첫 레벨 */
const master20g = () => Array.from({ length: MASTER_MAX + 1 }, (_, i) => i).find(level => masterGravity(level) >= 20);

const levelUp = () =>
  t("{n}줄마다 레벨이 올라 빨라져요. 가장 높은 레벨은 {max}예요.", { n: LINES_PER_LEVEL, max: MAX_LEVEL });
const startLevel = () =>
  t("시작 레벨({levels})을 골라요. 지운 줄이 따라잡을 때까지 그 레벨이에요. 랭크·모드 업적은 레벨 1만 줘요.", {
    levels: list(START_LEVELS),
  });
const clearLinesEnd = n => t("{n}줄을 지우면 완료, 막히면 끝나요.", { n });
const timeRecord = () => t("걸린 시간. 완료한 판만 남아요.");
const blockedEnd = () => t("막히면 끝나요.");
const noSpeedUp = () => t("속도는 고른 규칙 그대로예요. 빨라지지 않아요.");
const puzzleEnd = () => t("목표를 이루면 성공, 피스를 다 쓰고도 못 이루면 실패예요.");
const firstMoveHint = () => t("막히면 '첫 수 보기'로 도움을 받을 수 있어요.");

/** @returns {GuideEntry[]} */
export const guideEntries = () => [
  // ---- 기본 ----
  {
    id: "sprint",
    group: "basic",
    title: t("스프린트"),
    goal: t("고른 줄 수({amounts}줄)를 가장 빨리 지워요.", { amounts: amounts("sprint") }),
    end: t("고른 줄 수를 다 지우면 완료, 막히면 끝나요."),
    record: timeRecord(),
    rules: [t("고른 줄 수의 4분의 1마다 구간 시간을 최고 기록과 비교해요.")],
  },
  {
    id: "marathon",
    group: "basic",
    title: MARATHON.name,
    goal: t("{n}줄을 지우며 점수를 높여요.", { n: MARATHON.goal }),
    end: clearLinesEnd(MARATHON.goal),
    record: t("점수"),
    rules: [levelUp(), startLevel()],
  },
  {
    id: "ultra",
    group: "basic",
    title: ULTRA.name,
    goal: t("{n}분 동안 점수를 가장 많이 내요.", { n: Number(ULTRA.timeLimit) / (60 * FPS) }),
    end: t("{n}분이 지나면 끝나요. 그 전에 막혀도 끝나요.", { n: Number(ULTRA.timeLimit) / (60 * FPS) }),
    record: t("점수"),
  },
  {
    id: "master",
    group: "basic",
    title: MASTER.name,
    goal: t("레벨 {max}까지 올라가요.", { max: MASTER_MAX }),
    end: t("레벨 {max}에 닿으면 완료, 막히면 끝나요.", { max: MASTER_MAX }),
    record: t("도달한 레벨. 등급은 {low}에서 {high}, {dan}, {top} 순으로 올라요.", {
      low: masterGrade(0),
      high: masterGrade(800),
      dan: masterGrade(900),
      top: masterGrade(MASTER_MAX),
    }),
    rules: [
      t("피스를 놓으면 레벨이 1 올라요. 줄을 지우면 지운 줄 수만큼 올라요."),
      t("레벨 99, 199처럼 100 직전과 {n}에서는 줄을 지워야 넘어가요.", { n: MASTER_MAX - 1 }),
      t("레벨 {n}부터 블록이 바로 바닥에 닿아요(20G).", { n: master20g() }),
      t("100레벨마다 구간 시간을 최고 구간과 비교해요."),
    ],
  },
  {
    id: "dig",
    group: "basic",
    title: t("파내기"),
    goal: t("바닥에 깔린 쓰레기 줄({amounts}줄 중 고른 만큼)을 가장 빨리 파내요.", { amounts: amounts("dig") }),
    end: t("쓰레기 줄을 모두 없애면 완료, 막히면 끝나요."),
    record: timeRecord(),
    rules: [
      t("쓰레기 줄에는 빈칸이 하나씩 있어요."),
      t("판에는 한 번에 {n}줄까지 깔리고, 남은 줄은 파낸 만큼 올라와요.", { n: DIG_VISIBLE }),
    ],
  },
  {
    id: "survival",
    group: "basic",
    title: SURVIVAL.name,
    goal: t("올라오는 쓰레기 줄을 막으며 오래 버텨요."),
    end: blockedEnd(),
    record: t("버틴 시간"),
    rules: [
      t("처음에는 {first}초마다 한 줄이 대기해요. {level}초마다 간격이 줄어 가장 짧으면 {min}초예요.", {
        first: survivalInterval(1) / FPS,
        level: SURVIVAL_LEVEL_FRAMES / FPS,
        min: survivalInterval(MAX_LEVEL) / FPS,
      }),
      t("줄을 지우면 대기한 줄을 그만큼 막아요. T-spin(Mini 제외)은 두 배로 막아요."),
      t("줄을 못 지우고 고정하면 대기한 줄이 올라와요. 한 번에 최대 {n}줄이에요.", { n: MAX_GARBAGE_RISE }),
    ],
  },
  {
    id: "endless",
    group: "basic",
    title: ENDLESS.name,
    goal: t("막힐 때까지 줄을 많이 지워요."),
    end: blockedEnd(),
    record: t("지운 줄 수"),
    rules: [
      t("{n}줄마다 빨라지고, 레벨 {max}에서 가장 빨라요.", { n: LINES_PER_LEVEL, max: ENDLESS_MAX_LEVEL }),
      startLevel(),
      t("규칙 편집의 시험 플레이도 이 방식이에요. 시험 플레이는 기록이 남지 않아요."),
    ],
  },
  {
    id: "relaxed",
    group: "basic",
    title: RELAXED.name,
    goal: t("서두르지 않고 원하는 만큼 줄을 지워요."),
    end: t("끝나지 않아요. 막히면 판만 비우고 계속해요."),
    rules: [
      noSpeedUp(),
      t("판은 저장돼서 다음에 이어 해요. 다시 시작하면 지워져요."),
      t("기록과 리플레이는 남지 않아요."),
    ],
  },
  // ---- 도전 ----
  {
    id: "burst",
    group: "challenge",
    title: BURST.name,
    goal: t("{n}줄을 지우며 점수를 내요. 시간을 멈추고 줄을 모아 한 번에 지우면 점수가 커요.", { n: BURST.goal }),
    end: clearLinesEnd(BURST.goal),
    record: t("점수"),
    rules: [
      t("{n}줄을 지우면 게이지가 차서 발동할 수 있어요.", { n: BURST_GAUGE }),
      { how: "BURST" },
      t("발동하면 {s}초 동안 블록이 저절로 내려오지 않아요. 내리기와 고정은 그대로예요.", { s: BURST_FRAMES / FPS }),
      t("가득 찬 줄은 바닥에 모였다가 시간이 끝나거나 막히면 한꺼번에 지워져요."),
      t("모은 줄의 점수는 {list}이고, 여기에 레벨을 곱해요.", {
        list: [4, 8, 12].map(n => t("{n}줄 {p}점", { n, p: formatScore(burstPoints(n, 1)) })).join(", "),
      }),
      t("발동 중에는 게이지가 차지 않고 T-spin 점수가 없어요. 콤보와 백투백은 그대로 남아요."),
      levelUp(),
    ],
  },
  {
    id: "combo",
    group: "challenge",
    title: COMBO.name,
    goal: t("가운데 {n}칸 우물에서 콤보를 길게 이어요.", { n: WELL[1] - WELL[0] + 1 }),
    end: t("콤보가 끊기거나 막히면 끝나요."),
    record: t("이은 콤보 수"),
    rules: [
      t("첫 줄은 {n}번째 피스까지만 지우면 돼요. 그 뒤로는 피스마다 지워야 해요.", { n: COMBO_FREE_PIECES + 1 }),
      noSpeedUp(),
    ],
  },
  {
    id: "tsd",
    group: "challenge",
    title: TSD.name,
    goal: t("T-spin 더블을 많이 만들어요."),
    end: t("T-spin 더블이 아닌 줄 삭제가 나오거나 막히면 끝나요."),
    record: t("T-spin 더블 횟수"),
    rules: [
      t("Mini는 T-spin 더블로 치지 않아요. 줄을 안 지우는 배치는 괜찮아요."),
      t("T-spin이 없는 규칙을 골랐으면 모던 규칙으로 해요."),
      noSpeedUp(),
    ],
  },
  {
    id: "pcstreak",
    group: "challenge",
    title: PC_STREAK.name,
    goal: t("판을 완전히 비우는 일을 이어 가요."),
    end: t("블록이 점선을 넘거나 막히면 끝나요."),
    record: t("퍼펙트 클리어 횟수"),
    rules: [
      t("아래 {n}줄 안에서 비워요. 줄을 지우면 남은 높이가 줄고, 판을 비우면 다시 {n}줄이 돼요.", { n: PC_ROWS }),
      noSpeedUp(),
    ],
  },
  {
    id: "vanish",
    group: "challenge",
    title: VANISH.name,
    goal: t("놓은 블록이 안 보이는 판에서 줄을 많이 지워요."),
    end: blockedEnd(),
    record: t("지운 줄 수"),
    rules: [t("고정한 블록은 {s}초 뒤 안 보여요. 판에는 남아 있어요.", { s: VANISH_END / FPS }), levelUp()],
  },
  {
    id: "daily",
    group: "challenge",
    title: t("오늘의 도전"),
    goal: t("그날 정해진 모드를 누구나 같은 블록 순서로 해요."),
    end: t("그날 모드의 끝나는 조건과 같아요."),
    record: t("그날 모드의 기록을 날짜마다 따로 남겨요."),
    rules: [
      t("모드는 날마다 {list} 순서로 바뀌어요.", { list: DAILY_ROTATION.map(mode => mode.name).join(", ") }),
      t("규칙은 늘 모던이에요. 최근 {n}일의 도전을 고를 수 있어요.", { n: recentDailyKeys().length }),
      t("결과 코드나 링크를 주고받아 겨룰 수 있어요."),
    ],
  },
  // ---- 대전 ----
  {
    id: "versus",
    group: "battle",
    title: t("CPU 대전 1:1"),
    goal: t("줄을 지워 CPU에게 쓰레기 줄을 보내고 CPU보다 오래 버텨요."),
    end: t("먼저 막히는 쪽이 져요."),
    record: t("난이도와 성향마다 승패"),
    rules: [
      t("보내는 줄: 2줄 {double}, 3줄 {triple}, 4줄 {quad}, T-spin 더블 {tsd}, T-spin 트리플 {tst}.", {
        double: ATTACK.none[2],
        triple: ATTACK.none[3],
        quad: ATTACK.none[4],
        tsd: ATTACK.full[2],
        tst: ATTACK.full[3],
      }),
      t("콤보와 백투백은 더 보내고, 퍼펙트 클리어는 {n}줄을 더 보내요.", { n: PERFECT_ATTACK }),
      t("내 공격은 받을 쓰레기를 먼저 없애요. 줄을 못 지우고 고정하면 남은 쓰레기가 올라와요(최대 {n}줄).", {
        n: MAX_GARBAGE_RISE,
      }),
      t("CPU 난이도는 {n}단계이고 성향은 {styles} 중에서 골라요.", {
        n: LEVELS.length,
        styles: STYLES.map(style => style.name).join(", "),
      }),
    ],
  },
  {
    id: "melee",
    group: "battle",
    title: t("생존전"),
    goal: t("CPU {a}명 또는 {b}명을 상대로 마지막까지 남아요.", { a: COUNTS[0], b: COUNTS[1] }),
    end: t("혼자 남으면 승리, 내가 막히면 순위가 정해지고 끝나요."),
    record: t("상대 수와 난이도마다 최고 순위, 판 수, 최다 KO"),
    rules: [
      t("공격과 막기는 1:1 대전과 같고, 대상 한 명에게 보내요."),
      t("내 쓰레기를 마지막으로 받은 상대가 막히면 KO예요. KO마다 배지가 늘고 공격이 {p}% 세져요(배지 최대 {n}개).", {
        p: 100 / BADGES_PER_DOUBLE,
        n: MAX_BADGES,
      }),
      { how: "TARGET" },
      t("대상 방식은 {list} 순서로 바뀌어요.", { list: STRATEGIES.map(s => s.name).join(", ") }),
    ],
  },
  // ---- 연습과 퍼즐 ----
  {
    id: "practice",
    group: "learn",
    title: t("연습"),
    goal: t("자리와 조작을 반복해서 익혀요."),
    end: t("단계 연습은 목표를 이루면 끝나요. 자리 연습과 자유 연습은 끝이 없어요."),
    record: t("기록은 없고 끝낸 단계만 표시해요."),
    rules: [
      t("중력이 없어요. 소프트 드롭으로 내려 넣어요."),
      t("자리 연습과 자유 연습은 방금 놓은 피스를 되돌릴 수 있어요."),
      t("파내기와 빌드 연습에는 힌트가 있어요."),
    ],
  },
  {
    id: "puzzle",
    group: "learn",
    title: t("퍼즐·퍼즐 팩"),
    goal: t("정해진 판과 피스로 목표를 이뤄요. 기본 퍼즐은 {n}단계예요.", { n: PUZZLES.length }),
    end: puzzleEnd(),
    record: t("깬 단계를 표시해요. 퍼즐 팩은 팩마다 진행을 남겨요."),
    rules: [
      t("중력이 없어요. 만든 퍼즐은 만든 사람이 고른 중력을 써요."),
      firstMoveHint(),
      t("퍼즐 팩은 퍼즐 {min}~{max}개를 묶어 링크로 나눠요.", { min: MIN_PACK_STAGES, max: MAX_PACK_STAGES }),
    ],
  },
  {
    id: "daily-puzzle",
    group: "learn",
    title: t("오늘의 퍼즐"),
    goal: t("날짜마다 새 퍼즐 하나를 풀어요."),
    end: puzzleEnd(),
    record: t("푼 날짜를 표시해요. 시간은 겨루지 않아요."),
    rules: [
      t("난이도는 {list} 세 가지예요. 지난 퍼즐도 풀 수 있어요.", {
        list: [1, 2, 3].map(dailyPuzzleLevel).join(", "),
      }),
      firstMoveHint(),
    ],
  },
  {
    id: "expedition",
    group: "learn",
    title: t("규칙 원정"),
    goal: t("규칙이 바뀌는 {n}단계를 차례로 깨요.", { n: EXPEDITION_STAGES.length }),
    end: t("단계의 목표를 이루면 성공, 막히거나 정해진 피스를 다 쓰면 실패예요."),
    record: t("완료와 추가 목표 달성을 표시해요."),
    rules: [
      t("앞 단계를 깨야 다음 단계가 열려요."),
      t("세 장으로 나뉘어요: {list}.", { list: EXPEDITION_CHAPTERS.join(", ") }),
      t("단계마다 홀드, 회전 방식, 속도가 달라요."),
    ],
  },
  {
    id: "time-shift",
    group: "learn",
    title: t("시간차"),
    goal: t("같은 판을 두 번 플레이해, 과거의 내 블록과 함께 목표를 이뤄요."),
    end: t("두 번째 플레이에서 목표를 이루면 성공이에요. 수를 다 쓰거나 과거 블록이 못 들어오면 실패예요."),
    record: t("깬 단계를 표시해요(모두 {n}단계).", { n: TIME_SHIFT_STAGES.length }),
    rules: [
      t("첫 번째 플레이의 수를 기록하고 판을 되감아요."),
      t("두 번째 플레이에서는 블록을 놓을 때마다 과거 블록이 같은 열과 방향으로 떨어져요."),
      t("홀드와 중력이 없어요. 기록한 수는 친구에게 도전 코드로 보낼 수 있어요."),
    ],
  },
];

/** 안내에 있는 항목 */
const GUIDE_IDS = new Set(guideEntries().map(entry => entry.id));

/**
 * 이 판의 모드를 설명하는 항목. 안내에 없는 모드면 null(새 모드를 더하고 항목을 빠뜨린 것이다).
 * @param {any} mode
 * @returns {string | null}
 */
export const guideIdOf = mode => {
  const id =
    mode.id === "rules-trial"
      ? "endless" // 규칙 편집의 시험 플레이는 무한 모드로 한다
      : mode.daily
        ? "daily"
        : mode.dailyPuzzle
          ? "daily-puzzle"
          : mode.timeShift
            ? "time-shift"
            : mode.expedition != null
              ? "expedition"
              : mode.puzzle
                ? "puzzle"
                : mode.versus
                  ? "versus"
                  : mode.melee
                    ? "melee"
                    : mode.practice
                      ? "practice"
                      : (mode.family ?? mode.id);
  return GUIDE_IDS.has(id) ? id : null;
};
