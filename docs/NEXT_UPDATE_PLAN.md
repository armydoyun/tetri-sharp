# 다음 업데이트 설계서: 격차 분석과 순서

- 상태: **제안 — 확정 전. 확정하기 전에는 구현을 시작하지 않는다.** (2026-12-29)
- 기준: `main` `947a815`. 현재 기능은 README가 아니라 코드로 확인했다(업적은 36개, `js/storage/achievements.js`).
- 진행: 설계서 → 하위 세션 하나가 PR 하나 → 인수인계. PR·머지는 요청·승인이 있을 때만.
- 상표·이름·음악·아트·캐릭터는 가져오지 않는다. 아래의 다른 게임 이름은 출처를 가리키는 데만 쓰고, 앱 화면에는 일반 명칭만 쓴다.

## 1. 지금 있는 것 (비교의 바탕)

| 영역 | 있는 것 | 코드 |
|---|---|---|
| 모드 | 40줄 · 150줄 · 2분 · 레벨 999(20G) · 쓰레기 10줄 · 생존 · 무한, 오늘의 도전, CPU 1:1(7단계·성향 3종), 규칙 원정, 시간차 | `js/modes/` |
| 배우기 | 연습 7종, 입문·빌드·파내기·피네스 레슨, 퍼즐 70단계, 퍼즐 편집기·팩, 오늘의 퍼즐 | `js/modes/`, `js/ui/puzzles.js` |
| 규칙 | SRS/ARS/킥 없음, 생성기 5종, 고정 4종, 미노별 스핀, 중력·ARE, 프리셋 3 + 맞춤 10칸 | `js/rules/` |
| 조작 | DAS·ARR·SDF·DCD와 프리셋, IRS/IHS, 180°, 키·게임패드 변경, 터치 버튼·제스처 | `js/input/`, `js/storage/settings.js` |
| 되돌아보기 | 랭크, 업적 36, 기록표(상위 10, 리플레이 3), Sprint 구간·최근 20판, 판 통계, 리플레이 1·2·4배속·한 프레임·장면 표시, 내 기록과 달리기 | `js/ui/records.js`, `js/app/replay-player.js` |

## 2. 격차

상태: 없음 / 부족 / 있음. 크기: S(하위 세션 하나의 작은 PR), M(PR 하나), L(PR 둘 이상).
위험은 결정론·저장 형식·화면에 미치는 정도.

### 2.1 오프라인으로 되는 것

