# NUKE AEGIS 최종 통합판 (v5.0.0) — 핵재난 교육·국민 생존지원·3D 시뮬레이션 (ZERO COST 운영)

> **최종 통합판**: 4.0의 시뮬레이터·3D 지구·대시보드·상황실과 2.0의 안전 지도·과학정보·ZERO COST를 하나의 메뉴(통합 메뉴 01–12, `/dashboards`)로 연결했습니다.

> **2.0 (2026-11-24)**: 가벼운 **2D 안전 지도 `/guide`**(지역 선택 → 핵재난 교육 → 폭발 유형, 전국 대피시설·실시간 기상·국민 행동요령·PDF/Word 보고서·CSV/KML/GeoJSON·공유 링크·스크린샷·비교 화면) · **미사일 과학정보 `/science`**(사거리·CEP 가상 예제·kt/Mt·불확실성·군축) · **ZERO COST MODE**(유료 API·Google 실사 3D·외부 AI·유료 판매 기본 차단) · **Cloudflare Pages 정적 배포 + Oracle Always Free 보조 서버**.
> 배포 [DEPLOYMENT.md](DEPLOYMENT.md) · 무료 운영 [ZERO-COST-OPERATIONS.md](ZERO-COST-OPERATIONS.md) · 장애 복구 [docs/RECOVERY_KO.md](docs/RECOVERY_KO.md) · 시험 결과 [docs/TEST-RESULTS-2.0_KO.md](docs/TEST-RESULTS-2.0_KO.md) · 변경 내역 [CHANGELOG.md](CHANGELOG.md)
>
> 빠른 시작: `npm ci && npm run build:static` → `dist/static/public_html`을 Cloudflare Pages에 올리면 됩니다 (서버 불필요). 시험: `npm run test:guide`, `npm run e2e:guide`.

## (이전 판) NUKE AEGIS 4.0 — 핵재난 · 기후위기 · 탄소배출 통합 시뮬레이션

> **v4.0 새 기능**: 전체 메뉴 포털(`/dashboards`) · 뉴스레터(이중 확인·수신 거부·삭제) · 대시보드 분석 보고서 PDF 결제(건당 3,000원, 토스페이먼츠 / 키 없으면 DEMO) · 익명 방문 통계(IP 미저장) · 관리자 사이트 운영 화면(`/monitor/admin/site`, 2단계 인증) · 개인정보 안내(`/privacy`) · 공통 색상 체계 · 접근성 점검(axe) · Vercel 배포 설정 — [docs/SITE_OPS_KO.md](docs/SITE_OPS_KO.md).

> **v5.12 지구본·지도** (`/globe`): MapLibre + OpenFreeMap 3D 지구본 ↔ 2D 지도 단추 전환 · CesiumJS 3D(ion 미사용, 상업 이용 가능) · 브이월드 한국 정밀 3D(인증키) · 원전·방사선 측정소·대피시설 GeoJSON 레이어 — [docs/GLOBE_KO.md](docs/GLOBE_KO.md).

> **v5.11 GLOBAL WATCH 위성 관측** (`/globalwatch/?tab=sat`): 재난 피해 지도(Copernicus EMS) · 산불 확산 재생(NASA FIRMS) · 우주기상(NOAA SWPC) — 무료·키 없음 — [docs/SATELLITE_KO.md](docs/SATELLITE_KO.md).

> **통합 상황실 `/monitor`**: 기상, 재난 시나리오, 방사선·대기확산, 대피 경로, 대피시설 기능을 하나의 3D 지구본(Cesium Viewer 1개)에서 함께 운영합니다.
> 구조, 설치, 시험 결과는 [docs/INTEGRATION_KO.md](docs/INTEGRATION_KO.md)를 보세요.
> **보고서**: 시나리오 화면에서 PDF·Word 보고서를 내려받습니다 — [docs/REPORTS_KO.md](docs/REPORTS_KO.md).
> **앱 설치(PWA)**: 휴대폰 홈 화면·PC에 설치할 수 있습니다 — [docs/PWA_KO.md](docs/PWA_KO.md).
> **통합 대시보드 3종**: `/dashboards` → 핵재난 관제(`/nuclear`, 핵탄두 4종 교육용 시각화) · 기후위기(`/climate`, IPCC AR6·CMIP6·관측) · 탄소배출(`/carbon`, Global Carbon Budget 2025) — [docs/DASHBOARDS_KO.md](docs/DASHBOARDS_KO.md).
> **세계 인구 자료**: 시뮬레이터가 실제 격자 인구(GHS-POP 등)로 반경별 인구·추정 사상자를 계산하고, 자료 없는 곳은 "—"로 표시 — [docs/POPULATION_KO.md](docs/POPULATION_KO.md).
> **생활 안전**: 지금 할 일 카드 · 공식 재난문자 알림 · 가족 대비 계획 · 단계별 훈련(교관 진행) · 보고서 자동화 · 큰 글씨/고대비/쉬운 한국어/음성 · 상황실 14개 언어 · 저사양 2D — [docs/SAFETY_KO.md](docs/SAFETY_KO.md).
> **배포**: 서버용 전체 기능판 / 일반 웹호스팅용 정적판 — [docs/DEPLOY_KO.md](docs/DEPLOY_KO.md). 화면 디자인 — [docs/DESIGN_KO.md](docs/DESIGN_KO.md).

