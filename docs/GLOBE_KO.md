# 지구본 · 지도 (/globe) — 코드 버전 5.12.0, 2026-12-07

대시보드 위쪽 탭 **지구본·지도**와 전체 메뉴(시뮬레이션 · 지도)에서 엽니다. 서버 없이 정적 사이트(Vercel·Cloudflare Pages)에서 돌아갑니다.

## 화면 네 가지 (위쪽 단추로 바꿈, 보던 위치를 이어받음)

| 화면 | 라이브러리 | 바탕 | 비용·조건 |
|---|---|---|---|
| **3D 지구본** | MapLibre GL JS 6 (BSD-3) — `globe` 투영 | OpenFreeMap Liberty/어두운/밝은 (키 없음, © OpenStreetMap) | 무료 |
| **2D 지도** | 같은 MapLibre 지도 — `mercator` 투영 | 같음 | 무료 |
| **3D (Cesium)** | CesiumJS 1.146 (Apache 2.0) — **Cesium ion 미사용** | 내장 Natural Earth II · NASA Blue Marble · 브이월드 위성(키) | 무료, 상업적 이용 가능 |
| **한국 정밀 3D** | 브이월드 WebGL 3D API 3.0 (Cesium 기반, `/vworld3d.html`을 iframe으로) | 브이월드 지형·영상·3D 건물 | 무료, 인증키·서비스 URL 등록 필요 |

- 3D 지구본과 2D 지도는 **지도 하나**에서 투영만 바꿉니다(`map.setProjection({type:'globe'|'mercator'})`). 사용자 예시 코드와 같은 방식이고,
  위쪽 파란 단추가 "2D 지도로 / 3D 지구본으로"로 바뀝니다. 예시의 서울 표시(서울시청)도 넣었습니다.
- 예시는 unpkg CDN의 MapLibre 5.24를 불렀지만, 사이트에 이미 설치된 MapLibre 6.19를 씁니다(외부 CDN 의존 없음, 같은 API).
- 주소에 화면과 위치가 남습니다: `/globe/#v=map&c=127.0000,37.5000,6.0` (공유 가능).

## 레이어 — 네 화면에서 같은 모양
`lib/globe/layers.ts` 한 곳에서 색·점 크기·테두리를 정하고 각 화면이 그대로 옮겨 그립니다(점: MapLibre `circle-radius` r ↔ Cesium `pixelSize` 2r, 테두리 1.5 px).

| 레이어 | 자료 | 기본 |
|---|---|---|
| 원자력발전소 (5개 부지) | `public/data/geo/nuclear-plants-kr.geojson` — 고리·새울·월성·한빛·한울 부지 대표 지점. 좌표 출처: Wikipedia, WRI Global Power Plant Database (파일에 적어 둠) | 켜짐 |
| 원전 30 km 참고 반경 | 위 자료에서 계산한 측지 원. **실제 방사선비상계획구역은 원전별로 지자체가 고시** — 화면에도 표시 | 꺼짐 |
| 환경방사선 측정소 | `public/data/geo/radiation-stations.geojson` — **아직 없음**. 공식 측정소 목록을 받아 아래 명령으로 만듭니다 | 켜짐(자료 생기면) |
| 민방위 대피시설 (전국) | 안전 지도와 같은 `/data/shelters/` (`npm run data:shelters`로 공식 CSV에서 생성) | 꺼짐 |
| 운영자 추가 레이어 | `aegis-config.js` → `globe.layers` | 설정대로 |
| 사용자 파일 | 화면에서 GeoJSON·CSV 불러오기 / 끌어놓기 — 이 브라우저 안에서만 쓰고 올리지 않음 | 켜짐 |

측정소·대피소 목록을 GeoJSON으로 바꾸기:
```
npm run data:geojson -- 측정소목록.csv --kind radiation --source "한국원자력안전기술원 국가환경방사선자동감시망" --license "공공누리 제1유형"
  → public/data/geo/radiation-stations.geojson
```
위도·경도 열 이름은 `lat/lon`, `latitude/longitude`, `위도/경도`, `x/y` 등을 알아봅니다. EUC-KR CSV도 읽습니다. 좌표가 없는 행은 지어내지 않고 빼며 그 수를 알려 줍니다.
투영 좌표(예: EPSG:5186 미터)는 "경위도가 아닌 것 같다"고 알려 줍니다 → QGIS 등에서 EPSG:4326으로 바꿔 저장하세요.

## CesiumJS를 상업적으로 쓰는 방법 (이 화면의 방식)
- CesiumJS **라이브러리**는 Apache 2.0 → 상업적 사이트에서도 무료로 씁니다.
- **Cesium ion**(세계 지형·영상·OSM 건물 호스팅)의 무료 Community 요금제는 비상업용입니다(ZERO-COST-OPERATIONS.md). 그래서 이 화면은
  `Ion.defaultAccessToken = ''`, `baseLayer: false`, `geocoder: false`, 지형은 `EllipsoidTerrainProvider`로 ion 자료를 하나도 부르지 않습니다.
  자동 시험에서 `cesium.com` 요청이 0건인지 확인합니다. 화면 아래 로고도 "Cesium ion" 대신 "CesiumJS (Apache 2.0)"로 바꿨습니다.
