# 구조·UI 개선 인수인계

[설계서](REDESIGN_BLUEPRINT.md) §4의 세션마다 적는다.

## R4 판 흐름 구조 (2026-12-27)

기준 커밋: `ef6b956`. 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 안전망 `tools/flow-snapshot.mjs`를 먼저 커밋했다(`e4d2a4b`). 빌드한 앱을 46개 흐름(276개 기록)으로 몰며 body·DOM·보드 그림 해시·
  포커스·알림·효과음·진동·localStorage를 남긴다. `node tools/flow-snapshot.mjs --out=a.json`(약 2분), `--diff=a.json,b.json`은 첫 다른 곳만.
  판 만들기 도우미는 `result-snapshot.mjs`에서 가져온다(직접 실행할 때만 기록하게 했다).
- `js/app/session.js`: 판 상태의 단일 소유자. 리플레이·장면 연습에 넘기던 getter/setter 객체가 이 객체가 됐다.
- `js/app/run.js`: `setScreen`·`showPanel`·`toMenu`·`start`·`startRace`·`startTimeShift`·일시정지·재개·확인·나가기·중간에 그만둔 판의 업적.
- `js/app/loop.js`: `advanceRun`·`tick`·`frame`. 매 프레임 경로에 새 할당·DOM 조회 없음.
- `js/app/system-input.js`: `handleSystem`·`handlePadMenu`.
- 모드 술어(`hasHintControls` 등)와 대전 상대 이름은 `js/app/mode-views/traits.js`.
- 화면·동작·문구·저장 형식, 기존 시험의 기대값, 모듈 층 목록은 바꾸지 않았다. `hidden` 대입 목록은 경로만 옮겼다(총 개수 같음).

### main.js에 남긴 것과 이유

- `backList`(돌아갈 목록): 화면 모듈 8개를 연다. 옮기면 그만큼 인자가 는다. `mode-views/`로 옮길 때 함께 정하면 된다.
- `finish`와 결과 버튼(`data-action`, 시간차 판정·공유·되감기): R2가 나눈 영역이고 저장 대상 인자가 20개를 넘는다.
- 이어서 하기 hooks(`prepare`·`restored` 등): 루프·흐름·리플레이·장면 연습·편집기를 잇는 조립이다.
- `blur`·`visibilitychange`·`pagehide` 리스너와 리플레이·장면 연습의 `keydown`: 키보드·터치 모듈 리스너와의 등록 순서를 바꾸지 않았다.
- 힌트·되돌리기·제스처·터치 적용·첫 스프린트 안내, 규칙 선택, 설정·백업·링크 진입: 이번 범위 밖.

### 설계와 다르게 한 것 · 검토할 점

- `createRun`은 31개, `createLoop`는 30개를 주입받는다. 시작·루프가 실제로 쓰는 것이라 묶음 객체로 감추지 않았다.
  뒤에 만들어지는 모듈(리플레이·장면 연습·되돌리기 등)은 `createRun`에 "부를 때 찾는" 함수로 넘긴다.
- `setScreen`·`showPanel`·`toMenu`도 `run.js`에 뒀다(화면 전환을 따로 둘 파일이 설계에 없다).

### 측정

| 항목 | 전 | 후 |
| --- | --- | --- |
| `js/main.js` 줄 | 2,305 | 1,767 |
| `app/session` · `run` · `loop` · `system-input` 줄 | — | 66 · 519 · 191 · 118 |
| 배포본 | 676.2 KB (JS 544.3) | 682.1 KB (JS 550.3) |
| 단위 · 브라우저 시험 | — | 382/382 · 189/189 |
| 흐름(276) · 결과(92) · 홈(18) 스냅숏 | — | 전후 바이트 동일 |

### 남긴 일 · 미검증

- 옮기며 새로 확인한 결함은 없다.
- CI, 실기기, Safari·Firefox, 화면 읽기, 실제 게임패드, 루프 성능 측정.
- 흐름 스냅숏은 AudioContext·게임패드·`document.hidden`을 흉내 낸 것이다(효과음은 음높이 순서만). 달리기의 "재현할 수 없어요" 알림,
  다른 창이 저장된 판을 바꾼 경우, 저장 실패, `#pack=`·`#puzzle=`·`#daily=`·`#rules=` 링크 진입, 밀린 구간 연습의 진행(추천 연습은
  피네스 장면만), 캔버스 되감기 애니메이션은 덮지 않는다.

