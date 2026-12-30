# 기능 지도

고칠 기능 → 먼저 열 파일 → 확인할 시험. 파일 배치 설명은 [설계서 §2.1](../REDESIGN_BLUEPRINT.md), UI 규범은
[DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md). 경로는 저장소 루트 기준이다. 파일을 옮기거나 더하면 이 표도 고친다.

## 뼈대

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 조립(저장소·렌더러·화면 모듈 잇기) | `js/main.js` `index.html` | `tests/browser/controls.test.mjs` |
| 판 상태 · 시작·일시정지·확인·나가기 | `js/app/session.js` `js/app/run.js` | `tests/browser/controls.test.mjs` `tests/browser/resume.test.mjs` |
| 게임 루프 | `js/app/loop.js` | `tests/browser/controls.test.mjs` `tests/unit/highspeed.test.mjs` |
| 키·터치·게임패드 | `js/app/system-input.js` `js/input/keyboard.js` `js/input/touch.js` `js/input/gestures.js` `js/input/gamepad.js` | `tests/unit/handling-safety.test.mjs` `tests/browser/handling.test.mjs` `tests/unit/keymap.test.mjs` `tests/unit/gestures.test.mjs` `tests/unit/dig-gamepad.test.mjs` `tests/browser/play-screen.test.mjs` |
| 터치 버튼 크기·좌우 바꾸기·배치 미리보기(`body[data-touch-size]`·`.touch-swap`, 자리는 `grid-area`) | `js/ui/settings/touch-layout.js` `css/stage-hud.css` `css/stage-landscape.css` `css/settings.css` `js/main.js`(`applyTouch`) | `tests/browser/touch-layout.test.mjs` `tests/unit/settings.test.mjs` `tests/unit/backup.test.mjs` |
| 브라우저 뒤로가기 | `js/app/back-guard.js` | `tests/browser/long-screens.test.mjs` |
| 링크 진입(`#…`) | `js/app/link-import.js` `js/app/links.js` | `tests/browser/replay.test.mjs` `tests/browser/rules.test.mjs` `tests/browser/puzzle-play.test.mjs` `tests/browser/versus-daily.test.mjs` |
| 빌드·배포본·오프라인 | `tools/build.mjs` `tools/inline-html.mjs` `tools/sw-template.js` | `tests/browser/build.test.mjs` `tests/browser/pages.test.mjs` `tests/unit/inline-html.test.mjs` |

## 화면

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 첫 화면(세 탭·모드 줄·규칙 카드) | `js/ui/home.js` `css/home.css` `css/home-responsive.css` | `tests/browser/home.test.mjs` `tests/browser/layout.test.mjs` |
| 정보 칸(HUD) | `js/ui/hud.js` `css/stage-hud.css` | `tests/browser/layout.test.mjs` `tests/browser/records.test.mjs` |
| 플레이 화면·일시정지 카드 | `css/stage.css` `css/stage-landscape.css` `js/app/run.js` | `tests/browser/play-screen.test.mjs` `tests/browser/layout.test.mjs` |
| 결과: 저장 → 모델 → 그리기 | `js/app/finish.js` `js/app/result-model.js` `js/ui/results.js` `js/app/mode-views/index.js` | `tests/browser/results.test.mjs` `tests/unit/result-model.test.mjs` `tests/unit/finish.test.mjs` |
| 결과 이미지(결과 "자세히"의 "이미지 저장", 파일 공유가 되면 "이미지 공유"). 1080×1350 PNG, 지금 테마의 보드 색 | `js/app/result-image.js` `js/render/result-image.js` `js/ui/results.js`(`renderImageButtons`) | `tests/browser/result-image.test.mjs` `tests/unit/result-image.test.mjs` |
| 도움말 | `js/ui/help.js` | `tests/browser/controls.test.mjs` `tests/browser/play-screen.test.mjs` |
| 모드 안내 창(첫 화면 "모드 안내"·일시정지 "이 모드 설명"). 새 모드는 글에 항목을 더한다 | `js/ui/mode-guide.js` `js/ui/mode-guide-text.js` | `tests/browser/mode-guide.test.mjs` `tests/unit/mode-guide.test.mjs` |
| 컨트롤(버튼·입력)·대화상자 틀 | `js/ui/components.js` `js/ui/select.js` `js/ui/dialog-frame.js` `css/controls.css` | `tests/unit/design-rules.test.mjs` `tests/browser/ui-audit.test.mjs` |

## 모드

