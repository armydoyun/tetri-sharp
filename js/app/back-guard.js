// 브라우저·휴대폰 뒤로가기.
// 게임 중이거나 대화상자가 열려 있으면 기록에 칸 하나(BACK_KEY)를 넣어 둔다. 뒤로가기는 그 칸을 빼면서
// 페이지를 떠나는 대신 앱 안에서 한 단계 물러난다: 대화상자 닫기 → 일시정지 → 목록으로 갈지 묻기.
// 첫 화면에 대화상자 없이 있을 때만 원래대로 페이지를 떠난다.
// 판 상태는 main.js가 가지며, 여기서는 읽는 함수와 동작 함수를 받아 부르기만 한다.
const BACK_KEY = "tetriSharpBack";

/**
 * @param {{
 *   screen: () => string,
 *   isRestoring: () => boolean,
 *   isConfirming: () => boolean,
 *   sceneView: { current: unknown, exit: () => void },
 *   replayView: { stop: () => void },
 *   cancelConfirm: () => void,
 *   pause: () => void,
 *   askLeave: () => void,
 *   leaveToMenu: () => void,
 * }} app
 */
export const setupBackGuard = app => {
  /** 앱이 칸을 치우려고 부른 history.back()의 popstate 수(사용자의 뒤로가기와 구분) */
  let ignoredPops = 0;
  /** 열린 순서(마지막이 맨 위) */
  const openDialogs = /** @type {HTMLDialogElement[]} */ ([]);
  const backGuarded = () => history.state?.[BACK_KEY] === true;
  const needsBackGuard = () => app.screen() !== "menu" || document.querySelector("dialog[open]") !== null;
  const syncBackGuard = () => {
    if (ignoredPops) return;
    try {
      if (needsBackGuard() && !backGuarded()) history.pushState({ ...(history.state ?? {}), [BACK_KEY]: true }, "");
      else if (!needsBackGuard() && backGuarded()) {
        ignoredPops++;
        history.back();
      }
    } catch {
      /* 기록을 바꿀 수 없는 환경이면 뒤로가기는 원래대로 페이지를 떠난다 */
    }
  };

  /** 뒤로가기 한 번: Esc와 같은 방향으로 한 단계. 일시정지에서는 판을 잃지 않게 목록으로 갈지 묻는다 */
  const goBackInApp = () => {
    const top = openDialogs.findLast(dialog => dialog.open) ?? document.querySelector("dialog[open]");
    if (top) {
      // requestClose는 Esc처럼 cancel을 거쳐 닫는다(대화상자가 닫기를 막을 수 있다)
      const dialog = /** @type {any} */ (top);
      if (typeof dialog.requestClose === "function") dialog.requestClose();
      else dialog.close();
      return;
    }
    if (app.isRestoring()) return;
    if (app.sceneView.current) return app.sceneView.exit();
    const screen = app.screen();
    if (screen === "replay") return app.replayView.stop();
    if (app.isConfirming()) return app.cancelConfirm();
    if (screen === "play" || screen === "countdown") return app.pause();
    if (screen === "paused") return app.askLeave();
    if (screen === "results") return app.leaveToMenu();
  };

  // 화면(body[data-screen])이 바뀌거나 대화상자가 열리고 닫힐 때마다 칸을 맞춘다
  new MutationObserver(records => {
    for (const { target } of records) {
      if (!(target instanceof HTMLDialogElement)) continue;
      const at = openDialogs.indexOf(target);
      if (at >= 0) openDialogs.splice(at, 1);
      if (target.open) openDialogs.push(target);
    }
    syncBackGuard();
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open", "data-screen"] });

  window.addEventListener("popstate", () => {
    if (ignoredPops) {
      ignoredPops--;
      syncBackGuard();
      return;
    }
    goBackInApp();
    syncBackGuard();
  });
  syncBackGuard();
};