- 바탕 영상: 내장 Natural Earth II(오프라인), NASA GIBS Blue Marble(미국 정부 공개 자료), 브이월드 위성영상(키 있을 때, 한국 주변 줌 6–19).
- 기존 `/earth`·시뮬레이터의 Cesium 화면은 그대로입니다(ion 토큰이 있으면 ion 사용). 상업 운영으로 바뀌면 `policy.enableCesiumIon: false`.

## 브이월드 인증키 — 운영자가 할 일
브이월드 회원가입과 키 발급은 본인 확인이 필요해 Claude가 대신할 수 없습니다. 아래를 운영자가 직접 하면 됩니다(무료).
1. https://www.vworld.kr 회원가입 → 로그인
2. **오픈API → 인증키 → 인증키 발급**: 서비스 분류는 웹사이트, **서비스 URL에 실제 사이트 주소**(예: `https://nuke-aegis-preview.vercel.app`, 운영 도메인)를 넣고,
   사용할 API로 **2D 지도 API(WMTS)** 와 **WebGL 3D 지도 API**를 고릅니다.
3. 받은 키를 `public/aegis-config.js`의 `vworldApiKey: '…'`에 넣고 배포합니다(다시 빌드할 필요 없음 — 정적 호스팅에서는 이 파일만 바꿔도 됨).
   - 바로 시험만 하려면 화면 왼쪽 "브이월드 인증키" 칸에 붙여 넣으면 그 브라우저에만 저장됩니다.
4. 브이월드 키는 브라우저에 공개되는 방식이지만, 등록한 서비스 URL에서만 동작하므로 다른 사이트가 쓸 수 없습니다.

키를 넣으면 생기는 것: 한국 정밀 3D(지형·3D 건물) 화면, 3D 지구본·2D 지도의 바탕지도 "브이월드 위성영상 + 지명 / 기본지도", Cesium의 바탕 영상 "브이월드 위성".
브이월드 자료는 브이월드 공식 주소(api.vworld.kr, map.vworld.kr)에서 브라우저가 직접 받으며, 이 사이트는 타일·3D 모델을 저장하거나 다시 배포하지 않습니다.

## 시험
- `npm run test:globe` 12/12 — 모양 값, GeoJSON 검사(도형 6종·잘못된 좌표·투영 좌표·개수 제한·위험한 속성 키), CSV(한글 열·따옴표·탭), 대피시설 변환,
  30 km 원(반지름 오차 0.1 km 이내), 원전 자료 파일, 설정 레이어 주소 허용 목록, 브이월드 키·WMTS·3D 주소, 줌↔높이.
- `node scripts/e2e-globe.cjs` 9/9 — 3D 지구본(원전 5곳 렌더링) ↔ 2D 지도 단추(같은 레이어 5곳), 30 km 반경·대피시설·측정소 안내·CSV 불러오기·잘못된 파일 안내,
  Cesium(ion 요청 0건, 같은 레이어 개수, 끈 레이어 숨김, 위치 이어받기), 브이월드 키 없음 안내, 키 저장→3D 스크립트 주소·레이어 전달(시험용 흉내 스크립트),
  브이월드 바탕지도 타일 주소, 대시보드 메뉴 링크, 휴대폰 화면, 페이지 오류 없음.
- **실제 브이월드 키로 확인 (2026-12-07)**: 미리보기 주소(https://nuke-aegis-preview.vercel.app)에서 WMTS 위성·기본·하이브리드 타일 200 응답,
  `vworld3d.html`로 서울 3D(지형·영상·지명, 높이 3.6 km·기울기 45°)가 뜨는 것을 확인했습니다.
  - 브이월드 3D 시작 스크립트는 뒤따르는 스크립트·스타일시트·인증키 확인 요청을 `http://`로 부릅니다. https 사이트에서는 브라우저가 막으므로
    `vworld3d.html`이 브이월드 주소만 `https://`로 바꿔 부릅니다(document.write·XHR·fetch·src/href). 바꾸지 않으면 지도가 뜨지 않습니다.
  - API 3.0은 `new vw.Map()` → `setOption({ mapId, initPosition, … })` → `start()` 순서로 시작해야 Cesium 화면(`ws3d.viewer`)이 생깁니다.

## 파일
- 새 파일: `app/globe/page.tsx`, `components/globe/{index.tsx,GlobeApp.tsx,mlView.ts,cesiumView.ts,globe.module.css}`, `lib/globe/layers.ts`,
  `public/vworld3d.html`, `public/data/geo/nuclear-plants-kr.geojson`, `scripts/data/build-geojson.cjs`, `scripts/test-globe.cjs`, `scripts/e2e-globe.cjs`,
  `scripts/data/fixtures/globe/stations-sample.csv`, 이 문서
- 수정: `components/dash/DashShell.tsx`(탭), `components/dash/DashHub.tsx`(메뉴), `public/aegis-config.js`(`vworldApiKey`, `globe.layers`), `app/sitemap.ts`, `package.json`