모드 정의의 시작은 `js/modes/index.js`다.

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 분량 고르기(스프린트 20·40·100줄, 파내기 5·10·18·100줄) | `js/modes/index.js` `js/storage/mode-amounts.js` `js/ui/home.js` | `tests/browser/mode-amounts.test.mjs` `tests/unit/mode-amounts.test.mjs` |
| 시작 레벨 고르기(마라톤·무한 1·5·10·15, 레벨마다 모드 id `marathon5`…가 달라 기록·리플레이가 따로, 랭크·모드 업적은 레벨 1만) | `js/modes/index.js`(`START_LEVELS`) `js/storage/mode-amounts.js` `js/ui/home.js` | `tests/browser/start-level.test.mjs` `tests/unit/start-level.test.mjs` |
| 콤보 레이스 · TSD 도전 · 퍼펙트 클리어 연속 | `js/modes/challenges.js` | `tests/browser/challenges.test.mjs` `tests/unit/challenges.test.mjs` `tests/unit/relaxed.test.mjs` |
| 사라지는 블록(고정 시각은 모드, 흐려지기는 그리기) | `js/modes/challenges.js`(`VANISH`) `js/render/vanish.js` `js/render/canvas.js` | `tests/browser/vanish.test.mjs` `tests/unit/vanish.test.mjs` |
| 몰아 지우기(게이지·발동 입력 `BTN.BURST`·멈춘 중력·바닥에 모이는 줄) | `js/modes/burst.js` `js/core/engine.js` `js/core/board.js` `js/input/keymap.js` `js/ui/hud.js` | `tests/unit/burst.test.mjs` `tests/browser/burst.test.mjs` `tests/unit/gestures.test.mjs` |
| 느긋한 무한(판 상태 저장, 기록·리플레이 없음) | `js/modes/relaxed.js` `js/storage/relaxed-board.js` `js/app/run-saver.js` | `tests/browser/relaxed.test.mjs` `tests/unit/relaxed.test.mjs` |
| CPU 대전 | `js/modes/versus.js` `js/ui/versus.js` `js/ai/bot.js` | `tests/browser/versus-daily.test.mjs` `tests/unit/versus.test.mjs` |
| 생존전(CPU 여러 명·대상 입력 `BTN.TARGET`·KO 배지·순위·전적) | `js/modes/melee.js` `js/ui/melee.js` `js/app/mode-views/melee.js` `js/storage/melee-stats.js` `css/melee.css` | `tests/unit/melee.test.mjs` `tests/browser/melee.test.mjs` |
| 발동·대상 바꾸기 방법 안내(지금 조작 수단별 문구·읽기 알림) | `js/app/activation-hint.js` `js/main.js`(`currentControls`) | `tests/browser/activation-hint.test.mjs` |
| 오늘의 도전 | `js/modes/daily.js` `js/ui/daily.js` | `tests/browser/versus-daily.test.mjs` `tests/unit/daily.test.mjs` |
| 오늘의 퍼즐 | `js/modes/daily-puzzle.js` `js/modes/daily-puzzle-generation.js` `js/ui/daily-puzzle.js` `js/app/solver.js` | `tests/browser/daily-puzzle.test.mjs` `tests/unit/daily-puzzle-preview.test.mjs` `tests/unit/daily-puzzle-solver.test.mjs` |
| 연습·레슨 | `js/modes/practice.js` `js/ui/practice.js` | `tests/browser/practice.test.mjs` `tests/unit/practice.test.mjs` |
| 규칙 원정 | `js/modes/expedition.js` `js/ui/expedition.js` | `tests/browser/rules.test.mjs` `tests/unit/expedition.test.mjs` |
| 시간차 | `js/modes/time-shift.js` `js/ui/time-shift.js` `js/ui/time-shift-track.js` | `tests/browser/time-shift.test.mjs` `tests/unit/time-shift.test.mjs` |

## 퍼즐

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 퍼즐 목록·풀이·복기 | `js/ui/puzzles.js` `js/modes/puzzles.js` `js/app/puzzle-review.js` `js/app/puzzle-goal-hud.js` | `tests/browser/puzzle-play.test.mjs` `tests/unit/puzzles.test.mjs` |
| 퍼즐 편집기 | `js/ui/puzzle-editor.js`와 `js/ui/puzzle-editor/`(`model` `board` `pieces` `check` `info` `share` `layout`) | `tests/browser/puzzle-editor.test.mjs` `tests/browser/long-screens.test.mjs` `tests/unit/puzzle-edit.test.mjs` |
| 풀이기 | `js/modes/puzzle-solver.js` `js/app/solver.js` `js/workers/solver.js` | `tests/unit/puzzle-hint.test.mjs` `tests/unit/solver-worker-bundle.test.mjs` |
| 퍼즐 팩 | `js/ui/puzzle-packs.js` `js/storage/puzzle-packs.js` | `tests/browser/puzzle-play.test.mjs` `tests/unit/puzzle-packs.test.mjs` |

