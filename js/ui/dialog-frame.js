// 대화상자 틀. 설정·규칙 편집이 같은 모양(머리·몸통·발)을 쓴다.
// 버튼을 쓰므로 ./dom.js와 나눴다(dom.js → components.js → dom.js 순환 방지).
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";
import { t } from "../i18n/index.js";

/**
 * 대화상자 내용을 [머리(제목·닫기) | 몸통 | 발(알림 칸·버튼)]으로 채운다.
 * 알림 칸(.notice-slot)은 늘 두 줄 자리를 차지해 글이 생겨도 버튼이 움직이지 않는다.
 * @param {HTMLDialogElement} dialog
 * @param {{ title: string, body: HTMLElement, notice: HTMLElement, actions: HTMLElement[], closeId: string, tabs?: HTMLElement | null, closeLabel?: string }} parts
 *   closeLabel: 아래 닫기 버튼 이름(묻는 창은 "취소")
 */
export const fillDialog = (dialog, { title, body, notice, actions, closeId, tabs = null, closeLabel }) => {
  const close = iconButton({ icon: "close", label: t("닫기"), onClick: () => dialog.close() });
  const done = button({ label: closeLabel ?? t("닫기"), id: closeId, onClick: () => dialog.close() });
  const heading = el("h2", { id: `${dialog.id}-heading`, class: "dialog-title", text: title });
  dialog.setAttribute("aria-labelledby", heading.id);
  body.classList.add("dialog-body");
  dialog.classList.toggle("dialog-tabbed", Boolean(tabs));
  // 같은 구역의 슬라이더는 값 칸 폭을 가장 긴 것에 맞춘다 → 막대 끝이 줄마다 나란하다
  for (const section of body.querySelectorAll(".field-section")) {
    /** @type {HTMLElement[]} */
    const outs = [...section.querySelectorAll(".range output[data-ch]")].map(o => /** @type {HTMLElement} */ (o));
    const widest = Math.max(0, ...outs.map(o => Number(o.dataset.ch)));
    for (const o of outs) o.style.minWidth = `${widest}ch`;
  }
  dialog.replaceChildren(
    el("header", { class: "dialog-head" }, heading, close),
    ...(tabs ? [el("div", { class: "dialog-tabs" }, tabs)] : []),
    body,
    el("footer", { class: "dialog-foot" }, notice, ...actions, done)
  );
};
