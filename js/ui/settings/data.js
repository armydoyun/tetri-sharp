// 설정 "데이터" 탭: 백업 저장·불러오기, 리플레이 파일 열기, 기록 지우기.
import { el, fieldRow } from "../dom.js";
import { button, confirmButton } from "../components.js";
import { t } from "../../i18n/index.js";

/**
 * data.canImport가 false면(게임 중) 불러오기·지우기는 끈다.
 * @param {{ data: any, notice: HTMLElement }} context
 */
export const createDataSection = ({ data, notice }) => {
  /** 데이터: 백업 파일로 저장·불러오기, 받은 리플레이 파일 열기 */
  const dataSection = () => {
    const menuOnly = !data.canImport();
    const exportBackup = button({
      label: t("저장"),
      icon: "download",
      size: "s",
      id: "export-backup",
    });
    exportBackup.addEventListener("click", () => data.exportBackup());
    const importBackup = button({
      label: t("불러오기"),
      icon: "folder",
      size: "s",
      id: "import-backup",
      disabled: menuOnly,
    });
    importBackup.addEventListener("click", () => data.importBackup());
    const openReplay = button({
      label: t("파일 열기"),
      icon: "folder",
      size: "s",
      id: "open-replay",
      disabled: menuOnly,
    });
    openReplay.addEventListener("click", () => data.openReplay());
    // 기록 지우기(F25): 기록표·리플레이·Sprint 기록 흐름·CPU 전적·최고 구간·누적 통계. 설정·내 규칙·연습·퍼즐 진행도·업적은 남긴다
    const clearRecords = confirmButton({
      label: t("지우기"),
      confirmLabel: t("정말 지우기"),
      icon: "close",
      size: "s",
      id: "clear-records",
      disabled: menuOnly,
      onConfirm: () => {
        data.clearRecords();
        notice.textContent = t("기록과 리플레이를 지웠어요.");
      },
    });
    return el(
      "section",
      { class: "field-section" },
      fieldRow({
        id: "export-backup",
        label: t("백업 파일로 저장"),
        hint: t("설정·기록·리플레이·연습 진행도를 파일 하나로"),
        control: exportBackup,
      }),
      fieldRow({
        id: "import-backup",
        label: t("백업 불러오기"),
        hint: menuOnly ? t("첫 화면에서 열었을 때만 불러올 수 있어요") : t("불러오기 전에 담긴 항목 수를 확인해요"),
        control: importBackup,
      }),
      fieldRow({
        id: "open-replay",
        label: t("리플레이 파일 열기"),
        hint: menuOnly ? t("첫 화면에서 열었을 때만 열 수 있어요") : t("받은 리플레이 파일(.json)을 재생해요"),
        control: openReplay,
      }),
      fieldRow({
        id: "clear-records",
        label: t("기록 지우기"),
        hint: menuOnly
          ? t("첫 화면에서 열었을 때만 지울 수 있어요")
          : t("기록표·리플레이·누적 통계·CPU 전적을 지워요. 설정·내 규칙·진행도·업적은 남아요. 먼저 백업하세요"),
        control: clearRecords,
      })
    );
  };

  return dataSection;
};