| # | 기능 | 있는 게임 | tetri-sharp | 사용자 가치 | 크기 | 위험 |
|---|---|---|---|---|---|---|
| G1 | 스프린트 거리 선택(20·100줄) | Jstris 20/40/100/1000[1], NullpoMino 20/40/100[2] | 부족: 40줄만 | 짧게 한 판, 길게 체력전 | S | 낮음: 새 모드 id |
| G2 | 파내기 분량 선택(18·100줄, "구멍이 줄마다 바뀌는" 치즈) | Jstris 치즈 10/18/100/무한[1], NullpoMino 5/10/18[2] | 부족: 10줄만 | 내려 파기 실력을 길이별로 | S | 낮음 |
| G3 | 콤보 레이스(가운데 4칸 우물, 줄이 다시 채워짐) | NullpoMino[2] | 없음 | 콤보 쌓기를 따로 겨룸 | M | 낮음~중간: 좁은 판 생성 |
| G4 | T-spin 더블 연속 도전(TSD 아닌 삭제면 끝) | Jstris 20TSD[3] | 부족: 연습에 깔아 준 TSD 자리만 | 스스로 쌓는 T-spin 기록 | S | 낮음 |
| G5 | 퍼펙트 클리어 연속(빈 판에서 시작, 실패하면 끝) | Jstris PC 모드[1], Tetris Effect All Clear[4] | 부족: 두 줄 마무리 연습·퍼즐만 | PC 셋업 반복과 기록 | M | 중간: 끝 판정 규칙을 정해야 함 |
| G6 | 느긋한 무한(속도 고정, 막히면 판만 비우고 계속, 판이 이어짐) | TETR.IO ZEN[5] | 부족: 무한은 빨라지고, 자유 쌓기는 중력 0·기록 없음 | 쉬면서 하기 | S | 낮음 |
| G7 | 시작 레벨 고르기(마라톤·무한) | NES판(시작 레벨 0~19)[6] | 없음 | 느린 앞부분 건너뛰기 | S~M | 중간: 기록을 레벨별로 나눠야 함 |
| G8 | 높이를 고른 파내기(시작 쓰레기 높이 0~5) | NES판 B-Type[6] | 부족: 파내기 10줄 고정 | 난이도 고르기 | S | 낮음 (G2에 합칠 수 있음) |
| G9 | 구간 시간 표시·구간 기록(Master 100레벨마다) | TGM[7] | 부족: 40줄 스프린트만 구간 | 오래 가는 모드에서 늘어난 곳이 보임 | M | 낮음: splits 일반화 |
| G10 | 고정 뒤 사라지는 블록(도전 모드) | TGM M-Roll[7], NullpoMino Phantom Mania[8] | 없음 | 숙련자 새 목표 | M | 중간: 그리기만 바꾸면 결정론 영향 없음. 리플레이·장면 연습에서의 표시 결정 필요 |
| G11 | 큰 블록(5×10) | Jstris·NullpoMino Big[1][8] | 없음 | 색다른 한 판 | M | 높음: 엔진 판 크기 |
| G12 | 시간 멈추고 몰아 지우기(게이지를 채워 발동) | Tetris Effect Zone[9] | 없음 | 긴 판의 절정, 큰 점수 | L | 높음: 엔진·입력 버튼·리플레이·테마 연출 |
| G13 | 아이템·방해 블록 모드 | Tetris Effect Mystery·Purify[4] | 없음 | 변주 | L | 높음 |
| G14 | 실수 하드 드롭 막기, 방향 바꿀 때 DAS 끊기, 소프트 드롭 우선 | TETR.IO[10] | 없음 | 억울한 실수 감소(특히 고속) | S~M | 중간: 조작 설정은 리플레이에 담김 → 끄면 지금 형식 그대로여야 함 |
| G15 | 판 중 피네스 실수 표시·소리·실수하면 다시 시작 | TETR.IO[11], Jstris[12] | 부족: 피네스 연습과 판 통계·리플레이 분석만 | 스프린트 연습의 핵심 도구 | M | 낮음: 판정기 있음(`js/modes/finesse.js`) |
| G16 | 플레이 중 실시간 수치(KPP·피네스 등 골라 보기) | TETR.IO Pro Mode[11] | 부족: PPS 중심 | 판 중에 속도·효율 확인 | S~M | 낮음: 좁은 화면 정보 칸 자리 |
| G17 | CPU 여러 명 생존전(대상 고르기·KO 배지) | Tetris 99 CPU Battle[13][14] | 없음: 1:1만 | 긴장감, 오래 갈 목표 | L | 높음: 봇 성능·좁은 화면·저장 |
| G18 | 같은 기기 2인 대전(키보드 나눠 쓰기·게임패드 2개) | Puyo Puyo Tetris[15] | 없음 | 옆 사람과 바로 대결 | L | 높음: 입력·화면 배치, 휴대폰 제외 |
| G19 | 누적 플레이 통계·모드별 추이 | Jstris 프로필 통계[16] | 부족: Sprint 최근 20판, 업적 합계 | 늘고 있는지 보임 | M | 낮음: 새 저장 항목은 백업에 넣기 |
| G20 | 리플레이 느린 재생(0.5배 이하) | Jstris 재생 속도 조절[12] (느린 배속의 범위는 확인 못 함) | 부족: 1·2·4배만 | 어려운 손놀림 확인 | S | 낮음 |
| G21 | 배경 음악(직접 만든 합성 음악) | Tetris Effect 등 대부분 | 없음: 효과음만 | 분위기 | M~L | 중간: 품질, 소리 시험 |

### 2.2 이미 있어서 뺀 것

