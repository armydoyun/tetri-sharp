// 연습 모드: 정해진 자리를 깔아 두고 같은 동작을 반복한다. 중력 없음, 기록 없음.
// 고정할 때마다 성공/시도를 세고 판을 다시 깐다(자유 쌓기는 판이 높아졌을 때만 비운다).
import { HEIGHT, WIDTH } from "../core/board.js";
import { buildDoubleWell, buildPcRound, buildTsd, buildTst, buildWell, clear } from "./puzzle-boards.js";
import { MODERN } from "../rules/presets.js";
import { formatTime } from "./format.js";
import { t } from "../i18n/index.js";
import { elapsed } from "./mode-common.js";

/** 보이는 영역 위쪽 4줄 안에 블록이 있으면 "높다" */
const tooHigh = board => {
  for (let y = HEIGHT - 20; y < HEIGHT - 16; y++)
    for (let x = 0; x < WIDTH; x++) if (board.cells[y * WIDTH + x]) return true;
  return false;
};

export const DRILLS = Object.freeze([
  Object.freeze({
    id: "tsd",
    name: t("T스핀 더블"),
    description: t("좌우가 바뀌는 T스핀 더블 자리에 T를 돌려 넣기"),
    sequence: Object.freeze(["T"]),
    build: (board, rng) => buildTsd(board, rng.int(WIDTH - 2), rng.int(2) === 0),
    success: ev => ev.tspin === "full" && ev.lines === 2,
  }),
  Object.freeze({
    id: "tst",
    name: t("T스핀 트리플"),
    description: t("지붕 아래로 T를 돌려 넣어 세 줄 지우기 · 좌우가 바뀌어요"),
    sequence: Object.freeze(["T"]),
    build: (board, rng) => {
      const right = rng.int(2) === 0;
      buildTst(board, right ? 1 + rng.int(7) : 2 + rng.int(7), right);
    },
    success: ev => ev.tspin === "full" && ev.lines === 3,
  }),
  Object.freeze({
    id: "pc",
    name: t("퍼펙트 클리어 마무리"),
    description: t("아래 두 줄의 구멍을 다음 피스들로 채워 판을 비우기 · 보통 두 개"),
    sequence: null,
    build: (board, rng, state) => {
      state.practice.need = buildPcRound(board, state.queue, rng);
      state.practice.placed = 0;
    },
    // 여러 피스로 한 번의 시도: 판을 비우면 성공, 필요한 수만큼 놓고도 못 비우면 실패
    judge: (ev, p) => {
      if (ev.perfect) return "success";
      p.placed += 1;
      return p.placed >= p.need ? "fail" : "continue";
    },
  }),
  Object.freeze({
    id: "quad",
    name: t("4줄 우물"),
    description: t("한쪽에 비워 둔 우물에 I를 세워 4줄 지우기"),
    sequence: Object.freeze(["I"]),
    build: (board, rng) => buildWell(board, rng.int(2) === 0 ? 0 : WIDTH - 1),
    success: ev => ev.lines === 4,
  }),
  Object.freeze({
    id: "double",
    name: t("2줄 우물"),
    description: t("위치가 바뀌는 두 칸짜리 구멍에 O를 넣어 2줄 지우기"),
    sequence: Object.freeze(["O"]),
    build: (board, rng) => buildDoubleWell(board, rng.int(WIDTH - 1)),
    success: ev => ev.lines === 2,
  }),
  Object.freeze({
    id: "free",
    name: t("자유 쌓기"),
    description: t("중력 없이 천천히 — 판이 높아지면 비워요"),
    sequence: null,
    build: board => clear(board),
    success: null,
  }),
  Object.freeze({
    id: "finesse",
    name: t("피네스 자유 연습"),
    description: t("가장 적은 키 입력으로 놓기 · 더 누르면 실수로 세요"),
    sequence: null,
    build: board => clear(board),
    success: null,
    finesse: true,
  }),
]);

const cache = new Map();

/** 연습 한 종류 → 모드 객체(같은 종류는 같은 객체) */
export const practiceMode = drill => {
  if (cache.has(drill.id)) return cache.get(drill.id);
  const mode = Object.freeze({
    id: `practice-${drill.id}`,
    name: t("연습 · {name}", { name: drill.name }),
    description: drill.description,
    rules: MODERN,
    practice: true,
    finesse: Boolean(drill.finesse),
    hud: Object.freeze(
      drill.success || drill.judge
        ? ["time", "lines", "pieces", "streak"]
        : drill.finesse
          ? ["time", "pieces", "pps", "finesse"]
          : ["time", "lines", "pieces"]
    ),
    ...(drill.sequence ? { sequence: drill.sequence } : {}),
    setup: (state, rng) => {
      state.practice = { tries: 0, success: 0, streak: 0, bestStreak: 0, rng };
      drill.build(state.board, rng, state);
    },
    gravityFor: () => 0,
    onLock: (state, ev, events) => {
      const p = state.practice;
      if (!drill.success && !drill.judge) {
        if (!tooHigh(state.board)) return false;
        clear(state.board);
        events.push({ type: "practice", reset: true });
        return true;
      }
      const verdict = drill.judge ? drill.judge(ev, p) : drill.success(ev) ? "success" : "fail";
      if (verdict === "continue") return false;
      p.tries += 1;
      const ok = verdict === "success";
      if (ok) {
        p.success += 1;
        p.streak += 1;
        p.bestStreak = Math.max(p.streak, p.bestStreak);
      } else {
        p.streak = 0;
      }
      events.push({ type: "practice", success: ok });
      drill.build(state.board, p.rng, state);
      return true;
    },
    check: () => null,
    hudLines: state =>
      drill.success || drill.judge
        ? { label: t("성공"), value: `${state.practice.success} / ${state.practice.tries}` }
        : { label: t("줄"), value: String(state.stats.lines) },
    hudTime: elapsed,
    summary: state => ({
      title: t("연습 끝"),
      metric:
        drill.success || drill.judge
          ? `${state.practice.success} / ${state.practice.tries}`
          : drill.finesse
            ? t("실수 {faults} / {pieces}피스", {
                faults: state.finesse?.faults ?? 0,
                pieces: state.finesse?.judged ?? 0,
              })
            : t("{n}줄", { n: state.stats.lines }),
    }),
    record: Object.freeze({ metric: "frames", order: "asc" }),
    formatRecord: e => formatTime(e.frames),
    isRecordable: () => false,
  });
  cache.set(drill.id, mode);
  return mode;
};

export const findPractice = id => {
  const drill = DRILLS.find(d => `practice-${d.id}` === id);
  return drill ? practiceMode(drill) : null;
};
