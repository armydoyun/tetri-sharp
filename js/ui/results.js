// 결과 모델(app/result-model.js)을 결과 패널에 그린다. 동작은 콜백으로 받는다.
import { t } from "../i18n/index.js";
import { button } from "./components.js";
import { el } from "./dom.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @typedef {{
 *   onSegment: null | ((startFrame: number) => void),
 *   onPractice: (practice: any) => void,
 *   onTimeShiftReset: (stage: any) => void,
 *   onFreePractice: () => void,
 *   onImageSave: () => void,
 *   onImageShare: null | (() => void),
 * }} ResultActions  onSegment이 없으면(리플레이 없음) 구간 이름은 글자로만, onImageShare가 없으면(파일 공유 미지원) 버튼이 없다
 */

const statItems = stats => stats.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })]);

/** 구간 기록·추천 연습(Master는 100레벨 구간). splits가 null인 모드에서는 구간 기록 묶음을 숨긴다. @param {ResultActions} actions */
const renderSplits = (splits, actions) => {
  const splitsBlock = $("results-splits");
  splitsBlock.hidden = !splits;
  const practice = $("results-practice-scene");
  practice.hidden = true;
  practice.onclick = null;
  if (!splits) return;

  const raceBest = /** @type {HTMLButtonElement} */ ($("results-race-best"));
  raceBest.classList.toggle("is-invisible", splits.raceBestHidden);
  raceBest.disabled = splits.raceBestDisabled;
  $("results-split-compare").textContent = splits.compareLabel;
  $("results-split-rows").replaceChildren(
    ...splits.rows.map(({ label, replayLabel, startFrame, slowest, newBest, time, delta }) => {
      const row = document.createElement("tr");
      row.classList.toggle("is-slowest", slowest);
      row.classList.toggle("is-new-best", Boolean(newBest));
      const segment = row.insertCell();
      if (actions.onSegment) {
        segment.append(
          button({ label, size: "s", "aria-label": replayLabel, onClick: () => actions.onSegment(startFrame) })
        );
      } else segment.textContent = label;
      row.insertCell().textContent = time;
      row.insertCell().textContent = delta;
      return row;
    })
  );
  $("results-split-note").textContent = splits.note;
  /** @type {HTMLTableElement} */ ($("results-splits").querySelector("table")).hidden = splits.tableHidden;
  if (splits.practice) {
    practice.hidden = false;
    practice.querySelector(".btn-label").textContent = splits.practice.label;
    practice.onclick = () => actions.onPractice(splits.practice);
  }
};

/** 결과 이미지 저장·공유("자세히" 안). 만들 수 없는 판은 자리를 두고 끈다
 * @param {{ disabled: boolean }} image @param {ResultActions} actions */
const renderImageButtons = ({ disabled }, actions) => {
  const title = disabled ? t("너무 일찍 끝난 판은 이미지를 만들지 않아요") : "";
  const make = (id, label, icon, onClick) => button({ id, label, icon, size: "s", disabled, title, onClick });
  const buttons = [make("results-image-save", t("이미지 저장"), "download", actions.onImageSave)];
  if (actions.onImageShare) buttons.push(make("results-image-share", t("이미지 공유"), "share", actions.onImageShare));
  $("results-image").replaceChildren(...buttons);
};

/** 다음 단계·다시 하기와 모드에 따라 더하는 버튼 @param {ResultActions} actions */
const renderButtons = (panel, model, actions) => {
  const nextPuzzle = /** @type {HTMLButtonElement} */ (panel.querySelector('[data-action="next-puzzle"]'));
  nextPuzzle.hidden = !model.next.visible;
  nextPuzzle.querySelector(".btn-label").textContent = model.next.label;
  $("time-shift-reset")?.remove();
  if (model.timeShiftReset) {
    const { label, stage } = model.timeShiftReset;
    panel
      .querySelector(".results-nav")
      .before(
        button({ id: "time-shift-reset", label, icon: "restart", onClick: () => actions.onTimeShiftReset(stage) })
      );
  }
  const retry = /** @type {HTMLButtonElement} */ (panel.querySelector('[data-action="retry"]'));
  $("results-free-practice")?.remove();
  if (model.freePractice) {
    retry.after(
      button({ id: "results-free-practice", label: model.freePractice.label, onClick: actions.onFreePractice })
    );
  }
  retry.querySelector(".btn-label").textContent = model.retry.label;
  retry.classList.toggle("btn-primary", model.retry.primary);
  nextPuzzle.classList.toggle("btn-primary", model.next.primary);

  const survivalRetry = $("survival-retry-seed");
  survivalRetry.hidden = !model.survivalRetrySeed.visible;
  const rescueButton = $("survival-rescue");
  rescueButton.hidden = !model.survivalRescue.visible;
  const watchButton = /** @type {HTMLButtonElement} */ ($("results-watch"));
  watchButton.disabled = model.watch.disabled;
  watchButton.hidden = !model.watch.visible;
  watchButton.querySelector(".btn-label").textContent = model.watch.label;
  watchButton.title = model.watch.title;
  const exportButton = /** @type {HTMLButtonElement} */ (panel.querySelector('[data-action="export"]'));
  exportButton.disabled = model.share.disabled;
  exportButton.querySelector(".btn-label").textContent = model.share.label;
  exportButton.setAttribute("aria-label", model.share.ariaLabel);
  exportButton.title = model.share.title;
};

/**
 * @param {ReturnType<typeof import("../app/result-model.js").resultModel>} model
 * @param {ResultActions} actions
 */
export const drawResults = (model, actions) => {
  const panel = $("results");
  $("results-achievements").textContent = model.achievements;
  renderButtons(panel, model, actions);
  $("results-mode").textContent = model.modeLine;
  $("results-title").textContent = model.title;
  $("results-metric").textContent = model.metric;
  $("results-main").textContent = model.detail;
  $("results-badge").classList.toggle("is-invisible", !model.newBest);
  $("race-result").textContent = model.note;
  const stats = $("results-stats");
  stats.classList.toggle("results-cells", model.threeCells);
  stats.replaceChildren(...statItems(model.stats));
  const more = /** @type {HTMLDetailsElement} */ ($("results-more"));
  more.open = false;
  more.querySelector("summary").textContent = model.moreSummary;
  $("results-extra").replaceChildren(...statItems(model.moreStats));
  renderSplits(model.splits, actions);
  renderImageButtons(model.image, actions);
  panel.querySelector(".results-content").scrollTop = 0;
};
