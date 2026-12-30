// 화면 꺼짐 방지(Screen Wake Lock). 루프가 프레임마다 "지금 필요한가"를 알려 주면 잡고 푼다.
// 지원하지 않거나 거절되면 조용히 지나간다. 거절된 뒤에는 필요 없어졌다가 다시 필요해지거나 탭이 다시 보일 때까지 재시도하지 않는다.
// 탭이 숨으면 브라우저가 스스로 풀고, 다시 보인 뒤의 프레임에서 다시 잡는다.

export const createWakeLock = () => {
  let wanted = false;
  let pending = false;
  let refused = false;
  /** @type {WakeLockSentinel | null} */
  let sentinel = null;

  const drop = lock => {
    lock.release().catch(() => {});
  };

  const acquire = async () => {
    pending = true;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (wanted) sentinel = lock;
      else drop(lock);
    } catch {
      refused = true;
    }
    pending = false;
  };

  document.addEventListener("visibilitychange", () => {
    refused = false;
  });

  return {
    /** @param {boolean} needed */
    update(needed) {
      wanted = needed;
      if (!needed) {
        refused = false;
        if (sentinel) drop(sentinel);
        sentinel = null;
        return;
      }
      if (sentinel && !sentinel.released) return;
      if (pending || refused || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
      acquire();
    },
  };
};
