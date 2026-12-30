// 기록 추이 선 그래프(SVG). 위쪽이 늘 좋은 기록이다. 판이 0·1개여도 자리 크기가 같다.
import { formatDate } from "../modes/format.js";
import { TREND_LIMIT } from "../storage/trend.js";
import { el } from "./dom.js";
import { t } from "../i18n/index.js";

const WIDTH = 100;
const HEIGHT = 40;
const PAD = 4;

/**
 * 그래프 좌표(viewBox 100×40). 왼쪽이 오래된 판, 좋은 값일수록 위(y가 작다).
 * @param {number[]} values
 * @param {"asc" | "desc"} order  asc = 작을수록 좋다
 * @returns {[number, number][]}
 */
export const trendPoints = (values, order) => {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  return values.map((value, i) => {
    const x = values.length > 1 ? PAD / 2 + (i / (values.length - 1)) * (WIDTH - PAD) : WIDTH / 2;
    const ratio = span ? (value - min) / span : 0.5;
    const down = order === "asc" ? ratio : 1 - ratio;
    return [x, PAD + down * (HEIGHT - PAD * 2)];
  });
};

const svg = (tag, attrs) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
};

const metricName = metric =>
  ({
    frames: t("시간"),
    score: t("점수"),
    lines: t("줄 수"),
    level: t("레벨"),
    combo: t("콤보"),
    tsd: "TSD",
    pc: "PC",
  })[metric];

/**
 * @param {any} mode
 * @param {import("../storage/trend.js").TrendRun[]} runs  오래된 판부터
 */
export const renderTrend = (mode, runs) => {
  const { metric, order } = mode.record;
  const format = run => (run ? mode.formatRecord({ [metric]: run.value }) : "—");
  const last = runs.at(-1);
  const best = runs.reduce(
    (top, run) => (!top || (order === "asc" ? run.value < top.value : run.value > top.value) ? run : top),
    null
  );
  const direction = t(order === "asc" ? "{metric} · 낮을수록 좋아요" : "{metric} · 높을수록 좋아요", {
    metric: metricName(metric),
  });
  const label = runs.length
    ? t("최근 {n}판 선 그래프. {direction}. 처음 {first}, 최근 {last}, 이 중 최고 {best}.", {
        n: runs.length,
        direction,
        first: format(runs[0]),
        last: format(last),
        best: format(best),
      })
    : t("아직 그래프에 올릴 판이 없어요.");

  const chart = svg("svg", {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": label,
  });
  if (runs.length) {
    const points = trendPoints(
      runs.map(run => run.value),
      order
    );
    if (points.length > 1)
      chart.append(svg("polyline", { class: "trend-line", points: points.map(p => p.join(",")).join(" ") }));
    // 길이 0인 선 + 둥근 끝 = 늘여 그려도 동그란 점
    const [x, y] = points[points.length - 1];
    chart.append(svg("path", { class: "trend-last", d: `M${x} ${y}h0` }));
  }

  const stat = (name, run) =>
    el(
      "div",
      {},
      el("dt", { text: name }),
      el("dd", { class: "num", text: format(run) }),
      el("dd", { class: "trend-date num", text: run ? formatDate(run.date) : "\u00a0" })
    );
  return el(
    "section",
    { class: "field-section trend", id: "records-trend" },
    el("h3", { text: t("기록 추이 · 최근 {max}판 중 {n}판", { max: TREND_LIMIT, n: runs.length }) }),
    el("p", { class: "trend-help", text: `${direction} · ${t("위쪽일수록 좋은 기록")}` }),
    el(
      "div",
      { class: "trend-plot" },
      chart,
      ...(runs.length ? [] : [el("p", { "aria-hidden": "true", text: t("아직 그래프에 올릴 판이 없어요.") })])
    ),
    el("dl", { class: "trend-stats" }, stat(t("이 중 최고"), best), stat(t("최근"), last))
  );
};
