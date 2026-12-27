// 첫 화면 그리기: 모드 목록(모드 줄·CPU 대전 줄·오늘의 도전 줄), 규칙 탭·규칙 칸, 진행도, 알림 줄, 돌아올 자리의 포커스.
// 판·규칙 상태는 main.js가 가진다. 여기서는 값을 읽는 함수와 동작 콜백을 받고, 상태를 직접 바꾸지 않는다.
import { button, menuRow, segmentButtons } from "./components.js";
import { dropdown } from "./select.js";
import { el } from "./dom.js";
import { noRuleChanges, ruleChanges } from "./rules.js";
import { MODES } from "../modes/index.js";
import { dailyMode } from "../modes/daily.js";
import { dateKey } from "../modes/daily-calendar.js";
import { gravityLabel } from "../modes/format.js";
import { rankLabel, rankOf } from "../modes/ranks.js";
import { TIME_SHIFT_STAGES } from "../modes/time-shift.js";
import { EXPEDITION_STAGES } from "../modes/expedition.js";
import { PUZZLES } from "../modes/puzzles.js";
import { ACHIEVEMENTS } from "../storage/achievements.js";
import { MODERN, PRESETS, PRESET_LIST } from "../rules/presets.js";
import { ruleLabel } from "../i18n/rule-label.js";
import { t } from "../i18n/index.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/** 규칙 탭의 값: 프리셋과 맞춤(Custom) */
export const RULE_CHOICES = [...PRESET_LIST.map(p => p.id), "custom"];

/** 프리셋 한 줄 설명(첫 화면 규칙 카드) */
const RULE_DESCRIPTIONS = {
  modern: t("요즘 표준: SRS 회전, 7-Bag, 홀드·하드 드롭·고스트, 넥스트 5개, T-spin 점수."),
  retro: t("옛날 가정용 게임 느낌: 벽차기·홀드·하드 드롭·고스트 없음, 닿으면 바로 고정, 조작감 고정."),
  arcade: t("아케이드 느낌: ARS 회전, 최근 4개를 피하는 생성기, 생성·줄 삭제 지연, 미리 회전(IRS)."),
};

/**
 * 첫 화면 알림 줄(#menu-notice). 링크 오류는 눈에 띄게 목록 위로 올린다.
 */
export const createMenuNotice = () => {
  const menuNotice = $("menu-notice");
  const menuNoticeAfter = menuNotice.nextElementSibling;
  const linkNoticeHost = document.querySelector(".home-main");
  const showMenuNotice = text => {
    if (menuNotice.hasAttribute("data-link-error")) {
      menuNotice.removeAttribute("data-link-error");
      menuNoticeAfter?.before(menuNotice);
    }
    menuNotice.textContent = text;
  };
  const showLinkError = text => {
    linkNoticeHost?.prepend(menuNotice);
    menuNotice.setAttribute("data-link-error", "");
    menuNotice.textContent = text;
    // 이미 열려 있던 페이지에서는 새로고침이 이전 스크롤 위치를 복원할 수 있다.
    const reveal = () =>
      requestAnimationFrame(() => {
        if (menuNotice.hasAttribute("data-link-error")) menuNotice.scrollIntoView({ block: "nearest" });
      });
    if (document.readyState === "complete") reveal();
    else window.addEventListener("pageshow", reveal, { once: true });
  };
  return { showMenuNotice, showLinkError };
};

/**
 * @param {{
 *   read: () => { ruleSet: any, ruleChoice: string, customBody: any },
 *   findMode: (id: string) => any,
 *   records: ReturnType<typeof import("../storage/records.js").createRecords>,
 *   ruleSlots: ReturnType<typeof import("../storage/rule-slots.js").createRuleSlots>,
 *   versusStats: () => Record<string, any>,
 *   expeditionProgress: { read: () => Record<string, any> },
 *   timeShiftProgress: { read: () => any[] },
 *   puzzleProgress: () => { cleared: () => Set<number> },
 *   achievements: () => { unlocked: () => Record<string, any> },
 *   onRuleChoice: (id: string) => void,
 *   onRuleSlot: (index: number) => void,
 *   onShareRules: () => void,
 *   onStart: (mode: any) => void,
 *   onVersus: () => void,
 *   onDaily: () => void,
 *   onExpedition: () => void,
 * }} options  puzzleProgress·achievements는 첫 화면보다 늦게 만들어지므로 함수로 받는다
 */