## U3 좁은 세로 플레이 화면 (2026-12-27)

기준 커밋: `26a6f0b`. 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 폭 720px 이하 세로의 카운트다운·플레이·일시정지: 머리글 52 → 46px, 위아래 여백·머리글 아래 간격 16 → 8px. 줄인 30px는 `--chrome-save`로 모든 모드의 보드에 더한다(`css/stage.css`).
- 터치 버튼 방식의 첫 스프린트 안내 화면만 안내 몫의 남는 30px를 더 보드에 준다.
- 터치 버튼 방식: 머리글의 일시정지·도움말·설정을 빼고 일시정지 카드에 `#pause-help`·`#pause-settings`. 닫으면 연 버튼으로 포커스.
- 터치 일시정지·다시 시작의 `touchend` 합성 click을 막았다(`input/touch.js`). 막지 않으면 작은 화면에서 새로 뜬 카드의 "설정"이 손가락 아래에서 눌린다. 버튼은 `pointerdown`에 동작하므로 그대로다.
- 터치 도움말 표의 열 폭을 고쳤다(`css/daily-help.css`, 영어 390px에서 "Overlapping squares"가 넘치던 기존 문제. 새 검수가 도움말을 열며 드러났다).

### 바꾼 시험과 이유

- `resume`(첫 스프린트 작은 터치 화면), `rules`(규칙 원정): 머리글 일시정지가 없어져 `[data-touch="PAUSE"]`로 연다. 단언은 그대로.
- 새 `tests/browser/play-screen.test.mjs`(4개). UI 검수 순회는 터치 화면에서 버튼·제스처 두 방식의 판·일시정지·카드 도움말·설정을 돈다.

### 측정 (`tools/ui-baseline.mjs`)

| 게임 보드(px) | 1440×900 | 390×844 | 360×640 | 844×390 |
| --- | --- | --- | --- | --- |
| 전 | 709×780 | 321×504 | 191×300 | 296×326 |
| 후 | 709×780 | 356×559 | 229×360 | 296×326 |

- 제스처 방식 첫 스프린트: 360×640 275×432 → 294×462, 390×844는 356×559 그대로. 그 밖의 값은 §1.2 표와 같다.
- 1440×900·844×390의 머리글·보드·정보 칸·터치 버튼 위치와 크기는 전후 같다.
- 360×640·390×844에서 모드 22종 × 두 조작 방식을 전후로 비교: 페이지가 전보다 길어진 곳, 보드가 작아진 곳, 새 검수 문제 없음.

### 설계와 다르게 한 것

- 터치 버튼은 크기·가로 위치는 같지만 보드가 커진 만큼 아래로 내려간다(360×640에서 38px, 390×844에서 33px). 화면 안에 있다.

### 남긴 일 (전부터 있던 것)

- 360×640에서 자유 연습·일부 레슨·리플레이는 U3 전부터 페이지 스크롤이 생긴다(길이는 그대로).
- 좁은 화면의 일시정지 막은 머리글까지 덮는다. 제스처 방식은 일시정지 중에 도움말·설정을 열 수 없고, 판 중에 머리글에서 연다.

### 미검증

- CI, 실기기, Safari·Firefox, 화면 읽기, 게임패드 실기(카드의 새 버튼은 `#pause` 안 `button`이라 순회 대상).

## U2 홈 세 탭 (2026-12-27)

기준 커밋: `69a0e33`. 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 첫 화면을 **플레이 | 퍼즐·연습 | 기록** 세 탭으로 나눴다(`index.html`, `ui/home.js`, `css/home*.css`). 구성은 DESIGN_SYSTEM.md "화면".
- 탭 줄은 `segmented`, 고른 탭은 `#menu[data-tab]` + CSS. 저장하지 않는다. 판·규칙 상태는 `main.js` 그대로다.
- 대화상자·게임에서 돌아오면 그 탭을 열고 줄에 포커스(`home.reveal`·`focus`).
- "연습·기록" 건너뛰기 링크와 `.home-shortcuts`를 없앴다. `#active-rules`는 글자로 남겼다.
- 원정 대화상자를 닫은 뒤 포커스가 사라지던 기존 경합을 고쳤다(`returnFocus`가 보이지 않는 포커스도 잃은 것으로 본다).

### 바꾼 시험과 이유