실제 위성영상·지형·3D 건물(Cesium) 위에서 핵폭발 피해, 방사성 낙진, 대피시설 수용, 72시간 생존 인프라, 대피 의사결정을 시뮬레이션하는 **교육·훈련용** 홈페이지입니다. 공개 문헌 기반 근사 모델이며 실제 피해 예측이나 대피시설 인증에 쓸 수 없습니다.

| 경로 | 내용 |
|---|---|
| `/guide` | **2.0** 안전 지도 (2D 기본, 3단계 교육, 대피시설·기상·행동요령·보고서) |
| `/science` | **2.0** 미사일 과학정보 (교육용 가상 예제) |
| `/` | 핵재난 시뮬레이터 (우주에서 시작 → 지역 검색 → 시뮬레이션) |
| `/earth` | NUKE AEGIS 지구 탐색 (장소 검색·투어·위키백과 장소 카드) |
| `/earth/embed` | iframe용 탐색 화면 |
| `/explosion` | NUKE AEGIS 폭발 시각화 — 공중·지표면 폭발 교육용 3D 시각화 |

## 시뮬레이터 기능

- **시작 화면:** 우주에서 보는 지구 → 도시·구·좌표 검색(한국 30개 도시 + 전 세계 검색) → 해당 지역으로 비행
- **시나리오:** 위력(0.1 kt–5 Mt, 1945 히로시마급·2017 북한 6차 추정 프리셋), 지표/공중 폭발, 풍향·풍속, 계절 바람, 체류 장소(차폐계수 1–1000), 화면 가운데를 폭심으로 지정
- **피해:** 화구·20/5/1 psi·3도 화상·초기 방사선 범위를 지면 링과 반구 돔으로 표시, 충격파 확산 애니메이션, **실제 OSM 3D 건물을 거리별 피해로 색칠·소실**, 버섯구름 상승·바람 표류, 추정 사망·부상
- **낙진·대피:** 시간에 따라 퍼지고 감쇠(t^-1.2)하는 낙진 지도를 지형·3D 위에 표시, 관측 지점별 6개 체류 장소의 72시간 선량·생존 등급, 권장 대피처 경로, 측풍 대피 방향 화살표, 대피 수준별 낙진 사망 비교
- **대피시설:** 예시 시설 또는 공공데이터 CSV(EUC-KR 지원) 불러오기, 사용 가능·손상·기능 상실 판정, 도보 2 km 배정으로 수용률·미수용 인원·정원 초과 계산, 지도에서 시설 클릭
- **72시간 인프라:** 식수·환기(CO₂)·전력·식량·공간(1인당 0.825 m²)·위생 입력 → 지속 시간과 병목
- **의사결정 지원:** 시민 / 시설 운영자 / 지자체 상황실별 우선순위 권고 (규칙 기반)
- **타임라인·사운드:** T+0 → 72시간 재생(1×/3×/10×), 경보 사이렌·섬광음·거리만큼 늦게 오는 폭발음·가이거 계수기 (기본 꺼짐)
- **14개 언어:** 한국어, English(US/UK), 中文, 日本語, Русский, हिन्दी, العربية(RTL), Français, Deutsch, Tiếng Việt, Bahasa Indonesia, Монгол, فارسی(RTL)
- **화질·실사 3D:** 자동/고화질/절전, Google 실사 3D 타일(계정 권한 필요)

테스트: `npm run test:model` (모델·건물 피해 스타일 24항목), `npm run test:search`, `npm run test:place` (아래 테스트 절 참고)


