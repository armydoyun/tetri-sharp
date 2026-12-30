// 설정 대화상자: 탭 여섯(조작 · 화면·소리 · 접근성 · 키보드 · 게임패드 · 데이터). 바꾸는 즉시 저장하고 onChange로 알린다.
// 대화상자 높이는 고정이라 탭을 바꿔도 창 크기가 그대로다(원칙 2). 탭 내용은 ./settings/ 에 나눠 둔다.
import { DEFAULT_KEYMAP } from "../input/keymap.js";
import { DEFAULT_PADMAP } from "../input/gamepad.js";
import { DEFAULT_SETTINGS, defaultAccess, defaultVisual } from "../storage/settings.js";
import { el, focusKey, restoreFocus } from "./dom.js";
import { fillDialog } from "./dialog-frame.js";
import { confirmButton, tabBar } from "./components.js";
import { t } from "../i18n/index.js";
import { createAccessSection } from "./settings/access.js";
import { createBindings } from "./settings/bindings.js";
import { createControlSection } from "./settings/control.js";
import { createDataSection } from "./settings/data.js";
import { createVisualSection } from "./settings/visual.js";

const TABS = [
  ["control", t("조작")],
  ["visual", t("화면·소리")],
  ["access", t("접근성")],
  ["keys", t("키보드")],
  ["pad", t("게임패드")],
  ["data", t("데이터")],
];

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   getSettings: () => any,
 *   onChange: (settings: any) => void,
 *   onClose?: () => void,
 *   onPreviewSound?: () => void,
 *   onPreviewTheme?: (themeId: string) => void,
 *   onLanguage?: (lang: string) => void,
 *   touchButtonsShown: () => boolean,
 * }} options
 */
/**
 * data: 데이터 탭의 동작(백업 저장·불러오기, 리플레이 파일 열기). canImport가 false면(게임 중) 불러오기는 끈다.
 */
export const createSettingsUI = ({
  dialog,
  getSettings,
  onChange,
  onClose,
  onPreviewSound,
  onLanguage,
  data,
  openedThemes = () => /** @type {string[]} */ ([]),
  onPreviewTheme,
  touchButtonsShown,
}) => {
  const notice = el("p", { class: "notice-slot", role: "status", id: "settings-notice" });

  const update = patch => onChange({ ...getSettings(), ...patch });
  const setAccess = (key, v) => {
    update({ access: { ...getSettings().access, [key]: v } });
    render();
  };
  const setVisual = (key, v) => {
    update({ visual: { ...getSettings().visual, [key]: v } });
    render();
  };

  let tab = "control";
  const context = { dialog, getSettings, update, render: () => render(), notice };
  const handlingSection = createControlSection({ ...context, setAccess, touchButtonsShown });
  const { accessSection, visualAccessRows } = createAccessSection({ ...context, setAccess, setVisual });
  const visual = createVisualSection({
    ...context,
    setVisual,
    visualAccessRows,
    openedThemes,
    onPreviewSound,
    onPreviewTheme,
    onLanguage,
  });
  const bindings = createBindings(context);
  const dataSection = createDataSection({ data, notice });

  const sectionFor = t =>
    t === "control"
      ? handlingSection()
      : t === "visual"
        ? visual.visualSection()
        : t === "access"
          ? accessSection()
          : t === "data"
            ? dataSection()
            : bindings.bindingSection(t === "keys" ? "key" : "pad");

  const render = () => {
    visual.stopPreview();
    const scroll = dialog.querySelector(".dialog-body")?.scrollTop ?? 0;
    // 값을 바꾸면 내용을 다시 그린다 → 포커스가 있던 조작을 기억했다가 돌려준다(키보드로 쓸 때 자리를 잃지 않게)
    const focused = dialog.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    // "설정"만 되돌린다(기록·리플레이·업적은 그대로 — 지우기는 데이터 탭). 두 번 눌러 확정(U40)
    const reset = confirmButton({
      label: t("설정 초기화"),
      confirmLabel: t("정말 초기화"),
      icon: "reset",
      id: "settings-reset",
      title: t("조작감·키·화면 설정을 기본값으로 되돌려요. 기록은 지우지 않아요."),
      onConfirm: () => resetAll(),
    });
    const resetAll = () => {
      bindings.reset();
      onChange({
        ...getSettings(),
        handling: { ...DEFAULT_SETTINGS.handling },
        keymap: { ...DEFAULT_KEYMAP },
        padmap: { ...DEFAULT_PADMAP },
        touch: "auto",
        visual: defaultVisual(),
        volume: DEFAULT_SETTINGS.volume,
        scheme: DEFAULT_SETTINGS.scheme,
        gameSurface: DEFAULT_SETTINGS.gameSurface,
        access: defaultAccess(),
        touchMode: DEFAULT_SETTINGS.touchMode,
        touchSize: DEFAULT_SETTINGS.touchSize,
        touchSwap: DEFAULT_SETTINGS.touchSwap,
        finesseAlert: DEFAULT_SETTINGS.finesseAlert,
        hudStats: { ...DEFAULT_SETTINGS.hudStats },
      });
      notice.textContent = t("설정을 기본값으로 되돌렸어요. 기록은 그대로예요.");
      render();
      /** @type {HTMLElement | null} */ (dialog.querySelector("#settings-reset"))?.focus();
    };
    const tabs = tabBar({
      tabs: TABS,
      active: tab,
      onSelect: t => {
        tab = t;
        bindings.reset();
        render();
        const b = dialog.querySelector(".dialog-body");
        if (b) b.scrollTop = 0;
        /** @type {HTMLElement | null} */ (dialog.querySelector(`.dialog-tabs [data-value="${t}"]`))?.focus();
      },
    });
    const body = el("div", {}, sectionFor(tab));
    fillDialog(dialog, { title: t("설정"), body, notice, actions: [reset], closeId: "settings-close", tabs });
    body.scrollTop = scroll;
    visual.syncPreview();
    if (dialog.open && !dialog.contains(document.activeElement)) restoreFocus(dialog, focused);
  };

  dialog.addEventListener("close", () => {
    visual.resetPlayback();
    visual.stopPreview();
    bindings.reset();
    notice.textContent = "";
    onClose?.();
  });

  return {
    /** @param {string} [startTab] 처음 보여 줄 탭(control · visual · keys · pad) */
    open(startTab) {
      bindings.reset();
      if (startTab) tab = startTab;
      render();
      dialog.showModal();
      visual.syncPreview();
      /** @type {HTMLElement | null} */ (dialog.querySelector("#settings-close"))?.focus();
    },
    get isOpen() {
      return dialog.open;
    },
    /** 알림 칸에 글을 띄운다(데이터 탭의 결과 등) */
    notify(text) {
      notice.textContent = text;
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
};
