import { PUZZLE_CELLS } from "../modes/custom-puzzle.js";
import { GARBAGE } from "../core/pieces.js";
import { t } from "../i18n/index.js";
import { recentDailyKeys } from "../modes/daily-calendar.js";
import { dailyPuzzleInfo, dailyPuzzleLevel, dailyPuzzleTexts, dailyPuzzleTitle } from "../modes/daily-puzzle.js";
import { createDailyPuzzleBoard } from "../render/daily-puzzle-board.js";
import { findTheme, paletteFor } from "../render/themes.js";
import { button } from "./components.js";
import { dropdown } from "./select.js";
import { createDailyPuzzleArchive } from "./daily-puzzle-archive.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";

// 가장 많은 피스 수(홀드 유인 피스 1 + 어려움 6). 가장 넓은 글자로 자리를 잡는다
const LONGEST_PIECES = Array(7).fill("O").join(" · ");

/** 한 자리에 나올 수 있는 문구를 겹쳐, 가장 큰 것만큼의 크기를 갖는다 */
const stack = (tag, className, texts) =>
  el("div", { class: "daily-puzzle-slot" }, ...texts.map(text => el(tag, { class: className, text })));

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   solver: ReturnType<typeof import("../app/solver.js").createSolver>,
 *   progress: ReturnType<typeof import("../storage/daily-puzzle.js").createDailyPuzzleProgress>,
 *   getVisual: () => import("../render/canvas.js").Visual,
 *   onPlay: (day: NonNullable<import("../app/solver.js").DailyResult>) => void,
 * }} options
 */
