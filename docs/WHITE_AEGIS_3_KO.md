# NUKE AEGIS BRAND DESIGN 3.0 — WHITE AEGIS 3.0 적용 보고서 (코드 버전 5.2.0)

화면 디자인만 바꿨습니다. 기능, 콘텐츠, API, 메뉴 이름과 순서, 분석 알고리즘, 위험 판단 기준은 바꾸지 않았고, 삭제한 기능도 없습니다. `lib/`와 `backend/`에서 바뀐 것은 `lib/guide/share.ts`의 기본 테마 값(`'dark'` → `'light'`) 한 줄뿐입니다.

## 1. 디자인 시스템과 토큰

- 원본은 `app/theme.css`의 `--wa-*` 변수입니다. 같은 값이 `docs/brand/white-aegis-tokens.json`에도 있습니다.
- 기존 변수(`--bg-primary`, `--accent-cyan`, `--fx-*` 등)는 지우지 않았습니다. 모두 WHITE 값으로 다시 연결했기 때문에, 기존 화면도 코드 구조를 바꾸지 않고 새 색을 따릅니다.

| 용도 | 값 |
|---|---|
| 전체 배경 | `#FFFFFF` |
| 메인 브랜드 / 호버 | `#2563EB` / `#1D4ED8` |
| 제목 / 본문 / 보조 | `#0F172A` / `#334155` / `#64748B` |
| 보조 배경 / 활성 메뉴 배경 / 테두리 | `#F8FAFC` / `#EFF6FF` / `#E2E8F0` |
| 대피·안전 / 안전 텍스트 | `#0D9488` / `#0F766E` |
| AI 기술 | `#7C3AED` |
| 긴급 재난경보 | `#DC2626` |
| 주의 (흰 배경에서 AA를 맞추려고 추가) | `#B45309` |

| 컴포넌트 | 값 |
|---|---|
| 카드 모서리 | 16px |
| 버튼 모서리 | 12px |
| 아이콘 타일 | 72px(메인, 모서리 18px) / 48px(일반, 14px) / 36px(목록, 10px) |
| 아이콘 선 굵기 | 1.9px |
| 모바일 터치 영역 | 44–48px 이상 |
| 마이크로 인터랙션 | 180ms (`prefers-reduced-motion`이면 끔) |

- 테마: 모든 화면의 기본값을 밝은 테마로 바꿨습니다. 기존 어두운 테마는 대시보드, 안전 지도, SAFE72의 테마 버튼으로 계속 고를 수 있습니다.
- 그라데이션: 장식용 그라데이션은 없앴고, `--fx-grad`는 단색 브랜드 색으로 바꿨습니다.
- 3D 지구본(CesiumJS): 검은 별 배경 대신 밝은 하늘색 `#EEF3FA`을 씁니다. 대기 테두리는 그대로 둡니다. 지도 영상, 지형, 계산은 바뀌지 않습니다.

## 2. 타이포그래피

| 명령서 | 적용 |
|---|---|
| 윤고딕 700 시리즈 | **라이선스가 없어서 Pretendard Variable로 대체했습니다** (SIL OFL 1.1, `public/fonts/pretendard/`에 자체 호스팅). 윤고딕 라이선스를 구입하면 `--wa-font` 한 줄만 바꾸면 됩니다. |
| 영문 | Inter Variable (OFL, `public/fonts/inter/`, 라틴 하위 집합) |
| 숫자 | Inter, `tabular-nums` (`--fx-mono`, `.wa-num`) |

- Google Fonts 외부 요청을 없앴습니다. 이전에 쓰던 Chakra Petch, IBM Plex Sans KR, IBM Plex Mono는 더 이상 쓰지 않습니다.

윤고딕 굵기는 Pretendard 가변 굵기에 이렇게 대응시켰습니다.

| 용도 | 윤고딕 | Pretendard |
|---|---|---|
| 슬로건 | 780 | 800 |
| 메인 제목 | 770 | 760 |
| 페이지 제목 | 760 | 700 |
| 카드 제목·버튼 | 750 | 640 |
| 메뉴 | 740 | 560 |
| 본문 | 730 | 430 |

- 그 밖의 규칙: 한글 줄바꿈 `word-break: keep-all`, 제목 자간 -0.02em.

## 3. 아이콘 (Rounded Duotone, 원본 제작)

- 구현: `components/brand/DuoIcon.tsx`, 개별 SVG는 `docs/brand/icons/`, 한 장 보기는 `docs/brand/icon-sheet.png`.
- 형식: 24 그리드, 선 1.9px, 면 불투명도 20%, 파스텔 원형 배경.
- 통합 메뉴 01–12에 아이콘을 하나씩 붙였습니다(표). 메뉴 이름과 순서는 바꾸지 않았습니다.

