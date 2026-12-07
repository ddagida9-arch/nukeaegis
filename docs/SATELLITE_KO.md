# GLOBAL WATCH 위성 관측 탭 (코드 버전 5.11.0, 2026-12-07)

관제 대시보드 → GLOBAL WATCH 위쪽 띠에 **[종합관제] [위성 관측]** 탭이 생겼습니다. 위성 관측 탭에는 무료 공개 위성자료로 만든 화면이 세 개 있습니다.
모두 키가 필요 없고 비용이 들지 않습니다(ZERO COST 유지). 교육·참고용이며 공식 경보가 아닙니다.

| 화면 | 주소 | 자료 | 보여 주는 것 |
|---|---|---|---|
| 재난 피해 지도 | `/globalwatch/?tab=sat&sat=damage` | Copernicus EMS Rapid Mapping (EU) | 최근 재난 40건 목록 → 고르면 위성영상 판독으로 만든 침수·화재 범위, 건물·도로 피해 등급(파괴·피해·피해 가능·피해 없음), 분석 구역을 지도에 겹침. 판독에 쓴 위성(예: Sentinel-1) 표시, 원문 PDF 지도·보고서 링크 |
| 산불 확산 | `/globalwatch/?tab=sat&sat=fire` | NASA FIRMS (NOAA-20 VIIRS 375 m), NASA EONET | 위성 열점을 시간순으로 재생(1초=2시간~1일). 나이별 색(6시간 이내 = 번지는 앞쪽). 일별 탐지 수, 큰 산불 지역 8곳(지속 일수·확산 거리 추정·범위·최대 FRP), 진행 중 산불 사건(계획 소각 구분) |
| 우주기상 | `/globalwatch/?tab=sat&sat=space` | NOAA SWPC | 지금 상태(G·R·S 등급과 영향), Kp 지수 관측·추정·3일 예보, GOES X선 6시간(플레어 등급), 3일 확률표, 최근 NOAA 경보 원문, 핵 EMP·정전 대비 교육 메모 |

## 자료를 받는 길

브라우저가 직접 부를 수 있는지 2026-12-07에 실제로 확인했습니다(미리보기 사이트 주소에서 fetch).

| 자료 | 브라우저 직접 | 받는 방법 |
|---|---|---|
| NOAA SWPC JSON | 됨 | 브라우저가 직접, 10분마다. 안 되면 스냅샷 |
| NASA EONET | 됨 | 브라우저가 직접. 안 되면 스냅샷 |
| CEMS 피해 폴리곤 GeoJSON (S3) | 됨 | 브라우저가 직접 (허용 호스트 `rapidmapping-viewer.s3.eu-west-1.amazonaws.com`만) |
| CEMS 발동 목록·상세 | **안 됨** (CORS) | 서버판: `/api/sat/cems` · 정적판: 빌드 때 스냅샷 |
| NASA FIRMS CSV | **안 됨** (CORS) | 서버판: `/api/sat/firms?region=asia\|global` · 정적판: 빌드 때 스냅샷 |

- **서버판** (`npm run build && npm start`): `app/api/sat/[kind]/route.ts`가 원 기관에서 받아 정리하고 메모리에 보관합니다(목록 15분, 상세 1시간, 산불 30분).
  허용한 값만 받습니다(발동 코드 `EMSR` + 숫자, 지역 `asia`·`global`). 원 서버가 안 되면 502를 돌려주고 화면은 스냅샷으로 넘어갑니다.
- **정적판** (`npm run build:static`): 빌드 시작 때 `npm run data:sat`이 `public/data/sat/`에 스냅샷을 만듭니다(CEMS 목록 40건 + 상세 25건,
  FIRMS 동아시아 7일·전 세계 24시간, SWPC·EONET 예비본). 실패해도 빌드는 계속되고, 화면은 "스냅샷이 아직 없습니다"라고 안내합니다.
  끄려면 `SKIP_SAT_SNAPSHOT=1`. 스냅샷은 저장소에 넣지 않습니다(`.gitignore`).
- 화면 아래에 언제, 어떤 길(실시간 / 이 사이트 서버 경유 / 빌드 때 저장한 스냅샷)로 받은 자료인지 항상 표시합니다.