홀드·넥스트·고스트·T-spin·B2B·콤보·180°·IRS/IHS·DAS 계열, 2분 점수전, 150줄, 파내기, 생존, 20G와 등급, CPU 1:1, 맞춤 규칙, 리플레이 탐색, 레슨, 지도형 퍼즐(Jstris Maps에 해당), 테마.

### 2.3 서버가 필요해 따로 모은 것 (넣을지는 정해 주세요)

| 기능 | 있는 게임 | 서버 없이 가능한 대신 |
|---|---|---|
| 실시간 온라인 대전·방 | Tetris 99, TETR.IO, Jstris | 결과 코드·리플레이 링크 겨루기(있음) |
| 전 세계·친구 순위표 | TETR.IO, Jstris | 내 기록표, 공유 코드 |
| 랭크 매치(상대 실력 맞춤) | TETR.IO | CPU 난이도 |
| 계정·기기 간 동기화 | 대부분 | 백업 파일(있음) |
| 공용 퍼즐·맵 저장소 | Jstris Maps | 링크·퍼즐 팩(있음) |

추천: **모두 넣지 않는다.** 오프라인 원칙과 맞지 않고 운영 부담이 생긴다.

## 3. 넘어온 문제

| # | 문제 | 확인한 것 | 고치는 방법(추천) | 시기 |
|---|---|---|---|---|
| B1 | 너무 일찍 끝난 판도 기록표에 남고 "새 기록" | `js/app/finish.js`의 `records.add`가 `tooShort`를 보지 않는다 | 기록표에 넣지 않는다. 이미 저장된 기록은 그대로 | 0단계 |
| B2 | 제스처 방식은 일시정지 중 도움말·설정을 못 연다 | `.pause-tools`는 터치 버튼 방식에서만 보인다(`css/stage.css`) | 제스처 방식의 일시정지 카드에도 도구 줄 표시. 화면 변경 → 스크린샷 먼저 | 0단계 |
| B3 | 오늘의 퍼즐 생성이 날짜에 따라 몇 초 | 로컬 재측정: 12-26 7.7초, 12-30 7.2초 | 생성 결과는 그대로 두고 Web Worker로 옮겨 화면이 멈추지 않게, 속도 개선은 같은 출력일 때만 | 0단계 |
| B4 | 가끔 실패: `sfx-waveform`의 `film: 0`, `layout` "휴대폰: 일시정지·결과 카드" 30초 초과 | 원인 미상 | 반복 실행으로 재현해 원인 수정(검사를 끄거나 시간만 늘리지 않는다) | 0단계 — 이후 PR의 CI가 믿을 만해야 함 |

## 4. 순서 (제안)

| 단계 | PR | 내용 | 크기 |
|---|---|---|---|
| 0. 토대 | P1 | B4 + B1 | S |
| | P2 | B2 + B3 | M |
| 1. 새 판 거리 (엔진 그대로) | P3 | 모드 고르기 구조 + G1·G2·G8 (거리·분량 선택) | M |
| | P4 | G3 콤보 레이스 + G4 TSD 도전 | M |
| | P5 | G6 느긋한 무한 + G5 PC 연속 | M |
| 2. 실력 도구 | P6 | G14 조작 안전 옵션 + G20 느린 재생 | S~M |
| | P7 | G15 피네스 실수 알림·재시작 + G16 실시간 수치 | M |
| | P8 | G9 Master 구간 시간 + G19 누적 통계 | M |
| 3. 큰 새 놀이 (하나씩 따로 결정) | P9~ | G10 사라지는 블록 → G12 몰아 지우기 → G17 CPU 생존전 → G18 2인 대전 | M~L |
| 보류 | | G7(기록이 레벨별로 갈려 복잡, 원하면 2단계), G11, G13, G21 | |

우선순위의 근거: 0단계는 이후 모든 PR의 CI·기록을 믿게 만든다. 1단계는 널리 있는데 여기 없는 판을 엔진 변경 없이 더해 값 대비 위험이 가장 낮다.
2단계는 반복해서 하는 사람에게 가치가 크다. 3단계는 가치가 크지만 엔진·화면이 크게 바뀌어 하나씩 설계서를 더 쓰고 정한다.

