// 기기의 공유창(navigator.share). 지원하는 브라우저에서만 "공유" 버튼을 만든다. 없으면 버튼 자체가 없어 배치가 그대로다.
// "링크 복사"는 늘 따로 남고, 공유창을 열지 못하면 그 복사 동작으로 넘긴다. 앱이 스스로 보내는 요청은 없다.
import { t } from "../i18n/index.js";
import { button, iconButton } from "./components.js";

export const canShare = () => typeof navigator.share === "function";

/** 파일(결과 이미지)까지 공유창에 넘길 수 있는 기기인가 */
export const canShareFiles = () =>
  canShare() &&
  typeof navigator.canShare === "function" &&
  navigator.canShare({ files: [new File(["x"], "x.png", { type: "image/png" })] });

/**
 * @param {ShareData} data
 * @returns {Promise<boolean>} false면 공유창을 열지 못했다(사용자가 닫았거나 이미 열려 있는 것은 실패가 아니다)
 */
export const shareData = async data => {
  try {
    await navigator.share(data);
    return true;
  } catch (error) {
    const name = /** @type {any} */ (error)?.name;
    return name === "AbortError" || name === "InvalidStateError";
  }
};

/**
 * @param {{ url: () => string | null, onFail: () => void, iconOnly?: boolean, label?: string, [attr: string]: any }} options
 *   url: 누른 때의 링크(null이면 아무 일도 없다). onFail: 보통 "링크 복사"와 같은 동작
 * @returns {HTMLButtonElement | null} 지원하지 않으면 null
 */
export const shareButton = ({ url, onFail, iconOnly = false, label = t("공유"), ...props }) => {
  if (!canShare()) return null;
  const onClick = async () => {
    const link = url();
    if (link !== null && !(await shareData({ url: link }))) onFail();
  };
  const make = iconOnly ? iconButton : button;
  return make({ label, icon: "share", size: "s", ...props, onClick });
};