## NUKE AEGIS 폭발 시각화 — 폭발 시각화 (`/explosion`)

공중폭발과 지표면폭발의 **개념적 차이**를 3D 지구본 위에서 보여 주는 민방위 교육용 화면입니다. 질량이나 고도로 위력·피해 범위·최적 고도를 계산하지 않으며, 애니메이션은 모든 입력에서 같은 크기·시간의 교육용 프리셋입니다.

- 좌측: 국가·도시 검색(한·영), 위도·경도 입력, 지도 클릭으로 위치 선택, 지형 고도 조회
- 우측 EXPLOSION VISUALIZATION CONTROL: 폭발 유형, 공중폭발 고도(0–20,000 m AGL, 숫자+슬라이더+검증), 폭탄 질량(1–100,000 kg, 교육용 상대 크기·범례), 3D 모델·높이선 표시, 모델 정보(회전·자동 360°·카메라 추적), 방호교육 탭(공식 기관 링크)
- 하단: 재생·일시정지·초기화·카메라 맞춤, 진행 막대
- 3D 모델: 코드로 생성한 glTF 2.0 일반 형상(원통 몸체·둥근 전면·후방 안정판, 금속 PBR 재질). Khronos glTF Validator 오류 0
- 고도는 지표 기준(AGL): 모델은 `HeightReference.RELATIVE_TO_GROUND`, 높이선은 조회한 지형 고도 + AGL
- 휴대폰: 좌측 패널이 하단 시트의 "위치" 탭으로 이동

테스트: `npm run test:explosion` (사양서 TEST 1–7 포함 30항목)

---

# NUKE AEGIS 지구 탐색 (/earth)

Google Earth처럼 우주에서 지구를 보고, 국가·도시·건물 단위까지 선명하게 확대해 탐색하는 Next.js + CesiumJS 홈페이지입니다.

## 주요 기능

| 기능 | 설명 |
|---|---|
| 선명한 근접 확대 | 기기 픽셀 밀도 그대로 렌더링하고, 지면 2m까지 내려갈 수 있습니다. 장소는 약 700m, 도시는 9km 거리의 비스듬한 시점으로 날아갑니다 |
| 화질 모드 | 자동 / 고화질(가장 선명) / 절전 |
| 실사 3D (Google) | Google Earth와 같은 Google Photorealistic 3D Tiles. 켜 있는 동안 검색은 Google 지오코더로 전환됩니다(Google 이용 조건) |
| 지도 스타일 | 위성 / 위성+지명 / 도로 지도, OSM 3D 건물, 실제 지형 |
| 검색 | 한글·영문 즉시 제안(내장 사전), 전 세계 검색(Nominatim), 최근 검색 기록 |
| 장소 카드 | 위키백과 사진·요약, **주변 명소 사진 목록**(누르면 그 장소로 이동) |
| 투어 | 세계 랜드마크 / 대자연 / 대한민국 명소 자동 비행 + 360° 둘러보기 |
| 저장 | 장소와 현재 화면을 브라우저에 저장 |
| 공유 링크 | 주소 `#@위도,경도,고도a,방위h,기울기t` = 현재 화면 (earth.google.com 방식) |
| 도구 | 거리 재기, 360° 둘러보기, 화면 가운데 장소 정보, 스크린샷 저장, 전체 화면, 내 위치 |
| 태양광 | 시간대별 낮·밤 그림자 |
| 조작 | 확대/축소, 나침반(북쪽 보기), 2D/3D 전환, 지구 전체, 단축키(/ N T + − H O M Esc) |
| 반응형 | PC: 왼쪽 메뉴+패널, 태블릿: 좁은 패널, 휴대폰: 하단 탭바+바텀시트 |
| 다국어 | 한국어 / English (선택 기억) |

## 버전 (실제 설치 기준)

next 15.5.28 · react/react-dom 19.3.1 · cesium 1.146.0 · typescript 5.9.3 · Node ≥ 20.9

## 실행

```bash
npm install                      # public/cesium 자동 생성
cp .env.example .env.local       # 토큰·이메일 입력
npm run dev                      # http://localhost:3000
npm run build && npm run start
```

