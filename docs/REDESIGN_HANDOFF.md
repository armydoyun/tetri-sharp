# 구조·UI 개선 인수인계

[설계서](REDESIGN_BLUEPRINT.md) §4의 세션마다 적는다.

## R1 정리 (2026-12-26)

기준 커밋: `f3302c2` (#127 병합 + 설계서 커밋). 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 순환 해소: `fillDialog`를 `js/ui/dialog-frame.js`로 옮겼다. `dom.js`는 더는 `components.js`를 import하지 않는다.
- `tests/unit/module-contracts.test.mjs`: 순환 0, 층을 거스르는 import 9개를 목록으로 고정. 임시 위반(순환·거스르는 동적 import)으로 실패하는 것을 확인했다.
  설계서의 층에 없는 폴더의 층은 시험 안 주석에 적었다(input·audio·render는 app/ui 층, ai는 modes 층).
- `js/app/back-guard.js`(`setupBackGuard`), `js/app/link-import.js`(`importStartupLink`, `reloadOnLinkHash`). 판·규칙 상태는 `main.js`에 남고 함수로 넘긴다.
- CSS: `game.css` → 20개, `components.css` → 17개의 연속 구간 파일. 설계서의 이름 외에 떨어진 구간은 파일을 더 뒀다. `index.html`·견본 HTML 두 개의 링크 순서가 곧 원래 순서다.
- U08: 너무 일찍 끝난 판의 결과 화면에서 정보 칸의 초당 피스도 `—`. 브라우저 시험 1개 추가(고치기 전 실패 확인).

### 측정

| 항목 | 전 | 후 |
| --- | --- | --- |
| `js/main.js` 줄 | 3,064 | 2,941 |
| 앱 `<style>`(바이트 비교) | 99,127바이트 | 바이트까지 같음 |
| 견본 `<style>`(테마·퍼즐 목표) | — | 둘 다 바이트까지 같음 |
| 단위 시험 | 366 | 369 |
| 브라우저 시험 | 164 | 165/165 (로컬 4코어 183초, 1회) |

CSS 비교는 U08 커밋 전후와 무관하다(U08은 CSS를 바꾸지 않는다).

### 남긴 일

- `main.js`의 다른 부분은 정리하지 않았다(R2 이후).
- `docs/PLAN.md`와 과거 검수 문서의 `game.css`·`components.css` 언급은 당시 기록이라 그대로 뒀다.

### 미검증

CI, 실기기, Safari·Firefox. `daily-puzzle-preview.html`은 나눈 CSS를 링크하지 않아 바꾸지 않았다.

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

위 측정은 `TZ=Etc/GMT+12`(날짜 12-25)로 돌린 값이다. 날짜를 고정한 뒤에는 TZ를 바꾸지 않고 12-26에 다섯 검사를 통과했다.

CI 시간(브라우저 작업, 각 1회): main 5분 50초 → PR #127 4분 14초.

### 남긴 일 (고치지 않았다)

- **오늘의 퍼즐 생성 시간이 날짜에 따라 몇 초 걸린다(제품 문제).** 2026-12-20부터 40일 중 4일이 3초를 넘고,
  12-26은 7.4초다(조율 세션에서 잰 값). UI 검수는 `ui-audit.test.mjs`에서 날짜를 2026-12-25로 고정해 이 영향을 받지 않는다.
  제품 코드는 고치지 않았다.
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