export const createDailyPuzzleUI = ({ dialog, solver, progress, getVisual, onPlay }) => {
  /** @type {ReturnType<typeof solver.generateDaily> | null} */
  let pending = null;
  /** @type {Map<string, NonNullable<import("../app/solver.js").DailyResult>>} */
  const cache = new Map();

  const cancel = () => {
    pending?.cancel();
    pending = null;
  };
  const fetchDay = async date => {
    const cached = cache.get(date);
    if (cached) return cached;
    cancel();
    const job = solver.generateDaily(date);
    pending = job;
    const day = await job.promise;
    if (pending !== job) return;
    pending = null;
    if (day) cache.set(date, day);
    return day;
  };

  dialog.addEventListener("close", () => {
    if (!dialog.open) cancel();
  });
  const archive = createDailyPuzzleArchive({
    dialog,
    fetchDay,
    progress,
    onPick: key => showDate(key, true),
    onBack: () => showDate(),
  });

  const showDate = (key, fromArchive = false) => {
    cancel();
    const recent = recentDailyKeys();
    let selected = key ?? recent[0];
    const dates = recent.includes(selected) ? recent : [...recent, selected];
    const dateLabel = t(dates.length === recent.length ? "최근 7일" : "날짜");
    const datePicker = dropdown({
      id: "daily-puzzle-date",
      label: dateLabel,
      options: dates.map(date => {
        const label = date === recent[0] ? t("오늘 · {date}", { date }) : date;
        return { value: date, label: progress.solved(date) ? t("{date} · 완료", { date: label }) : label };
      }),
      value: selected,
      onChange: date => {
        selected = date;
        load();
      },
    });
    const title = el("h3", { id: "daily-puzzle-name", text: "—" });
    const detail = el("p", { class: "field-help", id: "daily-puzzle-type", text: "—" });
    const level = el("p", { id: "daily-puzzle-level", class: "field-help", text: "—" });
    const difficulty = el("p", { id: "daily-puzzle-difficulty", class: "field-help", text: "—" });
    const objective = el("p", { id: "daily-puzzle-goal", class: "field-help", text: "—" });
    const pieces = el("p", { id: "daily-puzzle-pieces", class: "num", text: "—" });
    const canvas = /** @type {HTMLCanvasElement} */ (
      el("canvas", { class: "daily-puzzle-board", role: "img", "aria-labelledby": title.id })
    );
    const draw = createDailyPuzzleBoard(canvas);
    const visual = getVisual();
    const theme = findTheme(visual.theme);
    const paint = cells => draw(cells, theme, paletteFor(visual, theme), visual.grid !== "off");
    const status = el("p", { id: "daily-puzzle-status", class: "notice-slot", role: "status" });
    const play = button({
      id: "daily-puzzle-play",
      variant: "primary",
      icon: "play",
      label: t("플레이"),
      disabled: true,
      onClick: () => {
        const day = cache.get(selected);
        if (!day) return;
        dialog.close();
        onPlay(day);
      },
    });
    const texts = dailyPuzzleTexts();
    const levels = [1, 2, 3].map(dailyPuzzleLevel);
    const difficultyText = (planning, execution) => t("판단 {planning} · 조작 {execution}", { planning, execution });
    const piecesLabel = () => el("p", { class: "field-help", text: t("피스 순서") });
    // 생성 중·날짜를 바꿀 때 대화상자 크기가 그대로이게, 가장 긴 문구로 채운 보이지 않는 정보 칸을 겹쳐 둔다.
    // 정보는 두 덩어리(이름·난이도 / 설명·피스)다: 좁은 화면에서는 둘째 덩어리가 판 아래 폭 전체를 쓴다
    const slot = (area, sizer, info) =>
      el(
        "div",
        { class: `daily-puzzle-slot daily-puzzle-${area}` },
        el("div", { class: "daily-puzzle-info is-invisible", "aria-hidden": "true" }, ...sizer),
        el("div", { class: "daily-puzzle-info" }, ...info)
      );
    const head = slot(
      "head",
      [
        stack("h3", "", texts.names),
        stack("p", "field-help", levels),
        stack(
          "p",
          "field-help",
          levels.flatMap(planning => levels.map(execution => difficultyText(planning, execution)))
        ),
      ],
      [title, level, difficulty]
    );
    const rest = slot(
      "rest",
      [
        stack("p", "field-help", texts.types),
        stack("p", "field-help", texts.goals),
        el("div", {}, piecesLabel(), el("p", { class: "num", text: LONGEST_PIECES })),
      ],
      [detail, objective, el("div", {}, piecesLabel(), pieces)]
    );
    const body = el(
      "div",
      { class: "daily-puzzle-body" },
      el("div", { class: "daily-puzzle-picker" }, el("span", { class: "field-label", text: dateLabel }), datePicker),
      el("div", { class: "daily-puzzle-layout daily-puzzle-split" }, canvas, head, rest)
    );
    const openArchive = button({
      id: "daily-puzzle-archive",
      label: t("지난 퍼즐"),
      size: "s",
      onClick: () => {
        cancel();
        archive.open();
      },
    });
    fillDialog(dialog, {
      title: t("오늘의 퍼즐"),
      body,
      notice: status,
      actions: [openArchive, play],
      closeId: "daily-puzzle-close",
    });
    const show = day => {
      const info = dailyPuzzleInfo(day.family, day.goal.kind);
      title.textContent = dailyPuzzleTitle(day.family, day.key, day.cells);
      detail.textContent = info.title;
      level.textContent = dailyPuzzleLevel(day.level);
      difficulty.textContent = difficultyText(levels[day.planning - 1], levels[day.execution - 1]);
      objective.textContent = info.description;
      pieces.textContent = [...day.pieces].join(" · ");
      paint(day.cells.map(value => value * GARBAGE));
      status.textContent = progress.solved(day.key) ? t("이 퍼즐을 풀었어요.") : "";
      play.disabled = false;
    };

    const load = async () => {
      cancel();
      const date = selected;
      const cached = cache.get(date);
      if (cached) {
        show(cached);
        return;
      }
      play.disabled = true;
      title.textContent = detail.textContent = level.textContent = objective.textContent = pieces.textContent = "—";
      paint(new Uint8Array(PUZZLE_CELLS));
      status.textContent = t("퍼즐을 만드는 중이에요…");
      const day = await fetchDay(date);
      if (!dialog.open || !title.isConnected || selected !== date || day === undefined) return;
      if (!day) {
        status.textContent = t("퍼즐을 만들지 못했어요. 창을 닫고 다시 열어 주세요.");
        return;
      }
      show(day);
    };
    if (!dialog.open) dialog.showModal();
    load();
    /** @type {HTMLElement} */ (
      dialog.querySelector(fromArchive ? "#daily-puzzle-play" : "#daily-puzzle-close")
    ).focus();
  };
  return {
    get isOpen() {
      return dialog.open;
    },
    open(key) {
      if (!dialog.open) showDate(key);
    },
  };
};
