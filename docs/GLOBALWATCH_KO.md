# GLOBAL WATCH 서브메뉴 (코드 버전 5.10.0, 2026-12-04)

NUKE AEGIS 관제 대시보드(핵재난 관제 · 기후위기 · 탄소배출)에 네 번째 서브메뉴 **GLOBAL WATCH**를 붙였습니다.
GLOBAL WATCH는 전 세계 지진·재난경보·산불·화산·감염병·분쟁 이벤트와 세계 뉴스를 2D 지도·3D 지구본으로 보는
실시간 종합관제 사이트입니다(별도 Vercel 사이트, 자체 수집 서버).

## 들어가는 곳
| 위치 | 모습 |
|---|---|
| 관제 대시보드 위쪽 탭 | 핵재난 관제 · 기후위기 · 탄소배출 · **GLOBAL WATCH** |
| 전체 메뉴(/dashboards) "대시보드" | 네 번째 카드 (화면 이미지 포함) |
| 안전 지도(/guide) 햄버거 메뉴 · 휴대폰 아래 메뉴 | "시뮬레이션 · 대시보드" 목록의 "GLOBAL WATCH 종합관제" |
| 직접 주소 | `/globalwatch/` |

## 화면
- 위쪽: NUKE AEGIS 머리말(탭·테마·표시 설정·번역 버튼) 그대로.
- 그 아래 한 줄: 수집 출처(USGS · GDACS · NASA EONET · WHO · ACLED · 뉴스 6곳), **새로고침**, **새 창으로 열기**.
- 나머지 화면 전체: GLOBAL WATCH (지도/지구본, 이벤트 피드, 분석 패널, 뉴스 띠).
- 15초 안에 열리지 않으면 "인터넷 연결을 확인하거나 새 창으로 열어 보세요" 안내와 새 창 버튼을 보여 줍니다.

## 언어
- NUKE AEGIS 번역 버튼에서 고른 언어를 GLOBAL WATCH에 넘깁니다(`?lang=`). 언어를 바꾸면 GLOBAL WATCH도 따라 바뀝니다.
- GLOBAL WATCH가 지원하지 않는 언어(필리핀어·몽골어·우즈베크어·네팔어)는 영어로 엽니다.
- NUKE AEGIS 안에서는 GLOBAL WATCH 자체 언어 버튼을 숨겨 버튼이 두 개 겹치지 않게 했습니다(GLOBAL WATCH 쪽 수정, 단독 접속 시에는 그대로 보임).

## 설정
`aegis-config.js`의 `globalWatchUrl` (기본 `https://global-watch-rho.vercel.app/`). 자기 도메인을 GLOBAL WATCH에 연결하면 이 값만 바꾸면 됩니다.
다시 빌드할 필요가 없습니다. https 주소만 받습니다.

## 바뀐 파일
- 새 파일: `app/globalwatch/page.tsx`, `components/dash/globalwatch/GlobalWatchDash.tsx`, `components/dash/globalwatch/gw.module.css`,
  `public/img/dash/globalwatch.webp`, `scripts/e2e-globalwatch.cjs`, 이 문서
- 수정: `components/dash/DashShell.tsx`(탭 추가, 좁은 화면에서 시계 숨김), `components/dash/dash.module.css`, `components/dash/DashHub.tsx`(카드),
  `components/dash/index.tsx`, `lib/site/menu.ts`, `components/guide/GuideApp.tsx`, `components/brand/MobileTabBar.tsx`, `app/sitemap.ts`,
  `public/aegis-config.js`, `scripts/e2e-white.cjs`·`scripts/e2e-guide.cjs`(메뉴 개수 기대값)

## 시험 (정적판)
- `node scripts/e2e-globalwatch.cjs` 14/14 — 탭 선택, GLOBAL WATCH 표시, 새 창 링크, 다른 관제 탭·전체 메뉴·안전 지도 메뉴, 언어 전달 5종, 휴대폰 화면, 페이지 오류 없음
- 기존: e2e-static 18/18, e2e-i18n 59/59, e2e-white 14/14, e2e-safe72 15/15, e2e-encyclopedia 34/34
- e2e-guide 23/24: "지금 할 일" 클릭 시험 1개 실패. 수정 전 v5.9.0 원본에서도 같은 시험이 실패합니다(원본 20/24).

## 한계
- GLOBAL WATCH는 다른 사이트라서 NUKE AEGIS의 Google 무료 번역기가 그 안의 글자를 번역하지 않습니다. 대신 GLOBAL WATCH 자체 20개 언어 번역을 씁니다.
- GLOBAL WATCH 사이트가 멈추면 이 메뉴도 내용이 비어 보입니다(안내 문구와 새 창 버튼만 표시).

## v5.11.0 위성 관측 탭
- 같은 화면에 **위성 관측** 탭(재난 피해 지도·산불 확산·우주기상)을 더했습니다. 자세한 내용: `docs/SATELLITE_KO.md`