### 정적판 스냅샷을 자주 새로 만들려면
스냅샷은 사이트를 다시 빌드할 때만 새로워집니다. 산불 자료를 몇 시간마다 갱신하려면 배포 워크플로(`.github/workflows/deploy-cloudflare-pages.yml`)에
`schedule: - cron: '17 */3 * * *'` 같은 예약 실행을 더하면 됩니다(3시간마다 다시 빌드·업로드, Cloudflare Pages 직접 업로드는 빌드 횟수 한도와 무관).
이 변경은 배포 방식이 바뀌는 일이라 자동으로 넣지 않았습니다.

## 이용 조건·출처 표시
- Copernicus EMS: 무료·공개, 지도와 화면에 "© European Union, Copernicus Emergency Management Service" 표시.
- NASA FIRMS·EONET: NASA 공개 자료, "NASA FIRMS (LANCE)" 표시. 공개 CSV는 키가 필요 없습니다(기존 `/monitor`의 FIRMS 지역 API는 MAP_KEY 필요).
- NOAA SWPC: 미국 정부 공개 자료.
- 바탕지도: 안전 지도와 같은 OpenFreeMap, 연결이 안 되면 내장 Natural Earth 저해상도 지도.

## 한계 (화면에도 적어 둠)
- 위성은 방사선·낙진을 직접 보지 못합니다. 이 탭은 피해 흔적·화재·우주기상만 보여 줍니다.
- 열점은 위성이 지나갈 때만 보이고 구름·연기에 가리면 놓칩니다. 공장·화산 같은 다른 열원도 섞일 수 있습니다.
  "확산 거리"는 첫날 열점 중심에서 마지막 날 가장 먼 열점까지의 직선거리로 계산한 추정값이며 실제 화선이 아닙니다.
- Copernicus 피해 지도는 각국이 요청한 재난만 있습니다. 한국 재난은 대개 없습니다.
- EONET 산불 사건은 대부분 미국 자료(IRWIN)이고 계획 소각(RX)이 많아 따로 표시합니다.

## 파일
- 새 파일: `lib/sat/logic.ts`(계산·검사), `lib/sat/sources.ts`(서버 받기), `lib/sat/client.ts`(브라우저 받기),
  `app/api/sat/[kind]/route.ts`, `components/dash/globalwatch/{SatWatch.tsx,SpaceWeather.tsx,satMap.ts,sat.module.css}`,
  `scripts/data/build-sat-snapshot.cjs`, `scripts/test-sat.cjs`, `scripts/e2e-sat.cjs`, `scripts/data/fixtures/sat/*`, 이 문서
- 수정: `components/dash/globalwatch/GlobalWatchDash.tsx`(탭), `gw.module.css`, `components/guide/map.ts`(대체 지도 함수 export),
  `scripts/build-static.mjs`(스냅샷 단계), `package.json`(`test:sat`, `e2e:sat`, `data:sat`), `.gitignore`

## 시험
- `npm run test:sat` 16/16 — WKT, CEMS 목록·상세(허용 호스트·경로 우회 차단·최신 판), 피해 등급, FIRMS CSV, 시간 재생, 산불 지역 묶기·확산 거리,
  EONET(위험한 링크 제거·계획 소각), Kp→G 경계 13개, Kp 두 형식, NOAA 등급, X선 플레어·R 등급, 경보, 요약 문구.
  SWPC·EONET 표본은 2026-12-07 실제 응답, CEMS·FIRMS 표본은 문서화된 형식의 합성 자료입니다.
- `node scripts/e2e-sat.cjs [주소]` — 서버판 9/9, 정적판 8/8(API 시험 제외). 외부 응답은 모두 가로채서 줍니다(인터넷 없이 시험).
  탭 전환·주소, 피해 레이어가 지도에 실제로 그려지는지(면 20개·점 30개·선), 산불 재생·지역 묶음, 우주기상 값, 서버 실패 시 스냅샷,
  자료 없음 안내, 휴대폰·라이트 모드, 페이지 스크립트 오류 없음.
- 기존 `e2e-globalwatch` 13/14 — 실패 1개는 iframe 속 외부 GLOBAL WATCH 사이트를 불러와야 하는 시험으로, 인터넷이 막힌 시험 환경 탓입니다.