| 메뉴 | 아이콘 | 전경 / 배경 |
|---|---|---|
| 01 핵재난 교육 | bookOpen | #4338CA / #E0E7FF |
| 02 미사일 과학정보 | missile | #4338CA / #E0E7FF |
| 03 실시간 기상정보 | cloudSun | #0369A1 / #E0F2FE |
| 04 전국 대피시설 | shieldCheck | #0F766E / #CCFBF1 |
| 05 국민 재난 행동요령 | alert | #DC2626 / #FEF2F2 |
| 06 생존배낭 SAFE 72 | backpack | #4D7C0F / #ECFCCB |
| 07 실시간 재난문자 | bell | #DC2626 / #FEF2F2 |
| 08 국가별 공개 핵안보 정보 | radiation | #7C3AED / #F3E8FF |
| 09 교육자료 및 보고서 | fileChart | #7C3AED / #F3E8FF |
| 10 통합 재난 상황실 | dashboard | #2563EB / #EFF6FF |
| 11 시스템 설정 / 12 관리자 페이지 | settings | #475569 / #F1F5F9 |

## 4. 홈 (`/dashboards`) 구조 (명령서 §6 순서)

1. 헤더
2. 슬로건: "위협을 분석하고, 생명을 보호하다." / "Analyze Threats. Protect Lives."
3. 3D 지구본과 바로가기
   - 기존 `/earth/embed`를 씁니다.
   - 데이터를 아끼려고, 누를 때만 내려받습니다(`enable3dDefault`가 켜져 있으면 바로 불러옵니다).
4. 핵심 서비스 6개(기존 화면으로 연결): 핵재난 시뮬레이션, 방사능 낙진 분석, 실시간 기상, 핵대피시설, SAFE72, 생존교육
5. 글로벌 핵안보 뉴스
   - **뉴스 피드가 연결되어 있지 않아 기사를 지어내지 않았습니다.**
   - 대신 공식 기관 발표 페이지로 연결합니다: IAEA, 원자력안전위원회, UNODA, CTBTO.
6. 핵대피시설 안내. "민방위 대피시설은 핵벙커가 아님"을 함께 표시합니다.
7. SAFE72 바로가기
8. AI 분석 보고서. 지금 쓸 수 있는 것, 서버판 전용인 것, AI가 꺼진 것을 상태 그대로 표시합니다.
9. 후원·제휴 영역. **이전 사이트에 이 영역이 없어서 새로 만들지 않았습니다.**
10. 푸터

- 기존 홈 섹션(통합 메뉴 01–12, 대시보드, 그룹 타일, 데이터 원칙)과 링크, `data-*` 훅은 모두 남겨 두었습니다.
- 공식 경보와 시뮬레이션을 구분해 표시합니다.
  - 히어로에 "교육용 가상 결과이며 공식 재난경보가 아님 · 119·112" 문구를 넣었습니다.
  - 긴급 버튼은 경보색에 글자를 함께 붙여, 색만으로 의미를 전달하지 않습니다.

## 5. 모바일

- 하단 탭바(`components/brand/MobileTabBar.tsx`, 760px 이하): 홈 · 시뮬레이션 · 대피시설 · SAFE72 · 전체 메뉴
  - 전체 메뉴는 바닥에서 올라오는 시트로 열리고 Esc로 닫힙니다. 01–12 메뉴와 시뮬레이션 메뉴를 모두 보여 줍니다.
  - 붙인 화면: 홈, 생활 안전 화면(지금 할 일, 대비 체크리스트, 대피 훈련, 재난문자), 과학정보.
  - 붙이지 않은 화면: 전체 화면 3D 화면, 안전 지도, SAFE72. 이 화면들은 자체 하단 내비게이션이 있습니다.
- 가로 스크롤: 휴대폰 폭에서 8개 화면을 자동 검사했고 모두 없습니다(`scripts/e2e-white.cjs`).

## 6. 로고 (2026-11-30 승인, `docs/brand/`)

- 시안 6종: `logo-white-bg.svg`, `logo-dark-bg.svg`, `app-icon.svg`, `favicon.svg`, `sns-profile.svg`, `wordmark-en.svg`
- 한 장 보기: `logo-sheet.png`
- 디자인: 방패 + A + 궤도, 원본 제작입니다.
- **2026-11-30 승인되어 v5.2.2에서 사이트 전체에 반영했습니다.** 화면 로고는 `components/brand/AegisMark.tsx` 하나로 그리고, 파비콘·앱 아이콘·공유 이미지(`public/icons/`, `public/og.png`)도 새 로고로 바꿨습니다. 시안 원본(`docs/brand/`)은 배포 폴더에 넣지 않습니다.

