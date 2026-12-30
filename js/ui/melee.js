// 생존전 화면 옆의 상대 칸: 남은 인원·KO·배지·대상 방식과 상대의 작은 판(대상·탈락 표시).
// 나와 공격을 주고받거나 탈락한 상대는 테두리만 한 번 짧게 밝힌다(게임 프레임 기준, 화면 효과 "전체"일 때만).
// 판 상태는 modes/melee.js의 match가 가진다. 여기서는 그리기만 하고, 글자·표시는 바뀔 때만 손댄다.
import { createRenderer } from "../render/canvas.js";
import { COUNTS, MAX_BADGES, STRATEGIES } from "../modes/melee.js";
import { setText } from "./hud.js";
import { icon } from "./icons.js";
import { t } from "../i18n/index.js";

/** 테두리를 밝혀 두는 게임 프레임 수(0.2초) */
export const FLASH_FRAMES = 12;

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {{ panel: HTMLElement, getVisual: () => any }} options */
export const createMeleeView = ({ panel, getVisual }) => {
  const alive = $("melee-alive");
  const kos = $("melee-kos");
  const badges = $("melee-badges");
  const target = $("melee-target");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const foes = Array.from({ length: Math.max(...COUNTS) }, (_, i) => {
    const root = document.createElement("figure");
    root.className = "melee-foe";
    root.setAttribute("role", "img");
    const canvas = document.createElement("canvas");
    canvas.className = "melee-board";
    const mark = document.createElement("span");
    mark.className = "melee-foe-mark";
    mark.append(icon("target"));
    const badge = document.createElement("span");
    badge.className = "melee-foe-badges num";
    const out = document.createElement("span");
    out.className = "melee-foe-out";
    out.textContent = t("탈락");
    root.append(canvas, mark, badge, out);
    $("melee-foes").append(root);
    return { root, renderer: createRenderer(canvas, { getVisual, compact: true }), key: "", hit: false, number: i + 1 };
  });

  /** @type {null | ReturnType<typeof import("../modes/melee.js").createMelee>} */
  let match = null;

  /** 화면 읽기용 이름과 표시 */
  const mark = (foe, p, targeted, hit) => {
    // 깜빡임은 읽는 이름과 상관없어 따로 바꾼다
    if (hit !== foe.hit) foe.root.classList.toggle("is-hit", (foe.hit = hit));
    const held = Math.min(MAX_BADGES, p.kos);
    const key = `${targeted}|${p.alive}|${held}`;
    if (key === foe.key) return;
    foe.key = key;
    foe.root.classList.toggle("is-target", targeted);
    foe.root.classList.toggle("is-out", !p.alive);
    setText(/** @type {HTMLElement} */ (foe.root.querySelector(".melee-foe-badges")), held ? String(held) : "");
    foe.root.setAttribute(
      "aria-label",
      [
        t("상대 {n}", { n: foe.number }),
        ...(targeted ? [t("대상")] : []),
        ...(p.alive ? [] : [t("탈락")]),
        ...(held ? [t("배지 {n}개", { n: held })] : []),
      ].join(" · ")
    );
  };

  const draw = () => {
    if (!match) return;
    const state = match.players[0].game.state.melee;
    setText(alive, `${state.alive}/${state.total}`);
    setText(kos, String(state.kos));
    setText(badges, `${state.badges}/${MAX_BADGES}`);
    setText(target, STRATEGIES[state.strategy].name);
    const me = match.players[0].game.state;
    // 끝난 판은 프레임이 멈춰 켜진 채 남으므로 끈다
    const flashing = !me.over && getVisual().effects === "full" && !reducedMotion.matches;
    for (let i = 0; i < match.cpus.length; i++) {
      const p = match.players[i + 1];
      const hit = flashing && p.hitFrame !== null && me.frame - p.hitFrame < FLASH_FRAMES;
      mark(foes[i], p, state.target === p.index, hit);
      foes[i].renderer.draw(p.game);
    }
  };

  return {
    /** 이 판의 상대 칸을 연다(null이면 닫는다) @param {typeof match} next */
    show(next) {
      match = next;
      // 보이고 말고는 CSS가 정한다(css/melee.css): 판이 진행되는 동안에는 바뀌지 않는다
      document.body.classList.toggle("is-melee", Boolean(next));
      if (!next) return;
      const count = next.cpus.length;
      panel.dataset.count = String(count);
      foes.forEach(foe => {
        foe.key = "";
        foe.renderer.clearEffects();
      });
      draw();
    },
    draw,
  };
};