- 다른 탭으로 옮긴 조작은 `openHomeTab`·`clickHome`·`tapHome`(`tests/helpers/ui-scenarios.mjs`)으로 연다. UI 검수는 세 탭을 모두 돈다.
- 확정 구성 때문에 단언이 바뀐 것:
  - `controls`: "다른 모드" 줄 수 7 → 5(원정·오늘의 도전이 빠졌다).
  - `layout` 320×568: "스프린트가 첫 화면에 보임" → "규칙 카드가 스프린트 위, 처음 포커스는 스프린트"(오늘·규칙이 모드 위).
  - `layout`: 시간차 줄의 `nav` → `[data-panel="learn"]`, `.home-side` 두 블록 → 기록 탭 두 블록,
    흔들림 비교 대상 `#watch-last` → `#home-tabs`.
  - `puzzle-editor`: `.home-tools-link` 건너뛰기 → 퍼즐·연습 탭 누르기.
  - `versus-daily`: 홈의 오늘의 도전 줄에서 "모두 같은 블록 순서"를 뺐다(대화상자 문구는 그대로).
- 새 시험 `tests/browser/home.test.mjs`(11개). `openPage`에 `isMobile` 선택지를 더했다.

### 검토 반영 (화면 두 가지)

- 680px 이하 모드 줄은 최고 기록·승수를 제목 줄 오른쪽에 둔다(`menuRow`의 `titleMeta`, `.menu-row-title-meta`).
- "오늘" 제목은 화면 읽기에만 남기고 설명을 `{date} · {mode}` / `{date} · 새 퍼즐`로 줄였다.
- 낮은 가로 화면(높이 520px 이하)은 플레이 탭 두 칸. `.play-side`(오늘 · 규칙)는 그 밖에서는 `display: contents`.
- `.menu-row-stacked`의 빈 가운데 칸을 없애고 사이를 좁혔다(360px에서 첫 모드 줄이 첫 화면에 들게).

### 측정 (`tools/ui-baseline.mjs`, 저장 기록 없음)

| 항목 | 1440×900 | 390×844 | 360×640 | 844×390 |
| --- | --- | --- | --- | --- |
| 홈 높이 전 → 후(안내 열림, px) | 900 → 900 | 1,290 → 847 | 1,325 → 882 | 756 → 484 |
| 첫 화면 조작 / 전체, 전 → 후 | 32/32 → 25/25 | 27/32 → 20/25 | 16/32 → 16/25 | 12/31 → 18/25 |
| 안내 닫은 뒤 플레이 탭 | 900 | 844 | 739 | 410 |
| 안내 닫은 뒤 퍼즐·연습 · 기록 탭 | 900 | 844 | 640 | 390 |

- 후의 "전체"는 플레이 탭에서 센 수다.
- 최고 기록·전적과 이어 할 판이 있을 때(ko·en, 모던·맞춤): 390×844 플레이 탭 844(스크롤 0).
  첫 모드 줄 아래 끝은 360×640에서 628px 이하, 844×390에서 301px 이하.
- 홈 스냅숏(18): 게임 중 정보 칸은 `#menu` DOM(첫 화면에서 포커스를 가진 모드 줄의 class 포함)과
  연습 뒤 홈 스크롤 값(447 → 0)만 다르다. 결과 스냅숏(92)은 바이트 동일.

### 설계와 다르게 한 것

- 영어 탭 이름 `퍼즐·연습`은 좁은 화면에 맞춰 "Practice".
- 규칙 원정은 도구 줄이 되어 설명 문구를 지웠다.

### 미검증

- CI, 실기기, Safari·Firefox, 화면 읽기.

## R3 홈·정보 칸 구조 (2026-12-26)

기준 커밋: `31321f5`(`main`). 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 홈·정보 칸 스냅숏 `tools/home-snapshot.mjs`를 먼저 커밋했다(`0df824e`, 브라우저 쪽은 `home-snapshot-page.mjs`).
  `node tools/home-snapshot.mjs --out=a.json`: 18개 경우의 문서 DOM·속성·포커스·localStorage.
- `js/ui/home.js`: 모드 목록(모드·CPU 대전·원정·오늘의 도전 줄), 규칙 탭·규칙 칸·설명, 퍼즐·업적·시간차 진행도,
  알림 줄(`createMenuNotice`), 돌아올 자리의 포커스(`focus`·`row`).
