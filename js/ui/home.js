// 첫 화면 그리기: 세 탭(플레이 | 퍼즐·연습 | 기록), 모드 목록(모드 줄·CPU 대전 줄·오늘의 도전 줄), 규칙 탭·규칙 칸, 진행도,
// 알림 줄, 돌아올 자리의 포커스.
// 판·규칙 상태는 main.js가 가진다. 여기서는 값을 읽는 함수와 동작 콜백을 받고, 상태를 직접 바꾸지 않는다.
// 고른 탭만 여기서 가진다: 이 실행 동안만 기억하고 저장하지 않는다.
import { button, menuRow, segmentButtons, segmented, setSegmented } from "./components.js";
import { dropdown } from "./select.js";
import { el } from "./dom.js";
import { noRuleChanges, ruleChanges } from "./rules.js";
import { AMOUNT_FAMILIES, MODES } from "../modes/index.js";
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
import { lang, t } from "../i18n/index.js";

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/** 규칙 탭의 값: 프리셋과 맞춤(Custom) */
export const RULE_CHOICES = [...PRESET_LIST.map(p => p.id), "custom"];

/** 첫 화면 탭: index.html의 .home-panel[data-panel]과 같은 값 */
const HOME_TABS = /** @type {const} */ ([
  ["play", t("플레이")],
  ["learn", t("퍼즐·연습")],
  ["records", t("기록")],
]);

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
  const linkNoticeHost = document.querySelector(".home-panels");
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
 *   amounts: ReturnType<typeof import("../storage/mode-amounts.js").createModeAmounts>,
 *   savedBoard: () => ReturnType<typeof import("../storage/relaxed-board.js").sanitizeRelaxedBoard>,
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
  amounts,
  savedBoard,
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
  const menu = $("menu");
  const panels = /** @type {HTMLElement} */ (menu.querySelector(".home-panels"));
  const tabs = segmented({
    id: "home-tabs",
    label: t("첫 화면 구역"),
    options: HOME_TABS,
    value: "play",
    arrows: true,
    class: "home-tabs",
    onChange: id => select(id),
  });
  $("home-tabs").replaceWith(tabs);

  /** 고른 탭을 연다. 감추기는 CSS가 #menu[data-tab]으로 한다(감춘 탭은 Tab 순서·화면 읽기·게임패드에서도 빠진다) */
  const select = id => {
    if (id === menu.dataset.tab) return;
    // 스크롤한 채 짧은 탭으로 바꿔도 탭 줄이 제자리에 있게, 지금 화면 아래까지의 높이를 남긴다
    panels.style.minHeight = window.scrollY ? `${window.innerHeight - panels.getBoundingClientRect().top}px` : "";
    menu.dataset.tab = id;
    setSegmented(tabs, id);
    // 화살표로 옮기면 포커스도 고른 칸으로
    if (tabs.contains(document.activeElement))
      /** @type {HTMLElement} */ (tabs.querySelector(`[data-value="${id}"]`)).focus();
  };

  /** 이 조작이 있는 탭(탭 밖이면 null) */
  const tabOf = target => target?.closest(".home-panel")?.getAttribute("data-panel") ?? null;

  /** 포커스를 주기 전에: 그 조작이 있는 탭을 연다 */
  const reveal = target => {
    const id = tabOf(target);
    if (id) select(id);
  };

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
      titleMeta: true,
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
      desc: m.baseName,
      meta: best ? t("최고 기록 {record}", { record: m.formatRecord(best) }) : "",
      onClick: () => onDaily(),
    });
  };

  /** 첫 화면 "오늘": 오늘의 도전 줄(최고 기록). 두 카드 설명에는 날짜를 넣지 않는다(좁은 화면에서 두 줄로 꺾인다) */
  const renderToday = () => {
    const list = $("today-list");
    list.querySelector('[data-mode="daily"]')?.remove();
    list.prepend(dailyRow());
  };

  const render = () => {
    panels.style.minHeight = "";
    renderToday();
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
      // 저장되는 판: 있으면 줄 수를 보이고, 그 판의 규칙이 지금 고른 것과 다르면 그렇게 적는다
      const board = m.persistentBoard ? savedBoard() : null;
      // 고른 규칙으로는 성립하지 않는 모드(T-spin 없는 규칙의 TSD 도전)는 실제로 쓸 규칙의 기록을 보인다
      const rules = m.rulesFor?.(ruleSet) ?? ruleSet;
      const best = records.best(m, rules);
      const rank = rankOf(m, best, rules);
      const appliedGravity = custom
        ? m.gravityFor && ruleSet.gravityMode !== "fixed"
          ? t("모드별 중력")
          : gravity
        : null;
      const row = menuRow({
        "data-mode": m.id,
        "aria-description": appliedGravity,
        titleMeta: true,
        title: m.name,
        desc:
          board && board.rules.id !== ruleSet.id
            ? t("저장된 판은 {name} 규칙으로 이어요", { name: ruleLabel(board.rules.name) })
            : rules === ruleSet
              ? m.description
              : t("T-spin이 없는 규칙이라 모던 규칙으로 해요"),
        meta: board
          ? t("이어서 · {n}줄", { n: board.snapshot.stats.lines })
          : best
            ? t("최고 기록 {record}", { record: m.formatRecord(best) }) + (rank ? ` · ${rankLabel(rank)}` : "")
            : "",
        onClick: () => onStart(m),
      });
      if (appliedGravity) row.title = appliedGravity;
      return row;
    };
    /** 분량을 고르는 모드 줄: [줄(고른 분량으로 시작) | 분량 고르기] */
    const familyRow = family => {
      const m = amounts.selected(family);
      const row = modeRow(m);
      row.dataset.family = family;
      // 마라톤·무한은 줄 수가 아니라 시작 레벨을 고른다
      const byLevel = family === "marathon" || family === "endless";
      const optionLabel = n => {
        if (byLevel) return lang === "en" ? `Lv ${n}` : t("레벨 {n}", { n });
        return lang === "en" ? `${n}L` : t("{n}줄", { n });
      };
      const picker = dropdown({
        id: `amount-${family}`,
        label: byLevel
          ? t("{mode} 시작 레벨", { mode: AMOUNT_FAMILIES[family][0].name })
          : t("{mode} 분량", { mode: m.name }),
        options: AMOUNT_FAMILIES[family].map(a => ({ value: a.id, label: optionLabel(a.amount) })),
        value: m.id,
        onChange: id => {
          amounts.select(family, id);
          render();
          /** @type {HTMLElement | null} */ ($(`amount-${family}`))?.focus({ preventScroll: true });
        },
      });
      return el("div", { class: byLevel ? "mode-choice is-level" : "mode-choice", "data-family": family }, row, picker);
    };
    $("mode-list").replaceChildren(familyRow("sprint"), familyRow("endless"), versusRow());
    $("time-shift-progress").textContent = `${timeShiftProgress.read().length} / ${TIME_SHIFT_STAGES.length}`;
    $("expedition-progress").textContent =
      `${Object.keys(expeditionProgress.read()).length} / ${EXPEDITION_STAGES.length}`;
    // 분량 묶음은 첫 분량 자리에 한 줄만
    $("more-mode-list").replaceChildren(
      ...MODES.filter(mode => mode.family !== "endless" && mode.family !== "sprint").flatMap(
        /** @returns {HTMLElement[]} */ mode => {
          if (!mode.family) return [modeRow(mode)];
          return mode === AMOUNT_FAMILIES[mode.family][0] ? [familyRow(mode.family)] : [];
        }
      )
    );
  };
  $("open-expedition").addEventListener("click", () => onExpedition());

  /** 모드 목록의 줄(대화상자를 닫은 뒤 포커스를 돌려줄 때) */
  const row = id => /** @type {HTMLElement | null} */ (document.querySelector(`[data-mode="${id}"]`));

  /** 그 판을 연 자리: 판에서 돌아올 때 이 조작이 있는 탭을 연다 */
  const placeOf = mode => {
    if (mode.timeShift) return $("open-time-shift");
    if (mode.expedition != null) return $("open-expedition");
    if (mode.dailyPuzzle) return $("open-daily-puzzle");
    if (mode.packStage) return $("open-puzzle-packs");
    if (mode.puzzle) return $("open-puzzles");
    if (mode.practice) return $("open-practice");
    if (mode.versus || mode.melee) return row("versus");
    if (mode.id.startsWith("daily-")) return row("daily");
    // 지금 첫 화면에 고른 분량과 다른 분량의 판이었으면(기록에서 달리기 등) 그 묶음의 줄
    return row(mode.id) ?? (mode.family ? document.querySelector(`button[data-family="${mode.family}"]`) : null);
  };

  /**
   * 첫 화면에 돌아올 때의 탭과 포커스. 판에서 돌아왔으면(fromGame) 그 판을 연 탭을 열고, 아니면(처음·리플레이·설정)
   * 고른 탭을 둔다. 포커스는 그 탭에서 이어 할 판이 있으면 그 버튼(Enter로 복원), 없으면 마지막 모드.
   * keepFocus: 곧 목록 대화상자를 위에 열므로 탭만 맞춘다.
   * @param {any} mode
   * @param {{ continueButton: HTMLElement, initial: boolean, fromGame: boolean, keepFocus: boolean }} o
   */
  const focus = (mode, { continueButton, initial, fromGame, keepFocus }) => {
    const place = fromGame || mode.family ? placeOf(mode) : row(mode.id);
    if (fromGame) reveal(place);
    if (keepFocus) return;
    const current = menu.dataset.tab;
    const folded = place?.closest("#more-modes:not([open])") ? $("more-modes-toggle") : place;
    const target =
      [continueButton.hidden ? null : continueButton, folded, $("mode-list").querySelector("button")].find(
        b => b && tabOf(b) === current
      ) ?? panels.querySelector(`[data-panel="${current}"] button:not(:disabled)`);
    // 처음 열 때는 포커스만 두고(Enter로 바로 시작) 테두리는 그리지 않는다 — "골라 둔 모드"처럼 보이지 않게.
    // 게임에서 돌아올 때는 키보드로 오가는 중일 수 있으니 브라우저가 정한 대로 보인다.
    /** @type {HTMLElement | null} */ (target)?.focus(
      /** @type {FocusOptions} */ ({ preventScroll: initial, ...(initial ? { focusVisible: false } : {}) })
    );
  };

  return { render, renderAchievementProgress, row, focus, reveal };
};
