// 파일을 내려받게 한다(리플레이 파일, 백업 파일, 결과 이미지).

/** @param {Blob} blob @param {string} filename */
export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** @param {unknown} value @param {string} filename */
export const downloadJson = (value, filename) =>
  downloadBlob(new Blob([JSON.stringify(value)], { type: "application/json" }), filename);