- `js/ui/hud.js`: 정보 칸 갱신, 목표 문구, `setText`, `showModeHud`, 달리기 진행 막대, 정보 칸 높이 재기, 구간 앞섬 강조.
- 판·규칙 상태는 `main.js`에 남고, 두 모듈은 읽는 함수와 동작 콜백을 받는다.
- 화면·동작·문구, 시험 기대값, 모듈 층 목록, `hidden` 대입 목록은 바꾸지 않았다.

### 설계와 다르게 한 것

- 스냅숏 도구는 200줄 안쪽을 두 파일로 나눠 지켰다(192 + 146줄).
- 환영 카드(`#welcome`)는 설정(소리)을 바꾸므로 `main.js`에 남겼다. "이어서 하기" 버튼은 계속 `run-saver.js`가 그린다.

### 측정

| 항목 | 전 | 후 |
| --- | --- | --- |
| `js/main.js` 줄 | 2,608 | 2,284 |
| `ui/home.js` · `ui/hud.js` 줄 | — | 279 · 201 |
| 배포본 | 668.9 KB (JS 541.7) | 670.3 KB (JS 543.0) |
| 단위 · 브라우저 시험 | — | 382/382 · 174/174 |
| 홈 스냅숏(18) · 결과 스냅숏(92) | — | 전후 바이트 동일 |

### U2가 손댈 곳

- `ui/home.js`의 `render`(탭별 목록), `focus`(고른 탭을 먼저 열고 줄에 포커스), `row`, `index.html`, `css/home.css`.
  탭 선택은 `createHome` 안에 두면 `main.js`는 그대로다.
- `main.js`에 남은 홈 관련 연결: `open-*` 버튼과 대화상자 닫힘 포커스(`returnFocus`, id를 유지하면 그대로),
  `edit-rules`·`active-rules`, 게임패드 이동의 `#more-modes:not([open])` 선택자(`handlePadMenu`),
  숨은 탭 안의 버튼을 고르지 않는지 확인할 것.

### 남긴 일 · 미검증

- 옮기며 새로 확인한 결함은 없다.
- CI, 실기기, Safari·Firefox, 화면 읽기. 스냅숏은 캔버스 그림을 비교하지 않는다. 달리기 "재현할 수 없어요" 알림, 장면 연습 구간 진행은 스냅숏에 없다.

## U1 결과 화면 (2026-12-26)

기준 커밋: `01a94bc`(`main`). 브랜치 `claude/eager-curie-3indns`.

### 한 일

- 결과 카드를 §3.4대로 바꿨다: 큰 수치 → 세 칸 → 접힌 "자세히"(나머지 줄·구간 기록·같은 순서·달리기·통계) → 주 버튼 → 모드별 재도전·연습 → 보조 한 줄.
  구성은 `docs/DESIGN_SYSTEM.md` "결과 카드". 세 칸 고르기는 `js/app/mode-views/`(순수 함수).
- "너무 일찍 끝난 판" 안내: 문구를 "…리플레이를 남기지 않아요"로 바꾸고, 리플레이가 원래 남았을 판에만 보인다(R2 "남긴 일"의 둘째).
- 게임패드: "자세히" 요약도 고를 수 있고, 접힌 `<details>` 안 버튼은 고르지 않는다(전에는 보이지 않는 "같은 순서로 다시"에 포커스가 갈 수 있었다).
- 결과 CSS 네 파일과 `stage-landscape`·`compact-overrides`의 결과 규칙을 `css/results.css` 하나로 모았다.
- `tests/browser/results.test.mjs` 8개(네 크기). 스냅숏 도구는 구간 기록 요약 선택자만 전후 겸용으로 바꿨다.

### 설계와 다르게 정한 것

- 세 칸 표에 없는 경우: 퍼즐(쓴 피스·줄·깬 단계/날짜), 시간차(첫/두 번째 플레이 `수/턴`·줄·완료 단계), 전투 레슨(받은 쓰레기·줄·시간), 연습·원정·레슨(줄·피스·시간).
- 큰 수치와 같은 칸은 "피스"로 바꾼다(무한: 줄, 마스터: 레벨, 생존: 시간). 원정·연습처럼 이미 "피스" 칸이 있으면 줄이 겹쳐도 그대로 둔다.
- Sprint 최고 기록에 구간이 없으면 "최고 기록 대비"는 이전 최고 시간과의 차이(Dig와 같은 계산).

### 남긴 일 (고치지 않았다)

