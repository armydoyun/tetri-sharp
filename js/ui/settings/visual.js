// 설정 "화면·소리" 탭: 효과음·전체 화면·화면 색·테마(미리보기)·고스트·격자·키 입력 표시·언어.
import { VOLUME_LIMITS } from "../../storage/settings.js";
import { el, fieldRow } from "../dom.js";
import { rangeRow, segmented, slider, toggle } from "../components.js";
import { dropdown } from "../select.js";
import { ADDITIONAL_THEMES, THEMES, THEME_IDS } from "../../render/themes.js";
import { createThemePicker } from "../theme-picker.js";
import { t } from "../../i18n/index.js";

const SCHEME_HINTS = {
  system: "기기의 라이트·다크 설정을 따라요",
  light: "첫 화면과 메뉴를 밝게 써요",
  dark: "첫 화면과 메뉴를 어둡게 써요",
};
/** 효과음 설명(테마 키별) */
const SOUND_HINTS = {
  theme: "게임 테마마다 다른 소리. 뜻과 박자는 같고 음색만 달라요",
  modern: "깔끔한 클릭과 짧은 음",
  retro: "종이에 톡, 종이 스치는 소리, 칼림바",
  blueprint: "샤프펜슬 딸깍, 자 눈금, 맑은 신호음",
  graphite: "조작은 아주 작게, 쓰레기 경고와 게임 오버만 또렷하게",
  frame: "쇠 클릭, 경첩, 비브라폰",
  sand: "모래 쓸림, 토기 두드림, 오카리나",
  midnight: "맑은 종소리와 짧은 잔향",
  forest: "연필 톡, 나무 블록, 마림바",
  white: "볼펜 딸깍, 책상 톡, 펠트 피아노",
  sharp: "스튜디오 소리를 반음 올려서",
};
const GAME_SURFACE_HINTS = {
  dark: "게임 중 보드 둘레는 화면 색과 상관없이 어두워요. 보드 색은 게임 테마가 정하고, 아래 미리보기에 그대로 보여요",
  scheme: "게임 중 보드 둘레도 위의 화면 색을 따라요. 보드 색은 게임 테마가 정하고, 아래 미리보기에 그대로 보여요",
};

/** 정보 칸에 골라 보는 실시간 수치 */
const HUD_STAT_ROWS = [
  ["pps", t("정보 칸: 초당 피스"), t("휴대폰 세로에서는 아래 두 수치 중 하나를 켰을 때만 함께 보여요")],
  ["kpp", t("정보 칸: 피스당 입력"), t("놓은 피스 하나에 누른 키 수(KPP)")],
  ["finesse", t("정보 칸: 피네스 실수"), t("실수한 피스 / 판정한 피스. 하드 드롭으로 바로 놓은 피스만 세요")],
];

/**
 * 미리보기 재생 상태도 여기서 갖는다(대화상자를 다시 그리거나 닫을 때 stopPreview·syncPreview).
 * @param {{
 *   dialog: HTMLDialogElement,
 *   getSettings: () => any,
 *   update: (patch: any) => void,
 *   render: () => void,
 *   setVisual: (key: string, value: any) => void,
 *   visualAccessRows: (visual: any) => Node[],
 *   openedThemes: () => string[],
 *   onPreviewSound?: () => void,
 *   onPreviewTheme?: (themeId: string) => void,
 *   onLanguage?: (lang: string) => void,
 * }} context
 */
