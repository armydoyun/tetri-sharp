// 좁은 화면(폭 699px 이하나 낮은 가로)의 편집기: 판 | 피스 | 정보 탭. 넓은 화면의 두 칸은 그대로다.
// 안 고른 탭은 .puzzle-editor[data-tab] + [data-pane] CSS로만 감춘다(hidden 대입 없음).
// 좁을 때는 판이 첫 화면에 오게 몇 조각을 옮긴다: 판·판 도구를 위로, 시작 틀·확인을 판 탭으로, 확인 상태 줄은 탭 아래(어느 탭에서나 보인다).
import { t } from "../../i18n/index.js";
import { el } from "../dom.js";
import { segmented, setSegmented } from "../components.js";

/** css/puzzle-editor.css의 좁은 화면 조건과 같아야 한다 */
export const EDITOR_NARROW = "(max-width: 699px), (orientation: landscape) and (max-height: 520px)";

/**
 * 대화상자를 채운 뒤 만든다. 되돌릴 때(넓어질 때)를 위해 원래 자리를 기억해 둔다.
 * @param {{
 *   dialog: HTMLDialogElement,
 *   root: HTMLElement,
 *   status: HTMLElement,
 *   templateRow: HTMLElement,
 * }} parts root는 .puzzle-editor(.dialog-body)
 */
export const createEditorTabs = ({ dialog, root, status, templateRow }) => {
  const find = selector => /** @type {HTMLElement} */ (root.querySelector(selector));
  const canvas = find(".puzzle-editor-canvas");
  const side = find(".puzzle-editor-side");
  const check = find(".puzzle-editor-check");
  const preview = find(".puzzle-editor-preview");
  const toolbar = find(".puzzle-editor-tools");
  const stamp = find("#puzzle-stamp").closest(".puzzle-editor-context");
  const height = find("#puzzle-height").closest(".puzzle-editor-row");
  const goal = find(".puzzle-editor-goal");
  const solution = find(".puzzle-editor-solution");
  /** 탭마다 보던 위치 */
  const positions = /** @type {Record<string, number>} */ ({});
  let tab = "board";

  const tabs = segmented({
    id: "puzzle-editor-tab",
    label: t("구역"),
    options: [
      ["board", t("판")],
      ["pieces", t("피스")],
      ["info", t("정보")],
    ],
    value: tab,
    arrows: true,
    onChange: next => {
      positions[tab] = root.scrollTop;
      tab = next;
      root.dataset.tab = tab;
      setSegmented(tabs, tab);
      root.scrollTop = positions[tab] ?? 0;
    },
  });
  const bar = el("div", { class: "dialog-tabs puzzle-editor-tabs" }, tabs);
  root.dataset.tab = tab;
  dialog.querySelector(".dialog-head")?.after(bar);

  const media = window.matchMedia(EDITOR_NARROW);
  const arrange = () => {
    const focused = /** @type {HTMLElement | null} */ (document.activeElement);
    if (media.matches) {
      // 시작 틀은 판 위: 고르자마자 바뀐 판이 보인다
      canvas.prepend(templateRow);
      height?.before(preview, toolbar, ...(stamp ? [stamp] : []));
      canvas.append(check);
      bar.append(status);
    } else {
      if (stamp) height?.before(stamp);
      canvas.append(preview, toolbar);
      goal.before(templateRow);
      side.append(check);
      solution.before(status);
    }
    // 옮긴 조작에 있던 포커스는 되돌려 준다(화면을 돌릴 때)
    if (focused && dialog.contains(focused) && document.activeElement !== focused)
      focused.focus({ preventScroll: true });
  };
  if (media.matches) arrange();
  media.addEventListener("change", arrange);

  return { dispose: () => media.removeEventListener("change", arrange) };
};
