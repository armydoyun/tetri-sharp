// 퍼즐 편집기 "공유": 시험 플레이, 링크 복사(막히면 링크 칸을 보여 준다).
import { t } from "../../i18n/index.js";
import { encodePuzzle, puzzleLink } from "../../modes/custom-puzzle.js";
import { copyText, revealForCopy } from "../clipboard.js";
import { button, textInput } from "../components.js";
import { shareButton } from "../share-sheet.js";

/**
 * @param {{
 *   dialog: HTMLDialogElement,
 *   current: () => any,
 *   keyNow: () => string | null,
 *   checkedFor: (key: string | null) => number,
 *   notice: HTMLElement,
 *   onTry: (code: string) => void,
 * }} context
 */
export const createEditorShare = ({ dialog, current, keyNow, checkedFor, notice, onTry }) => {
  const trial = button({ id: "puzzle-trial", label: t("시험 플레이") });
  const copy = button({ id: "puzzle-copy", label: t("링크 복사"), icon: "link" });
  const link = textInput({
    id: "custom-puzzle-link",
    type: "url",
    readOnly: true,
    hidden: true,
    "aria-label": t("공유 링크"),
  });

  trial.addEventListener("click", () => {
    const code = encodePuzzle(current());
    if (!code) return;
    dialog.close();
    onTry(code);
  });
  // 받는 쪽에 보일 확인 표시: 자동 확인으로 풀 수 있었는지, 만든 사람이 직접 풀어 봤는지
  const linkFor = code => {
    const checked = checkedFor(keyNow());
    return puzzleLink(encodePuzzle({ ...current(), checked }, { checked: true }) ?? code, location.href);
  };
  const send = shareButton({
    id: "puzzle-send",
    size: "m",
    iconOnly: true,
    variant: "default",
    class: "share-send",
    url: () => {
      const code = encodePuzzle(current());
      return code && !copy.disabled ? linkFor(code) : null;
    },
    onFail: () => copy.click(),
  });
  copy.addEventListener("click", async () => {
    const code = encodePuzzle(current());
    if (!code || copy.disabled) return;
    const url = linkFor(code);
    const copied = await copyText(url);
    // 복사하는 사이 퍼즐을 고쳤거나 대화상자를 닫았으면 알리지 않는다
    if (encodePuzzle(current()) !== code || !dialog.open || !dialog.contains(link)) return;
    if (copied) notice.textContent = t("퍼즐 링크를 복사했어요.");
    else {
      revealForCopy(link, url);
      notice.textContent = t("자동 복사가 막혔어요. 선택된 링크를 직접 복사해 주세요.");
    }
  });

  return {
    trial,
    copy,
    send,
    link,
    /** 지난 링크 칸을 접는다(퍼즐이 바뀌었을 수 있다) */
    hideLink() {
      link.hidden = true;
      link.value = "";
    },
  };
};