export const createVisualSection = ({
  dialog,
  getSettings,
  update,
  render,
  setVisual,
  visualAccessRows,
  openedThemes,
  onPreviewSound,
  onPreviewTheme,
  onLanguage,
}) => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** @type {ReturnType<typeof createThemePicker> | null} */
  let themePreview = null;
  let previewPlayback = null;
  const stopThemePreview = () => {
    themePreview?.setPlaying(false);
    themePreview = null;
  };
  const syncThemePreview = () => {
    themePreview?.setPlaying(dialog.open && (previewPlayback ?? !reducedMotion.matches));
  };
  reducedMotion.addEventListener("change", () => {
    previewPlayback = null;
    syncThemePreview();
  });

  /**
   * 전체 화면(5차 검수 G5): 휴대폰 브라우저 주소창이 높이를 먹지 않게. 브라우저가 지원할 때만 줄을 둔다
   * (iPhone Safari는 지원하지 않는다 — 홈 화면에 설치하면 처음부터 전체 화면). 설정에 저장하지 않는 그때그때의 상태다.
   */
  const fullscreenRow = () => {
    if (!document.fullscreenEnabled) return [];
    const on = Boolean(document.fullscreenElement);
    return [
      fieldRow({
        id: "set-fullscreen",
        label: t("전체 화면"),
        hint: on ? t("Esc나 브라우저의 뒤로 가기로도 끝낼 수 있어요") : t("주소창과 탭을 숨겨 보드를 크게 봐요"),
        control: toggle({
          id: "set-fullscreen",
          checked: on,
          onChange: next => {
            const done = next ? document.documentElement.requestFullscreen() : document.exitFullscreen();
            // 거절되면(사용자 동작이 아니라고 보는 브라우저 등) 스위치를 실제 상태로 되돌린다
            done.catch(() => render());
          },
        }),
      }),
    ];
  };
  document.addEventListener("fullscreenchange", () => {
    if (dialog.open) render();
  });

  const visualSection = () => {
    const visual = getSettings().visual;
    const scheme = getSettings().scheme;
    const picker = createThemePicker({
      visual,
      ids: [...THEME_IDS, ...openedThemes()],
      getVolume: () => getSettings().volume,
      onSelect: theme => update({ visual: { ...getSettings().visual, theme } }),
      onPreviewTheme,
      onTogglePlayback: () => {
        previewPlayback = !(previewPlayback ?? !reducedMotion.matches);
        syncThemePreview();
      },
    });
    themePreview = picker;
    return el(
      "section",
      { class: "field-section" },
      volumeRow(),
      soundRow(),
      ...fullscreenRow(),
      fieldRow({
        id: "set-scheme",
        label: t("화면 색"),
        hint: t(SCHEME_HINTS[scheme]),
        control: segmented({
          wrap: true,
          id: "set-scheme",
          label: t("화면 색"),
          options: [
            ["system", t("시스템")],
            ["light", t("라이트")],
            ["dark", t("다크")],
          ],
          value: scheme,
          onChange: v => {
            update({ scheme: v });
            render();
          },
        }),
      }),
      fieldRow({
        id: "set-game-surface",
        label: t("게임 중 화면"),
        hint: t(GAME_SURFACE_HINTS[getSettings().gameSurface]),
        control: segmented({
          wrap: true,
          id: "set-game-surface",
          label: t("게임 중 화면"),
          options: [
            ["dark", t("늘 어둡게")],
            ["scheme", t("화면 색 따르기")],
          ],
          value: getSettings().gameSurface,
          onChange: v => {
            update({ gameSurface: v });
            render();
          },
        }),
      }),
      fieldRow({
        id: "set-theme",
        label: t("게임 테마"),
        hint: t("보드·블록의 색과 모양, 효과가 바뀌어요. 미리보기는 지금 화면 설정을 따라요"),
        className: "is-wide",
        control: picker.element,
      }),
      ...visualAccessRows(visual),
      fieldRow({
        id: "set-ghost",
        label: t("고스트"),
        hint: t("피스가 떨어질 자리 표시의 진하기"),
        control: segmented({
          wrap: true,
          id: "set-ghost",
          label: t("고스트"),
          options: [
            ["faint", t("흐리게")],
            ["normal", t("보통")],
            ["strong", t("진하게")],
          ],
          value: visual.ghost,
          onChange: v => setVisual("ghost", v),
        }),
      }),
      fieldRow({
        id: "set-grid",
        label: t("격자 선"),
        hint:
          visual.grid === "off"
            ? t("격자 선 없이 블록만 보여요")
            : t("테마의 격자(선이나 점)를 그려요. 그라파이트는 원래 격자가 없어요"),
        control: segmented({
          wrap: true,
          id: "set-grid",
          label: t("격자 선"),
          options: [
            ["on", t("켜기")],
            ["off", t("끄기")],
          ],
          value: visual.grid,
          onChange: v => setVisual("grid", v),
        }),
      }),
      fieldRow({
        id: "set-inputs",
        label: t("키 입력 표시"),
        hint: t("게임과 리플레이에서 누르는 키를 정보 칸 아래에 보여 줘요"),
        control: segmented({
          wrap: true,
          id: "set-inputs",
          label: t("키 입력 표시"),
          options: [
            ["off", t("끄기")],
            ["on", t("켜기")],
          ],
          value: visual.inputs,
          onChange: v => setVisual("inputs", v),
        }),
      }),
      ...HUD_STAT_ROWS.map(([key, label, hint]) => {
        const id = `set-hud-${key}`;
        return fieldRow({
          id,
          label,
          hint,
          control: toggle({
            id,
            checked: getSettings().hudStats[key],
            onChange: on => update({ hudStats: { ...getSettings().hudStats, [key]: on } }),
          }),
        });
      }),
      fieldRow({
        id: "set-lang",
        label: t("언어"),
        hint:
          getSettings().lang === "auto"
            ? t("브라우저 언어를 따라요 · 바꾸면 페이지를 다시 불러와요")
            : t("바꾸면 페이지를 다시 불러와요"),
        control: segmented({
          wrap: true,
          id: "set-lang",
          label: t("언어"),
          options: [
            ["auto", t("자동")],
            ["ko", "한국어"],
            ["en", "English"],
          ],
          value: getSettings().lang,
          onChange: v => {
            if (v === getSettings().lang) return;
            update({ lang: v });
            onLanguage?.(v);
          },
        }),
      })
    );
  };

  const formatVolume = v => (v <= 0 ? t("끄기") : `${v}%`);
  const volumeRow = () => {
    const value = getSettings().volume;
    const output = el("output", { text: formatVolume(value), htmlFor: "set-volume" });
    const input = slider({
      id: "set-volume",
      min: String(VOLUME_LIMITS.min),
      max: String(VOLUME_LIMITS.max),
      step: String(VOLUME_LIMITS.step),
      value: String(value),
    });
    input.addEventListener("input", () => {
      const v = Number(input.value);
      output.textContent = formatVolume(v);
      if (v > 0) dialog.querySelector("#theme-sound-notice")?.replaceChildren();
      update({ volume: v });
    });
    // 손을 뗄 때 한 번 들려준다(끄기면 조용).
    input.addEventListener("change", () => onPreviewSound?.());
    return fieldRow({
      id: "set-volume",
      label: t("효과음"),
      hint: t("블록 이동·회전·줄 삭제 소리의 크기. 맨 왼쪽은 끄기"),
      control: rangeRow(input, output, formatVolume),
    });
  };

  /** 효과음 종류: 테마 따라가기, 또는 하나로 고정(기록을 노릴 때 소리가 바뀌지 않게) */
  const soundRow = () => {
    const value = getSettings().sound;
    return fieldRow({
      id: "set-sound",
      label: t("효과음 종류"),
      hint: ADDITIONAL_THEMES[value]?.sound ?? t(SOUND_HINTS[value] ?? SOUND_HINTS.theme),
      // 다섯 가지라 세그먼트는 휴대폰에서 글자가 두 줄로 찌그러진다 → 목록(설명은 목록 안에)
      control: dropdown({
        id: "set-sound",
        label: t("효과음 종류"),
        // 테마 따라, 또는 한 테마의 소리로 고정(숨은 테마는 열렸을 때만)
        options: [
          { value: "theme", label: t("테마 따라"), hint: t(SOUND_HINTS.theme) },
          ...[...THEME_IDS, ...openedThemes()].map(id => ({
            value: id,
            label: THEMES[id].name,
            hint: ADDITIONAL_THEMES[id]?.sound ?? t(SOUND_HINTS[id] ?? ""),
          })),
        ],
        value,
        onChange: v => {
          update({ sound: v });
          render();
        },
      }),
    });
  };

  return {
    visualSection,
    stopPreview: stopThemePreview,
    syncPreview: syncThemePreview,
    /** 대화상자를 닫으면 재생 선택을 잊는다(다음에 열 때 '동작 줄이기' 설정을 따른다) */
    resetPlayback: () => (previewPlayback = null),
  };
};
