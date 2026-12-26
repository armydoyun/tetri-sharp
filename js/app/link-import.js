// 링크(#pack= #puzzle= #replay= #daily= #rules= #time-shift=)로 열었을 때 내용을 들여온다.
// 판·규칙 상태는 main.js가 가지며, 여기서는 받은 함수로 알린다.
import { takeLinkHash } from "./links.js";
import { t } from "../i18n/index.js";
import { decodePuzzle } from "../modes/custom-puzzle.js";
import { decodePack } from "../modes/puzzle-pack.js";
import { decodeTimeShiftChallenge } from "../modes/time-shift-share.js";
import { decodeReplayCode } from "../replay/share.js";
import { sanitizeReplay, verifyReplay } from "../replay/replay.js";
import { decodeRules } from "../rules/share.js";
import { MAX_PACKS } from "../storage/puzzle-packs.js";
import { MAX_RULE_SLOTS } from "../storage/rule-slots.js";

/**
 * 처음 열 때 한 번: 주소의 링크 해시를 꺼내 해당 흐름으로 보낸다.
 * @param {{
 *   findMode: Parameters<typeof sanitizeReplay>[1],
 *   showLinkError: (text: string) => void,
 *   previewRuleImport: (body: any) => Promise<unknown>,
 *   ruleSlots: ReturnType<typeof import("../storage/rule-slots.js").createRuleSlots>,
 *   onRulesAdded: () => void,
 *   replayView: ReturnType<typeof import("./replay-player.js").createReplayPlayer>,
 *   dailyUI: ReturnType<typeof import("../ui/daily.js").createDailyUI>,
 *   timeShiftUI: ReturnType<typeof import("../ui/time-shift.js").createTimeShiftUI>,
 *   puzzlePacks: ReturnType<typeof import("../storage/puzzle-packs.js").createPuzzlePacks>,
 *   puzzlePacksUI: ReturnType<typeof import("../ui/puzzle-packs.js").createPuzzlePacksUI>,
 *   customs: ReturnType<typeof import("../storage/custom-puzzles.js").createCustomPuzzles>,
 *   playCustomPuzzle: (code: string) => void,
 * }} deps
 */
export const importStartupLink = ({
  findMode,
  showLinkError,
  previewRuleImport,
  ruleSlots,
  onRulesAdded,
  replayView,
  dailyUI,
  timeShiftUI,
  puzzlePacks,
  puzzlePacksUI,
  customs,
  playCustomPuzzle,
}) => {
  /** 리플레이 링크(#replay=…)로 열었으면 검증하고 바로 재생한다. 주소의 해시는 지운다. */
  const importReplayFromLink = async () => {
    const hash = takeLinkHash("replay");
    if (!hash) return;
    const raw = await decodeReplayCode(hash);
    const replay = raw && sanitizeReplay(raw, findMode);
    if (!replay) {
      showLinkError(t("링크의 리플레이를 읽을 수 없었어요."));
      return;
    }
    const check = verifyReplay(replay, findMode);
    const from = replay.name ? t("{name}의 리플레이", { name: replay.name }) : t("받은 리플레이");
    replayView.start(
      replay,
      "menu",
      check.ok ? from : t("저장된 결과와 재생 결과가 달라요. 다른 버전의 파일일 수 있어요.")
    );
  };

  /**
   * 결과 링크(#daily=…)로 열었으면 오늘의 도전 창을 그 코드로 연다. 주소의 해시는 지운다.
   * 읽을 수 없는 코드면 다른 링크처럼 바로 알린다 — 예전에는 "받은 결과가 있어요"라고 한 뒤 겨루기를 눌러야 실패를 알았다(5차 검수 F40)
   */
  const importDailyFromLink = async () => {
    const pasted = takeLinkHash("daily");
    if (!pasted) return;
    const raw = await decodeReplayCode(pasted);
    if (!(raw && sanitizeReplay(raw, findMode))) {
      showLinkError(t("링크의 결과 코드를 읽을 수 없었어요."));
      return;
    }
    dailyUI.open({
      pasted,
      message: t("받은 결과가 있어요. 겨루기를 누르면 같은 블록 순서로 함께 달려요"),
    });
  };

  /** 공유 링크의 규칙을 먼저 보여 주고 확인한 뒤 내 규칙에 저장한다. */
  const importRulesFromLink = async hash => {
    const body = decodeRules(hash);
    if (!body) {
      showLinkError(t("링크의 규칙 코드를 읽을 수 없었어요."));
      return;
    }
    if (!(await previewRuleImport(body))) return;
    // 지금 규칙을 덮어쓰지 않고 내 규칙에 새 칸으로
    if (!ruleSlots.add(t("받은 규칙"), body)) {
      showLinkError(t("내 규칙이 가득 찼어요({n}개). 하나를 지우고 링크를 다시 열어 주세요", { n: MAX_RULE_SLOTS }));
      return;
    }
    onRulesAdded();
  };

  const rulesHash = takeLinkHash("rules");
  if (rulesHash) importRulesFromLink(rulesHash);
  const timeShiftHash = takeLinkHash("time-shift");
  const packHash = takeLinkHash("pack");
  const puzzleHash = takeLinkHash("puzzle");
  if (timeShiftHash) {
    const challenge = decodeTimeShiftChallenge(timeShiftHash);
    if (challenge) timeShiftUI.receive(challenge);
    else showLinkError(t("링크의 시간차 도전을 읽을 수 없었어요."));
  } else if (packHash) {
    const code = new URLSearchParams(packHash.slice(1)).get("pack");
    if (!decodePack(code)) showLinkError(t("링크의 퍼즐 팩을 읽을 수 없었어요."));
    else {
      const entry = puzzlePacks.add(code);
      if (entry) puzzlePacksUI.details(entry.code);
      else
        showLinkError(
          puzzlePacks.read().length >= MAX_PACKS
            ? t("퍼즐 팩은 {n}개까지 저장할 수 있어요.", { n: MAX_PACKS })
            : t("퍼즐 팩을 저장하지 못했어요.")
        );
    }
  } else if (puzzleHash) {
    // 링크로 받은 퍼즐은 받은 퍼즐 목록에 남긴다(내가 만든 퍼즐이면 남기지 않는다)
    const code = new URLSearchParams(puzzleHash.slice(1)).get("puzzle");
    if (code && decodePuzzle(code)) customs.receive(code);
    playCustomPuzzle(code);
  } else {
    importDailyFromLink();
    importReplayFromLink();
  }
};

/**
 * 이미 열려 있는 앱에서 공유 링크를 열면 주소의 해시만 바뀌고 페이지는 그대로다.
 * 처음 열 때와 같은 흐름(진행 중인 판 저장·묻기, 받은 퍼즐 남기기 등)을 타도록 다시 불러온다.
 * 진행 중인 판은 이어서 하기로 저장돼 있고, 만들던 퍼즐은 내 퍼즐에 저장돼 있다.
 */
export const reloadOnLinkHash = () => {
  window.addEventListener("hashchange", () => {
    if (/[#&](pack|puzzle|replay|daily|rules|time-shift)=/.test(location.hash)) location.reload();
  });
};
