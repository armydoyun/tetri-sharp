// [스폰에서 옮길 칸 수, 회전(1 시계 · 2 180도 · 3 반시계)]. 회전을 먼저 하고 옮긴다.
// 1~4단계는 tools/time-shift-analyze.mjs가 찾은 두 턴 해법이다(첫 턴만으로는 풀리지 않는다).
export const timeShiftSolutions = [
  { record: [[-1], [1]], play: [[-3], [4]] },
  { record: [[1], [-4]], play: [[-3], [3]] },
  { record: [[1], [-3]], play: [[1], [-4]] },
  { record: [[-3], [3]], play: [[-3], [3]] },
  // 회색 줄 걷어내기(3수): 세 번째 턴에 회색 줄이 모두 지워진다
  { record: [[0], [1], [-2]], play: [[1, 1], [1], [-3]] },
  {
    record: [[1], [-2, 2], [3, 2], [-4], [0, 2], [3, 2]],
    play: [[-3], [-3], [4], [0], [-1], [4]],
  },
];

const ROTATE = ["", "cw", "rotate", "ccw"];

export const timeShiftInputs = ([shift = 0, rot = 0] = []) => [
  ...(rot ? [ROTATE[rot]] : []),
  ...Array(Math.abs(shift)).fill(shift < 0 ? "left" : "right"),
  "drop",
];
