// 첫 화면에서 고른 분량(스프린트 20·40·100줄, 파내기 5·10·18·100줄, 마라톤·무한 시작 레벨 1·5·10·15). 저장 형식: { [묶음]: 모드 id }.
import { AMOUNT_DEFAULTS, AMOUNT_FAMILIES } from "../modes/index.js";

export const MODE_AMOUNTS_KEY = "mode:amounts";

/** 저장된 값(또는 백업 파일)을 믿을 수 있는 값으로: 그 묶음에 있는 모드 id만 */
export const sanitizeModeAmounts = raw => {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [family, modes] of Object.entries(AMOUNT_FAMILIES)) {
    const id = raw && typeof raw === "object" ? raw[family] : null;
    if (modes.some(m => m.id === id)) out[family] = id;
  }
  return out;
};

/** @param {ReturnType<typeof import("./store.js").createStore>} store */
export const createModeAmounts = store => {
  const read = () => sanitizeModeAmounts(store.get(MODE_AMOUNTS_KEY, null));
  return {
    /** 그 묶음에서 고른 모드(고른 적 없으면 처음 분량) */
    selected: family => {
      const id = read()[family];
      return AMOUNT_FAMILIES[family].find(m => m.id === id) ?? AMOUNT_DEFAULTS[family];
    },
    select: (family, id) => store.set(MODE_AMOUNTS_KEY, sanitizeModeAmounts({ ...read(), [family]: id })),
  };
};