## 7. 수정한 파일

**새 파일**
- `components/brand/DuoIcon.tsx`
- `components/brand/MobileTabBar.tsx`
- `components/brand/brand.module.css`
- `components/dash/home.module.css`
- `public/fonts/pretendard/**`, `public/fonts/inter/**`
- `docs/brand/**`
- `docs/WHITE_AEGIS_3_KO.md`
- `scripts/e2e-white.cjs`

**스타일**
- 전역: `app/theme.css`, `app/globals.css`, `app/layout.tsx`(글꼴 링크, theme-color), `app/not-found.tsx`
- 모듈 CSS
  - 대시보드·홈: dash, home
  - 시뮬레이션·지도: sim, explosion, earth, guide
  - 생활 안전·과학: safety, science
  - 상황실 계열: monitor, monitor/weather, monitor/admin, scenario, review, shelters, radiation, evacuation, reports
  - 기타: pwa, ops/nav, safe72
- 어두운 배경, 네온 색, 발광 효과, Google 글꼴을 흰 배경용으로 바꿨습니다.
  - 변환 규칙: 글자는 어두운 색으로, 어두운 면은 흰색이나 연한 틴트로, 네온 강조색은 WHITE 팔레트로 바꿉니다.
  - 각 모듈의 `data-theme='dark'` 블록은 그대로 둡니다.

**인라인 색·글꼴만 바꾼 컴포넌트**
- 이 컴포넌트들은 로직을 바꾸지 않았습니다.
  - DashHub(새 홈)
  - 대시보드: CarbonDash, NuclearDash(스크롤 영역에 `tabIndex` 추가)
  - SAFE72: Safe72Shell, Safe72Admin, Home
  - 상황실·관리: AdminNav, ConnectionStatus, NavRail, OpsSources, TrendChart, ReportCenter, ShelterAdminApp
  - 생활 안전·과학: SafetyShell(탭바 추가), ScienceApp(탭바 추가), NowApp, RadiationApp, TrainingApp
  - 안전 지도: GuideApp(브랜드 링크의 접근 가능한 이름)
  - 사이트: SitePage, SiteAdmin
  - 로딩 화면: sim, explosion, global-earth, evacuation, shelters의 `index.tsx`
- 3D 레이어 파일은 라벨 글꼴 문자열만 바꿨습니다: EvacLayer, monitorLayer, WeatherLayer, RadiationLayer, ShelterLayer, ModelLayers, VisualLayer.
- `components/earth/engine.ts`는 하늘 배경색만 바꿨습니다.

**기본 테마 (어두운 테마 → 밝은 테마)**
- `lib/guide/share.ts`
- `useDashTheme('light')`
- SAFE72 테마의 기본값

**테스트**
- `scripts/test-guide.cjs`, `scripts/e2e-dash.cjs`, `scripts/e2e-safe72.cjs`: 기본 테마 기대값을 밝은 테마로 바꿨습니다.
- `scripts/e2e-guide.cjs`: 대체 지도의 육지 색 기대값을 밝은 테마 색 `#f6f3ea`로 바꿨습니다.
- `scripts/a11y-audit.cjs`: WCAG 2.2 AA 태그를 추가했고, `/`, `/science`, `/guide`, `/explosion` 화면을 검사 대상에 넣었습니다.

## 8. 남은 과제 (하지 않았거나 할 수 없었던 것)

- **윤고딕 700**: 라이선스가 없어 Pretendard로 대체했습니다. 구입하면 교체할 수 있습니다.
- **공식 로고 교체**: 완료(v5.2.2). SAFE72 하위 브랜드 로고(방패·시계)는 별도 제품 표시라 그대로 두었습니다.
- **뉴스 피드**: 연결된 공식 API가 없어 링크만 둡니다. 피드를 연결하면 출처와 갱신 시각을 함께 표시해야 합니다.
- **후원·제휴 영역**: 이전에 없던 영역이라 만들지 않았습니다.
- **3D 지도 위 라벨**: 대피소, 방사선, 낙진 라벨은 지도 위에서 읽히도록 어두운 반투명 배경을 그대로 씁니다. 지도 자체도 바뀌지 않습니다.
- **휴대폰의 3D 시뮬레이터 헤더**: 좁은 폭에서 브랜드 글자 위에 표시 설정 버튼이 겹칩니다. 이전 버전부터 있던 문제입니다.
- **어두운 테마**: 선택용으로만 남겨 두었고, WHITE 디자인 검수는 밝은 테마를 기준으로 했습니다. 어두운 테마도 axe 심각 위반은 0건입니다.