## 설정·규칙·기록

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 설정 | `js/ui/settings.js`와 탭별 `js/ui/settings/`(`control` `visual` `access` `bindings` `data`) `js/storage/settings.js` | `tests/browser/settings.test.mjs` `tests/unit/settings.test.mjs` |
| 맞춤 규칙 편집·공유 | `js/ui/rules.js` `js/rules/presets.js` `js/rules/share.js` | `tests/browser/rules.test.mjs` `tests/unit/share.test.mjs` `tests/unit/rule-slots.test.mjs` |
| 판 중 피네스 알림 · 정보 칸 실시간 수치 | `js/modes/finesse-alert.js` `js/app/loop.js` `js/ui/hud.js` | `tests/browser/finesse-alert.test.mjs` `tests/unit/finesse-alert.test.mjs` |
| 기록·통계 | `js/ui/records.js` `js/ui/stats.js` `js/storage/records.js` | `tests/browser/records.test.mjs` `tests/unit/modes-records.test.mjs` |
| 기록 추이 그래프(모드×규칙 최근 50판, 기록표에 넣는 판만) | `js/storage/trend.js` `js/ui/trend-chart.js` `js/ui/records.js` `js/app/finish.js` `css/records.css` | `tests/unit/trend.test.mjs` `tests/browser/records.test.mjs` |
| Master 구간 시간 · 최고 구간 | `js/modes/index.js`(`sections`) `js/storage/section-bests.js` `js/app/result-model.js` `js/ui/hud.js` | `tests/browser/sections-totals.test.mjs` `tests/unit/sections-totals.test.mjs` |
| 누적 통계(끝난 판의 합) | `js/storage/play-totals.js` `js/app/finish.js` `js/ui/records.js` | `tests/browser/sections-totals.test.mjs` `tests/unit/sections-totals.test.mjs` |
| 업적 | `js/ui/achievements.js` `js/storage/achievements.js` | `tests/browser/long-screens.test.mjs` `tests/unit/achievements.test.mjs` |
| 리플레이·공유·장면 연습 | `js/app/replay-player.js` `js/replay/replay.js` `js/ui/share.js` `js/app/scene-practice.js` | `tests/browser/replay.test.mjs` `tests/browser/handling.test.mjs` `tests/unit/replay.test.mjs` `tests/unit/analyze.test.mjs` |
| 저장소 · 이어서 하기 · 백업 | `js/storage/store.js` `js/app/run-saver.js` `js/storage/suspended-run.js` `js/app/backup.js` `js/storage/backup.js` | `tests/browser/resume.test.mjs` `tests/browser/settings.test.mjs` `tests/unit/backup.test.mjs` `tests/unit/progress.test.mjs` |
| 화면 꺼짐 방지(플레이·카운트다운·다시 보기 재생 중에만) | `js/app/wake-lock.js` `js/app/loop.js`(`frame`) | `tests/browser/wake-share.test.mjs` |
| 기기 공유창("링크 복사" 옆 "공유", `navigator.share`가 있을 때만) | `js/ui/share-sheet.js` `css/dialog.css`(`.share-send`) | `tests/browser/wake-share.test.mjs` |

## 그리기·소리·문구

| 기능 | 시작 파일 | 시험 |
| --- | --- | --- |
| 보드 그리기·테마 | `js/render/canvas.js` `js/render/themes.js` `js/ui/theme-picker.js` | `tests/unit/visual.test.mjs` |
| 효과음 | `js/audio/sfx.js` `js/audio/sound-sets.js` | `tests/unit/sfx.test.mjs` `tests/browser/sfx-waveform.test.mjs` `tests/browser/sfx-realtime.test.mjs` |
| 영어 문구 | `js/i18n/index.js` `js/i18n/en.js` | `tests/unit/i18n.test.mjs` |

## 견본 페이지(저장소 루트, 게임과 따로)

| 페이지 | 시작 파일 | 시험 |
| --- | --- | --- |
| 테마 견본 | `theme-preview.html` `js/theme-preview/main.js` `tools/build-theme-preview.mjs` | `tests/browser/theme-preview.test.mjs` |
| 퍼즐 목표 견본 | `puzzle-goal-preview.html` `js/puzzle-goal-preview/main.js` `tools/build-theme-preview.mjs` | `tests/browser/puzzle-goal-preview.test.mjs` |
| 오늘의 퍼즐 견본 | `daily-puzzle-preview.html` `js/daily-puzzle-preview/main.js` `tools/build-daily-puzzle-preview.mjs` | `tests/browser/daily-puzzle-preview.test.mjs` `tests/unit/daily-puzzle-preview.test.mjs` |

## 화면 동작을 옮길 때 쓰는 스냅숏 도구

전후 결과를 비교한다: `tools/flow-snapshot.mjs`(판 흐름) · `tools/result-snapshot.mjs`(결과) · `tools/home-snapshot.mjs`(첫 화면·정보 칸) ·
`tools/dialog-snapshot.mjs`(설정·편집기) · `tools/ui-baseline.mjs`(네 화면 크기 측정).