## 5. 호환 약속 (모든 PR)

- 기존 모드 id·규칙 식별자(`custom-…` 해시)·기록 키·리플레이 v1은 그대로다. 새 규칙 항목은 **꺼져 있으면 적지 않는다**(`allow180`, `dcd`와 같은 방식).
- 새 놀이는 새 모드 id로 더한다. 기록은 `모드 | 규칙` 키가 그대로 나눠 준다.
- 새 저장 항목은 백업(`js/storage/backup.js`)에 넣고, 예전 백업도 불러와야 한다.
- 60Hz 고정 틱, `Math.random`·실시간 시계 없는 코어를 지킨다. PR마다 이전 리플레이·이어서 하기·공유 링크 시험을 통과해야 한다.
- 화면 문구는 `t()` + `en.js`, 컨트롤은 `components.js`, 확인 크기는 360×640 · 390×844 · 844×390 · 1440×900, ko·en, 두 글꼴(로컬·DejaVu Sans).

## 6. 정할 것

1. 범위: 0~2단계(P1~P8)를 이번 업데이트로 하고 3단계는 끝난 뒤 다시 정한다(추천).
2. 모드가 늘어나는 첫 화면: 모드 줄은 늘리지 않고, 시작할 때 거리·분량을 고른다(40줄 → 20/40/100, 파내기 → 10/18/100). 새 놀이(콤보·TSD·PC·느긋한 무한)는 "더 많은 모드" 안에 둔다(추천).
3. B1: 일찍 끝난 판은 기록표에서 뺀다(추천) / 남기되 배지만 끈다.
4. 서버 기능(§2.3): 넣지 않는다(추천).

## 7. 출처와 한계

2026-12-29에 웹 검색으로 확인했다. 이 작업 환경의 네트워크 규칙이 위키 페이지를 직접 여는 것을 막아, **검색 결과의 요약과 링크**를 근거로 했다(원문 전체는 읽지 않았다).
수치(줄 수·단계)는 게임 버전에 따라 다를 수 있다. 우리 구현은 그 수치를 베낄 필요가 없다.

1. Jstris — Hard Drop Wiki <https://harddrop.com/wiki/Jstris>
2. NullpoMino — Tetris Fandom <https://tetris.fandom.com/wiki/NullpoMino>, TetrisWiki <https://tetris.wiki/NullpoMino>
3. Jstris Guide <https://jstris.jezevec10.com/guide>
4. Tetris Effect: Connected 모드 설명 — GameFAQs <https://gamefaqs.gamespot.com/pc/296457-tetris-effect-connected/faqs/78800/single-player>
5. TETR.IO ZEN <https://tetrio.wiki.gg/wiki/ZEN>
6. NES판 — StrategyWiki <https://strategywiki.org/wiki/Tetris_(NES)>
7. TGM2 — TetrisWiki <https://tetris.wiki/Tetris_The_Absolute_The_Grand_Master_2>, TGM Guide <https://tetris.wiki/TGM_Guide>
8. Phantom Mania <https://tetris.wiki/Phantom_Mania>, NullpoMino — Hard Drop Wiki <https://harddrop.com/wiki/NullpoMino>
9. Tetris Effect — TetrisWiki <https://tetris.wiki/Tetris_Effect>
10. TETR.IO FAQ <https://tetrio.github.io/faq/mechanics.html>
11. TETR.IO 40 LINES <https://tetrio.wiki.gg/wiki/40_LINES>
12. Jstris 버전 기록 <https://jstris.jezevec10.com/about/versions>, 재생기 <https://jstris.jezevec10.com/replay>
13. Tetris 99 — Wikipedia <https://en.wikipedia.org/wiki/Tetris_99>
14. Tetris 99 — TetrisWiki <https://tetris.wiki/Tetris_99>
15. Puyo Puyo Tetris — Steam 상점 <https://store.steampowered.com/app/546050/>
16. Jstris 사용자 프로필(예) <https://jstris.jezevec10.com/>