| 변수 | 필수 | 설명 |
|---|---|---|
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | 예 | 위성영상·지형·OSM 건물. 없으면 저해상도 기본 지도 |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | 선택 | Map Tiles API 키. 또는 ion Asset Depot에서 Google Photorealistic 3D Tiles 추가 |
| `NOMINATIM_CONTACT_EMAIL` | 예 | 지오코더·위키백과에 앱 식별용 연락처 |
| `SITE_URL` | 권장 | 사이트 주소 |
| `NOMINATIM_BASE_URL` | 선택 | 자체/상용 Nominatim 호환 서버 |
| `SEARCH_*`, `PLACEINFO_*` | 선택 | 요청 제한·타임아웃·캐시 조정 (`.env.example` 참고) |
| `EARTH_EMBED_ALLOWED_ORIGINS` | iframe 사용 시 | `/earth/embed`를 넣을 수 있는 도메인 |

토큰·API 키는 브라우저에 노출되므로 ion 대시보드와 Google Cloud 콘솔에서 **회사 도메인으로 제한**하세요.

## 서버 API와 사용량 보호

- `/api/earth-search` 지명 검색: 입력 검증, 24시간 캐시, 동시 요청 병합, 외부 호출 1.1초 간격, IP당 분당 20회, 일일 2000회, 8초 타임아웃
- `/api/place-info` 위키백과 요약·주변 명소: 좌표 검증, 7일 캐시, 동시 요청 병합, IP당 분당 40회, 6초 타임아웃, 한국어 결과가 없으면 영어로 대체

제한은 서버 메모리 기준(인스턴스별)입니다. 다중 인스턴스 환경에서 전역 제한이 필요하면 Redis 등 공유 저장소로 바꾸세요.

## 구성

```
app/page.tsx                    홈페이지 (지구 전체 화면)
app/earth, app/earth/embed      별도 경로 / iframe용
app/api/earth-search            지명 검색
app/api/place-info              위키백과 요약·주변 명소
components/earth/engine.ts      Cesium 제어 (비행, 화질, 3D, 측정, 둘러보기, 스크린샷, 공유 링크)
components/earth/EarthApp.tsx   화면 UI
components/earth/*.module.css   범위 한정 스타일
components/earth/places.ts      한·영 내장 지명 사전
components/earth/tours.ts       투어 코스
components/global-earth         다른 Next.js 사이트에서 import 하는 진입점
lib/earth-search/guard.ts       캐시·요청 제한 유틸
```

## 기존 홈페이지에 넣기

- **Next.js 사이트:** `components/earth`, `components/global-earth`, `lib/earth-search`, `app/api/*`, `scripts/copy-cesium.mjs`를 복사하고 `cesium`을 설치한 뒤
  `import GlobalEarthExplorer from '@/components/global-earth'; <GlobalEarthExplorer height="100dvh" />`
  색상·폰트는 `--gee-accent`, `--gee-font` 등 CSS 변수로 맞춥니다.
- **그 외 사이트:** 이 앱을 서브도메인에 배포하고 `<iframe src="https://earth.example.com/earth/embed?lang=ko">`로 넣습니다.
- CSP를 쓰면 `connect-src`·`img-src`에 `*.cesium.com *.virtualearth.net tile.googleapis.com upload.wikimedia.org`, `worker-src 'self' blob:`를 허용하세요.

## 배포

- **Vercel:** 저장소 연결 → 환경변수 입력 → Deploy
- **자체 서버:** `npm ci && npm run build && PORT=3000 npm run start` (pm2/systemd + Nginx, `X-Forwarded-For` 전달)

## 테스트

```bash
node scripts/mock-nominatim.mjs &          # 가짜 Nominatim + Wikipedia
NOMINATIM_BASE_URL=http://127.0.0.1:4010 WIKI_BASE_URL=http://127.0.0.1:4010 \
NOMINATIM_CONTACT_EMAIL=ops@example.com SEARCH_UPSTREAM_INTERVAL_MS=1100 \
SEARCH_PER_IP_PER_MIN=6 SEARCH_TIMEOUT_MS=1500 PLACEINFO_PER_IP_PER_MIN=5 PORT=3100 npm run start &
npm run test:search -- http://localhost:3100
npm run test:place -- http://localhost:3100
```

## 데이터 출처와 이용 조건

영상·지형 © Cesium ion 제공자(Bing Maps 등) · 실사 3D © Google · 3D 건물·검색 © OpenStreetMap contributors · 장소 정보·사진 © Wikipedia/Wikimedia Commons (CC BY-SA 등, 각 문서 링크 제공). 화면 하단 출처 표시는 지우지 마세요. Google Earth 사이트의 화면이나 이미지를 복제한 것이 아니라, 각 제공자의 공식 API로 같은 종류의 데이터를 불러옵니다.