export const createHome = ({
  read,
  findMode,
  records,
  ruleSlots,
  versusStats,
  expeditionProgress,
  timeShiftProgress,
  puzzleProgress,
  achievements,
  onRuleChoice,
  onRuleSlot,
  onShareRules,
  onStart,
  onVersus,
  onDaily,
  onExpedition,
}) => {
  /** 첫 화면 규칙 카드의 내 규칙 줄(Custom일 때만 보이고, 자리는 늘 차지한다) */
  const renderRuleSlotRow = () => {
    const row = $("rule-slot-row");
    const state = ruleSlots.read();
    const picker = dropdown({
      id: "rule-slot",
      label: t("내 규칙"),
      options: state.slots.map((slot, i) => ({ value: i, label: slot.name })),
      value: state.active,
      onChange: i => {
        onRuleSlot(i);
        /** @type {HTMLElement | null} */ ($("rule-slot"))?.focus();
      },
    });
    const share = button({ label: t("공유"), icon: "link", size: "s", id: "rule-slot-share" });
    share.addEventListener("click", () => onShareRules());
    // Custom이 아니면 같은 자리에 안내 한 줄(비워 두면 휴대폰에서 탭과 아래 블록 사이가 크게 빈다)
    if (read().ruleChoice === "custom") row.replaceChildren(picker, share);
    else
      row.replaceChildren(
        el("p", {
          class: "rule-slot-hint",
          text: t("맞춤을 고르면 규칙을 직접 바꾸고, 내 규칙을 10개까지 저장해 공유할 수 있어요."),
        })
      );
  };

  const renderRuleTabs = () => {
    const { ruleChoice, customBody } = read();
    const tabs = $("rule-tabs");
    tabs.replaceChildren(
      ...segmentButtons(
        RULE_CHOICES.map(id => [id, id === "custom" ? ruleLabel("Custom") : ruleLabel(PRESETS[id].name)]),
        ruleChoice,
        id => {
          onRuleChoice(id);
          /** @type {HTMLElement | null} */ (tabs.querySelector(`[data-rules="${id}"]`))?.focus();
        }
      ).map(b => {
        b.dataset.rules = b.dataset.value;
        return b;
      })
    );
    renderRuleSlotRow();
    // 편집 버튼은 늘 같은 자리에 있다. Custom이 아닐 때는 비활성(원칙 2) — 이유는 설명 줄에.
    /** @type {HTMLButtonElement} */ ($("edit-rules")).disabled = ruleChoice !== "custom";
    const desc = $("rule-desc");
    desc.removeAttribute("title");
    if (ruleChoice !== "custom") {
      desc.textContent = RULE_DESCRIPTIONS[ruleChoice];
      return;
    }
    const changes = ruleChanges(customBody);
    if (!changes.length) {
      desc.textContent = noRuleChanges();
      return;
    }
    desc.title = changes.join(" · ");
    desc.replaceChildren(
      ...changes
        .slice(0, 2)
        .map((change, index) =>
          el(
            "span",
            { class: "rule-desc-line" },
            el("span", { text: change }),
            ...(index === 1 && changes.length > 2
              ? [el("span", { text: t("외 {n}개", { n: changes.length - 2 }) })]
              : [])
          )
        )
    );
  };

  const renderAchievementProgress = () => {
    const done = achievements().unlocked();
    $("achievement-progress").textContent = `${ACHIEVEMENTS.filter(a => done[a.id]).length} / ${ACHIEVEMENTS.length}`;
  };

  /** 첫 화면 "퍼즐" 줄의 진행도 */
  const renderPuzzleProgress = () => {
    $("puzzle-progress").textContent = `${puzzleProgress().cleared().size} / ${PUZZLES.length}`;
  };

  /** 첫 화면 모드 목록 끝의 CPU 대전 줄: 누르면 난이도를 고른다 */
  const versusRow = () => {
    const wins = Object.values(versusStats()).reduce((sum, s) => sum + (s?.win | 0), 0);
    return menuRow({
      "data-mode": "versus",
      title: t("CPU 대전"),
      desc: t("CPU와 쓰레기 줄을 주고받기 · 먼저 막히면 패배"),
      meta: wins ? t("{n}승", { n: wins }) : "",
      onClick: () => onVersus(),
    });
  };

  /** 첫 화면 모드 목록 끝의 오늘의 도전 줄 */
  const dailyRow = () => {
    const key = dateKey();
    const m = dailyMode(key);
    const best = records.best(m, MODERN);
    return menuRow({
      "data-mode": "daily",
      title: t("오늘의 도전"),
      desc: `${key} · ${t("{mode} · 모두 같은 블록 순서", { mode: m.baseName })}`,
      meta: best ? t("최고 기록 {record}", { record: m.formatRecord(best) }) : "",
      onClick: () => onDaily(),
    });
  };

  const render = () => {
    renderRuleTabs();
    renderPuzzleProgress();
    renderAchievementProgress();
    const { ruleSet, ruleChoice } = read();
    const custom = ruleChoice === "custom";
    const gravity = gravityLabel(ruleSet.gravity, t);
    const gravitySetting = ruleSet.gravityMode === "fixed" ? gravity : t("모드별 중력");
    const active = t("규칙 · {name}", { name: ruleLabel(ruleSet.name) });
    $("active-rules").textContent = custom ? `${active} · ${gravitySetting}` : active;
    const modeRow = m => {
      const best = records.best(m, ruleSet);
      const rank = rankOf(m, best, ruleSet);
      const appliedGravity = custom
        ? m.gravityFor && ruleSet.gravityMode !== "fixed"
          ? t("모드별 중력")
          : gravity
        : null;
      const row = menuRow({
        "data-mode": m.id,
        "aria-description": appliedGravity,
        title: m.name,
        desc: m.description,
        meta: best
          ? t("최고 기록 {record}", { record: m.formatRecord(best) }) + (rank ? ` · ${rankLabel(rank)}` : "")
          : "",
        onClick: () => onStart(m),
      });
      if (appliedGravity) row.title = appliedGravity;
      return row;
    };
    const featured = ["sprint40", "endless"];
    $("mode-list").replaceChildren(...featured.map(id => modeRow(findMode(id))), versusRow());
    $("time-shift-progress").textContent = `${timeShiftProgress.read().length} / ${TIME_SHIFT_STAGES.length}`;
    $("more-mode-list").replaceChildren(
      ...MODES.filter(mode => !featured.includes(mode.id)).map(modeRow),
      menuRow({
        "data-mode": "expedition",
        title: t("규칙 원정"),
        desc: t("홀드·회전·쓰레기 규칙을 익히는 3개 챕터"),
        meta: t("{n} / {total}단계 완료", {
          n: Object.keys(expeditionProgress.read()).length,
          total: EXPEDITION_STAGES.length,
        }),
        onClick: () => onExpedition(),
      }),
      dailyRow()
    );
  };

  /** 모드 목록의 줄(대화상자를 닫은 뒤 포커스를 돌려줄 때) */
  const row = id => /** @type {HTMLElement | null} */ (document.querySelector(`[data-mode="${id}"]`));

  /**
   * 첫 화면에 돌아올 때의 포커스: 이어 할 판이 있으면 그 버튼(Enter로 복원), 없으면 마지막 모드.
   * @param {string} modeId @param {{ continueButton: HTMLElement, initial: boolean }} o
   */
  const focus = (modeId, { continueButton, initial }) => {
    const modeButton = /** @type {HTMLElement | null} */ ($("menu").querySelector(`[data-mode="${modeId}"]`));
    const defaultMode = modeButton?.closest("#more-modes:not([open])")
      ? $("more-modes-toggle")
      : (modeButton ?? $("mode-list").querySelector("button"));
    // 처음 열 때는 포커스만 두고(Enter로 바로 시작) 테두리는 그리지 않는다 — "골라 둔 모드"처럼 보이지 않게.
    // 게임에서 돌아올 때는 키보드로 오가는 중일 수 있으니 브라우저가 정한 대로 보인다.
    (continueButton.hidden ? defaultMode : continueButton)?.focus(
      /** @type {FocusOptions} */ ({ preventScroll: initial, ...(initial ? { focusVisible: false } : {}) })
    );
  };

  return { render, renderAchievementProgress, row, focus };
};
