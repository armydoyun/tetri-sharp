// 아이콘: 직접 그린 선 아이콘(24×24 격자, 선 1.75, 둥근 끝·둥근 모서리). 이모지·글자 기호는 아이콘으로 쓰지 않는다.
// 색은 글자색(currentColor)을, 크기는 글자 크기를 따른다(css/base.css .icon).
// 새 아이콘을 넣을 때: 24×24 안 2px 여백, 선만(채움 없음), 같은 굵기 — docs/DESIGN_SYSTEM.md "아이콘".

const SVG_NS = "http://www.w3.org/2000/svg";

/** 이름 → SVG 요소 목록 [태그, 속성] */
export const ICONS = Object.freeze({
  // 설정: 슬라이더 세 줄
  sliders: [
    ["path", { d: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" }],
    ["circle", { cx: 15, cy: 6, r: 2 }],
    ["circle", { cx: 9, cy: 12, r: 2 }],
    ["circle", { cx: 17, cy: 18, r: 2 }],
  ],
  edit: [["path", { d: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" }]],
  play: [["path", { d: "M8 5.5v13L18.5 12z" }]],
  pause: [["path", { d: "M9 5.5v13M15 5.5v13" }]],
  // 소리: 스피커와 소리 물결 하나
  sound: [["path", { d: "M4.5 9.5v5h3.5l4.5 4v-13l-4.5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" }]],
  forward: [["path", { d: "M4 6.5v11l7-5.5zM13 6.5v11l7-5.5z" }]],
  restart: [["path", { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" }]],
  close: [["path", { d: "M6 6l12 12M18 6 6 18" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  menu: [["path", { d: "M5 7h14M5 12h14M5 17h14" }]],
  download: [["path", { d: "M12 4v11M7 10l5 5 5-5M5 20h14" }]],
  folder: [["path", { d: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" }]],
  // 회전 아이콘은 가운데 작은 블록으로 "다시 시작"과 구분한다
  "rotate-cw": [
    ["path", { d: "M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" }],
    ["rect", { x: 9.5, y: 9.5, width: 5, height: 5, rx: 1 }],
  ],
  "rotate-ccw": [
    ["path", { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" }],
    ["rect", { x: 9.5, y: 9.5, width: 5, height: 5, rx: 1 }],
  ],
  "rotate-180": [
    ["path", { d: "M5 19v-8a6 6 0 0 1 12 0v4M13.5 12.5 17 16l3.5-3.5" }],
    ["rect", { x: 8.5, y: 10.5, width: 5, height: 5, rx: 1 }],
  ],
  hold: [
    ["rect", { x: 3.5, y: 8.5, width: 10, height: 10, rx: 1.5 }],
    ["path", { d: "M10.5 5.5h8.5a1.5 1.5 0 0 1 1.5 1.5v8.5" }],
  ],
  // 몰아 지우기 발동: 멈춘 시간(모래시계)
  burst: [
    [
      "path",
      { d: "M6.5 4h11M6.5 20h11M8 4v2.5c0 2.5 4 3.5 4 5.5s-4 3-4 5.5V20M16 4v2.5c0 2.5-4 3.5-4 5.5s4 3 4 5.5V20" },
    ],
  ],
  drop: [["path", { d: "M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 19.5h15" }]],
  target: [
    ["circle", { cx: 12, cy: 12, r: 8 }],
    ["circle", { cx: 12, cy: 12, r: 4 }],
    ["path", { d: "M12 12h.01" }],
  ],
  copy: [
    ["rect", { x: 8.5, y: 8.5, width: 11, height: 11, rx: 2 }],
    ["path", { d: "M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" }],
  ],
  link: [
    [
      "path",
      { d: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" },
    ],
  ],
  share: [["path", { d: "M12 14.5v-11M8 7.5l4-4 4 4M7.5 10.5h-2v10h13v-10h-2" }]],
  chart: [["path", { d: "M5 19v-8M10 19V5M15 19v-6M20 19V9M3.5 19h17" }]],
  trophy: [
    [
      "path",
      { d: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.5 4M16 6h2.5a2.5 2.5 0 0 1-2.5 4M12 13v4M9 20h6M10 17h4" },
    ],
  ],
  star: [["path", { d: "M12 4l2.4 5 5.4.8-3.9 3.8.9 5.4L12 16.5 7.2 19l.9-5.4-3.9-3.8 5.4-.8z" }]],
  reset: [["path", { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4M12 8.5V12l2.5 1.5" }]],
  gamepad: [
    [
      "path",
      { d: "M7 8h10a4 4 0 0 1 4 4v1.5a2.5 2.5 0 0 1-4.6 1.4L15 13H9l-1.4 1.9A2.5 2.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4z" },
    ],
    ["path", { d: "M8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01" }],
  ],
  keyboard: [
    ["rect", { x: 3, y: 6.5, width: 18, height: 11, rx: 2 }],
    ["path", { d: "M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8" }],
  ],
  "arrow-left": [["path", { d: "M19 12H5M11 6l-6 6 6 6" }]],
  "arrow-right": [["path", { d: "M5 12h14M13 6l6 6-6 6" }]],
  "arrow-up": [["path", { d: "M12 19V5M6 11l6-6 6 6" }]],
  "arrow-down": [["path", { d: "M12 5v14M6 13l6 6 6-6" }]],
  "chevron-down": [["path", { d: "M6.5 9.5 12 15l5.5-5.5" }]],
  "chevron-right": [["path", { d: "M9.5 6.5 15 12l-5.5 5.5" }]],
  check: [["path", { d: "M5.5 12.5 10 17l8.5-9.5" }]],
  // 잠긴 줄: 몸통 사각형과 고리
  lock: [
    ["path", { d: "M5 11h14v9H5z" }],
    ["path", { d: "M8 11V8a4 4 0 0 1 8 0v3" }],
  ],
  undo: [["path", { d: "M9 7.5H4.5V3M4.8 7.3A8 8 0 1 1 4.5 15" }]],
  redo: [["path", { d: "M15 7.5h4.5V3M19.2 7.3A8 8 0 1 0 19.5 15" }]],
  // 좌우 뒤집기: 가운데 축과 마주 보는 두 삼각형
  mirror: [["path", { d: "M12 3v18M9 7 4 17h5zM15 7l5 10h-5z" }]],
  // 피스 모양(퍼즐 만들기의 피스 순서): 칸 테두리만
  "piece-I": [["path", { d: "M2 9.5h20v5H2zM7 9.5v5M12 9.5v5M17 9.5v5" }]],
  "piece-O": [["path", { d: "M6 6h12v12H6zM12 6v12M6 12h12" }]],
  "piece-T": [["path", { d: "M3 6h18v6h-6v6H9v-6H3zM9 6v6M15 6v6M9 12h6" }]],
  "piece-S": [["path", { d: "M9 6h12v6h-6v6H3v-6h6zM15 6v6M9 12v6M9 12h6" }]],
  "piece-Z": [["path", { d: "M3 6h12v6h6v6H9v-6H3zM9 6v6M15 12v6M9 12h6" }]],
  "piece-J": [["path", { d: "M3 6h6v6h12v6H3zM3 12h6M9 12v6M15 12v6" }]],
  "piece-L": [["path", { d: "M15 6h6v12H3v-6h12zM15 12h6M9 12v6M15 12v6" }]],
  help: [
    ["circle", { cx: 12, cy: 12, r: 8.5 }],
    ["path", { d: "M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.4v.7M12 16.6v.4" }],
  ],
  hand: [
    [
      "path",
      {
        d: "M8.5 12.5V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-2.5-3.5a1.5 1.5 0 0 1 2.3-1.9l1.7 1.9",
      },
    ],
  ],
});

/** @typedef {keyof typeof ICONS} IconName */

/**
 * @param {IconName} name
 * @param {{ label?: string, className?: string }} [options]  label이 있으면 화면 읽기 프로그램이 읽는다(없으면 장식)
 * @returns {SVGSVGElement}
 */
export const icon = (name, { label, className } = {}) => {
  const parts = /** @type {ReadonlyArray<[string, Record<string, string | number>]>} */ (
    /** @type {unknown} */ (ICONS[name])
  );
  if (!parts) throw new Error(`아이콘이 없습니다: ${name}`);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `icon${className ? ` ${className}` : ""}`);
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }
  for (const [tag, attrs] of parts) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
};

/** HTML에 적어 둔 <span data-icon="이름"></span> 자리를 SVG로 바꾼다. */
export const hydrateIcons = (root = document) => {
  for (const slot of root.querySelectorAll("[data-icon]")) {
    const name = /** @type {keyof typeof ICONS} */ (slot.getAttribute("data-icon"));
    slot.replaceWith(icon(name));
  }
};
