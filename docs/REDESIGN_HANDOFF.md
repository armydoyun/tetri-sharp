# 구조·UI 개선 인수인계

[설계서](REDESIGN_BLUEPRINT.md) §4의 세션마다 적는다.

## R0 안전망 (2026-12-26)

기준 커밋: `dc66d9d` (제품 코드는 `main` `0bbf995`와 같다). `js/` `css/` `index.html`은 바꾸지 않았다.

### 한 일

- 브라우저 시험 분리: `tests/browser/build.test.mjs`(6,960줄)를 기능별 파일 14개와 `tests/helpers/app-harness.mjs`(공용 before/after·helper)로 나눴다.
  `build.test.mjs`에는 번들 자체의 시험 3개만 남겼다. 가장 긴 파일은 `puzzle-editor.test.mjs`(1,008줄)다.
  harness가 브라우저 전역을 쓰므로 `eslint.config.mjs`의 UI 검수 helper 목록에 더했다.
- `hidden` 검사: `js/` 전체의 `대상.hidden =` 대입을 "파일·대상 식·횟수"로 고정했다(TypeScript 파서로 읽는다).
  대입을 하나 더해 실패하는 것, 되돌려 통과하는 것을 확인했다.
- `tools/ui-baseline.mjs`(`npm run ui:baseline`): 설계서 §1.2의 28개 값이 모두 같게 나왔다.

### 측정

| 항목 | 분리 전 | 분리 후 |
| --- | --- | --- |
| 브라우저 시험 수 | 164 | 164 (정렬한 이름 목록 같음) |
| `build.test.mjs`에서 옮긴 `assert` 호출 | 1,320 | 1,320 (시험 문장 151개의 원문 같음) |
| 전체 브라우저 시험(4코어, 로컬) | 322초 | 197~210초 |
| 단위 시험 | 366 (설계서) | 366/366, 114초 |

CI 시간: PR을 열기 전이라 미측정.

### 남긴 일 (고치지 않았다)

- **UI 검수 4개가 날짜에 따라 실패한다.** 2026-12-26의 오늘의 퍼즐은 만드는 데 약 7초가 걸려 `ui-scenarios.mjs`의
  `#daily-puzzle-play:enabled` 대기(5초)를 넘는다(12-25는 0.3초, 12-20은 0.8초). 분리 전 코드에서도 똑같이 실패한다.
  위 측정과 통과 결과는 `TZ=Etc/GMT+12`(날짜가 12-25)로 돌린 것이다. CI도 이 날짜에 돌면 같은 실패가 예상된다.
- **간헐 실패 1회.** 분리 후 끝까지 돈 8회 중 1회, `layout.test.mjs`의 "휴대폰: 일시정지·결과 카드가 잘리지 않고…"가
  결과 화면 대기 30초를 넘겼다. 단독 실행, CPU 부하, 이후 전체 실행에서는 재현되지 않아 원인을 모른다.
  타임아웃·단언·동시 실행 수는 바꾸지 않았다.
- 흐름 안 요소를 끄는 것으로 보이는 `hidden` 대입(이름과 CSS로 판단, 화면에서 확인하지 않음):
  - `js/main.js`: `racePanel`, `versusPanel`, `details`(구간 기록), 구간 표, `practice`(장면 연습 권유),
    `nextPuzzle`, `survivalRetry`, `rescueButton`, `watchButton`, `welcome`
  - `js/app/replay-player.js`: `replayBattleView`·`Tally`·`Event`, `replayPractice`, 달리기·공유 버튼, `deps.versusPanel`
  - `js/app/puzzle-goal-hud.js`의 `root`, `js/app/scene-practice.js`의 `sceneControls`·`sceneSplitProgress`, `js/app/run-saver.js`의 `button`
  - `js/ui/`: `clipboard.js`·`share.js`·`puzzles.js`·`puzzle-editor.js`의 링크 칸, `daily.js`의 `watch`, 편집기의 `stepNav`·`holdNote`

### 미검증

CI, 실기기, Safari·Firefox. 로컬 Chromium은 CI(Playwright 1.48.2 내장)와 다른 버전(159)이다.