- 너무 일찍 끝난 판이 기록표에는 남고 "새 기록" 배지가 함께 보인다(R2에서 적은 것, 저장 동작은 바꾸지 않았다).
- U08(결과 카드는 "—"인데 HUD는 값)은 R1에서 고쳤고 이번에 손대지 않았다.

### 미검증

CI, 실기기, Safari·Firefox, 화면 읽기 프로그램, 실제 게임패드.

## R2 결과 구조 (2026-12-26)

기준 커밋: `c255700`(`main` `22d7783` + 설계서 커밋 1개). 브랜치 `claude/eager-curie-3indns`. `session.js`는 R4.

### 한 일

- `tools/result-snapshot.mjs`(먼저 커밋 `e67d3e7`, 뒤에 경우 보강): 빌드한 앱에서 결과 화면의 DOM·포커스·화면 읽기 문구·localStorage를
  JSON으로 남긴다. 난수·시계·프레임을 고정해 같은 코드면 바이트까지 같다. `node tools/result-snapshot.mjs --out=a.json`(약 40초).
- `finish()`를 셋으로 나눴다: `js/app/finish.js`(`closeRun`·`saveResult`, 저장 순서 그대로) → `js/app/result-model.js`(순수 함수) →
  `js/ui/results.js`(그리기, 동작은 콜백). 모드 종류별 결과 줄과 버튼 이름은 `js/app/mode-views/`.
- `tests/unit/result-model.test.mjs` 10개. `hidden` 대입 목록은 8개를 `main.js`에서 `ui/results.js`로 경로만 옮겼다(총 개수 같음).
- 화면 문구·동작·기존 시험의 기대값·모듈 층 목록은 바꾸지 않았다.

### 측정

| 항목 | 전 | 후 |
| --- | --- | --- |
| `js/main.js` 줄 | 2,941 | 2,600 |
| `finish()` 줄 | 276 | 77 |
| 배포본 | 664.1 KB (JS 536.9) | 667.5 KB (JS 540.3) |
| 단위 시험 | 369 | 379/379 |
| 브라우저 시험 | 165 | 165/165 (로컬 4코어 155초, 1회) |
| 스냅숏 | 92개 경우 | 전후 diff 0 |

### 스냅숏 범위

- 92개 경우: Sprint(깸·일찍 끝남·중간·첫 판, 최고 기록 있음/없음/10위 밖, 다시 보기·구간·추천 연습·달리기·같은 순서), 파내기, 울트라, 마라톤,
  무한(현재·이전 규칙), 마스터, 생존, 오늘의 도전, 맞춤 규칙, 업적, CPU 대전, 달리기(내 기록·친구·링크), 퍼즐(깸·실패·복기 연습),
  오늘의 퍼즐, 받은 퍼즐, 시험 플레이, 퍼즐 팩(저장 실패 포함), 시간차(1·2·3·8단계·완주·실패·한 수 체험·친구 도전·저장 실패),
  연습 레슨(입문·제스처·피네스·파내기·빌드·전투), 원정, 영어 화면 5개.
- 대부분은 "이어서 하기"용 입력 기록을 저장해 두고 마지막 한 걸음만 누른다. 메뉴에서 곧장 시작하는 경로는 일부만 다룬다.
- 못 다룸: 마스터 완주(레벨 999), 규칙 시험 플레이(결과 없이 편집기로 돌아감), 제스처 레슨 성공, 전투 3단계, 파내기 2~6단계와
  빌드 2단계, 원정 2~12단계의 성공, 시간차 4~7단계, 카운트다운이 있는 설정, 터치 화면 크기.

### 남긴 일 (고치지 않았다)

- **너무 일찍 끝난 판이 기록표에는 남는다.** 울트라·마라톤에서 0줄로 막혀도 점수가 있으면 `records.add`가 되고, "새 기록" 배지와
  "마지막 판으로 남기지 않아요" 안내가 함께 보인다(스냅숏 `ultra-over`, `marathon-over-menu`).
- **리플레이가 원래 없는 판에도 "공유하지 않고 마지막 판으로 남기지 않아요"가 보인다.** 연습 레슨 실패(`noReplay`)와 CPU 대전
  (대전은 길게 해도 마지막 판으로 남기지 않는다)의 짧은 판(`lesson-finesse-1-fail`, `versus-lose`).
- 되감기 전 판정 문구(`checkTimeShiftRecord`)는 `finish()` 밖이라 `main.js`에 남겼다.

### 미검증

CI, 실기기, Safari·Firefox, 화면 읽기.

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
