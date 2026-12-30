// 결과 모델 + 끝난 판 + 화면 설정 → 결과 이미지(PNG 파일). 저장·공유 버튼은 ui/results.js, 그리기는 render/result-image.js.
// 기기 안에서만 만든다(글꼴은 시스템 글꼴).
import { formatDate } from "../modes/format.js";
import { t } from "../i18n/index.js";
import { IMAGE_HEIGHT, IMAGE_WIDTH, drawResultImage } from "../render/result-image.js";
import { findTheme, paletteFor } from "../render/themes.js";

/** 그림에 넣는 통계 칸 수 */
const MAX_STATS = 6;

/** 먼저 보이는 수치에, "자세히"의 값이 있는 줄을 모자란 만큼 더한다 */
const imageStats = model => {
  const shown = new Set(model.stats.map(([name]) => name));
  // 큰 수치로 이미 보인 값(대전의 시간)은 다시 넣지 않는다
  const more = model.moreStats.filter(([name, value]) => !shown.has(name) && value !== "—" && value !== model.metric);
  return [...model.stats, ...more].slice(0, Math.max(MAX_STATS, model.stats.length));
};

/**
 * @param {{ model: any, board: { cells: Uint8Array, width: number, height: number }, visual: any, date: Date }} run
 * @returns {import("../render/result-image.js").ResultCard} fonts는 비어 있다(resultImageFile이 화면에서 읽는다)
 */
export const resultCard = ({ model, board, visual, date }) => {
  const theme = findTheme(visual.theme);
  return {
    game: "Tetri#",
    date: formatDate(date.toISOString()),
    mode: model.modeLine,
    title: model.title,
    metric: model.metric,
    badge: model.newBest ? t("새 기록") : "",
    detail: model.detail,
    // 시간차의 첫 플레이 뒤 안내는 판정이 끝나며 바뀌는 화면용 문구다
    note: model.rewind ? "" : model.note,
    stats: imageStats(model),
    board,
    theme,
    palette: paletteFor(visual, theme),
    pattern: visual.pattern === "on",
    fonts: { ui: "sans-serif", num: "monospace" },
  };
};

const two = n => String(n).padStart(2, "0");
export const imageName = date =>
  `tetrisharp-${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}.png`;

/**
 * 누른 그 자리에서 파일까지 만든다(toBlob처럼 기다리면 공유창을 열 "사용자 동작"이 끝날 수 있다).
 * @param {Parameters<typeof resultCard>[0]} run
 */
export const resultImageFile = run => {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const css = getComputedStyle(document.documentElement);
  const font = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const card = resultCard(run);
  card.fonts = { ui: font("--font-ui", card.fonts.ui), num: font("--font-num", card.fonts.num) };
  drawResultImage(/** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d")), card);
  const data = atob(canvas.toDataURL("image/png").split(",")[1]);
  const bytes = Uint8Array.from(data, c => c.charCodeAt(0));
  return new File([bytes], imageName(run.date), { type: "image/png" });
};
