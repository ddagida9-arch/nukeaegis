# 글로벌 기상정보 시스템 — 설치·운영 설명서

> 통합 이후: 이 기능은 통합 상황실 `/monitor`의 모듈입니다. 기존 주소는 `/monitor?m=…`로 이동합니다. 통합 구조는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


NUKE AEGIS 통합 상황실(`/monitor`)에 들어간 기상 기능을 설명합니다. 이 기능은 기상청(KMA) 관측·실황·예보·특보 데이터와 ECMWF 전지구 예보장을 가져와 3D 지구 위에 표시합니다.

## 1. 데이터를 구분해서 보여주는 원칙

| 구분 | 데이터 | 화면 표시 | 시각 표시 |
|---|---|---|---|
| **관측** (초록) | 기상청 AWS 정시자료 (`awsh.php`) | "관측값 · 기상청 AWS 정시자료" | 관측 시각 · 수집 시각 |
| **실황 분석** (청록) | 초단기실황 `getUltraSrtNcst` | "5km 격자 분석값 (관측소 실측 아님)" | 기준 시각 · 수집 시각 |
| **예보** (주황) | 초단기예보, 단기예보, ECMWF IFS | "예보 · … (관측값 아님)" | 발표(기준) 시각 · 대상 시각 · 모델 실행 시각 |
| **공식 특보** | 기상청 특보현황 (`wrn_now_data.php`) | 기상청이 보낸 코드값 그대로 | 발표 시각 · 발효 시각 · 조회 시각 |

- ECMWF 값은 항상 `kind: "forecast"`이며 "관측값 아님"이라는 라벨이 함께 붙습니다. 지도 우측 상단 배지에는 `예보 +Nh · 대상 시각`이 표시됩니다.
- 한반도 밖의 지점에는 공식 관측 API가 연동되어 있지 않습니다. 이 경우 관측 블록은 비워 두고, 그 이유를 "제공되지 않는 항목"에 적습니다.

## 2. 공식 문서로 확인한 것과 미구현으로 둔 것

| 항목 | 상태 | 근거 / 사유 |
|---|---|---|
| 지점정보 `typ01/url/stn_inf.php` (inf=SFC/AWS) | 구현 | API허브 지상관측 문서. 컬럼: STN_ID LON LAT STN_SP HT … STN_KO STN_EN STN_AD |
| AWS 매정시 `typ01/url/awsh.php` | 구현 | 사용 컬럼: TA WD WS WD_MAX WS_MAX WS1_MAX RN_HR1 RN_DAY HM PA PS. 값이 -90 이하이면 결측으로 처리합니다. |
| 초단기실황·초단기예보·단기예보 `VilageFcstInfoService_2.0` | 구현 | API허브 typ02와 공공데이터포털 apis.data.go.kr 두 경로를 지원합니다. 요청: base_date, base_time, nx, ny. 응답: category, obsrValue/fcstValue |
| 기상청 Lambert 격자 변환 | 구현·검증 | 기상청 예제 좌표 두 곳으로 검증했습니다: 청운효자동 60,127 / 남원읍 56,33 |
| 특보현황 `typ01/url/wrn_now_data.php` | 구현 | WRN 코드(W 강풍, R 호우 …)는 이름으로 바꿔 표시합니다. |
| 특보 LVL·CMD의 의미 | **미구현 (원문 표시)** | 코드표가 API 문서에 공개되어 있지 않습니다. |
| 특보 구역 지도 경계(폴리곤) | **미구현** | 이 API로는 제공되지 않습니다. 목록과 기상청 공식 링크로 대신합니다. |
| 관측 **순간최대풍속** | **미구현** | 정시자료 문서에서 확인되는 최대값은 WS_MAX(10분 평균 최대)와 WS1_MAX(1분 평균 최대)까지입니다. 그래서 WS1_MAX는 "1분 최대풍속 (순간풍속 아님)"으로 표시합니다. |
| 강수확률 | 구현 (예보) | 단기예보 POP(%) |
| 낙뢰 LGT의 의미·단위 | **미구현** | 값은 저장하지만 해석하지 않습니다. |
| ECMWF Open Data (IFS 0.25°) | 구현 | `ecmwf-opendata` 클라이언트 사용. 변수: 10u 10v 2t msl tp 10fg, 기압면 u/v(850·500·250 hPa) |
| ECMWF CDS(ERA5 등) | **미구현** | 재분석 자료라 실시간 상황판 용도에 맞지 않습니다. CDS 계정과 약관 동의도 필요하므로 별도 어댑터로 남겨 둡니다. |
| 해외 지점 관측 | **미구현** | 확인된 공식 무료 실시간 관측 API가 연동되어 있지 않습니다. |

## 3. 폴더 구조 (기상 관련 파일만)

```
backend/
  app/weather/kma_grid.py      위경도 ↔ 기상청 격자(nx, ny)
  app/weather/kma.py           API허브·공공데이터포털 어댑터, 파서, 발표시각 계산, 코드표(SKY·PTY·WRN)
  app/weather/ecmwf.py         GRIB2 다운로드(ecmwf-opendata) → xarray/cfgrib 디코딩 → 1° npz 저장, 바람 u/v → 풍속·풍향
  app/weather/jobs.py          워커 작업(수집 → PostGIS 저장, 스냅샷, 오래된 실행 정리)
  app/routers/weather.py       /api/weather/* 엔드포인트
  migrations/002_weather.sql   weather_stations, station_observations, kma_grid_values, model_runs, model_fields
  tests/test_weather.py        11개 테스트 (공식 형식의 KMA 픽스처, ecCodes로 만든 합성 GRIB2)
components/monitor/weather/
  WeatherConsole.tsx           우측 "기상 통합 제어" 패널 (탭 9개)
  WeatherLayer.ts              Cesium: 색상 래스터, 풍향 화살표, 바람 입자, 관측소, 선택 지점 표시
  colormaps.ts                 풍속·기온·기압·강수 색상표와 범례
  weather.module.css
lib/monitor/weatherTypes.ts    응답 타입
lib/monitor/client.ts          api.wx.*
```

## 4. API

모든 엔드포인트는 GET입니다. `PUBLIC_READ=true`이면 로그인 없이 읽을 수 있습니다. IP당 분당 `RATE_LIMIT_PER_MINUTE`회로 제한되며, Next.js 프록시에서도 `MONITOR_PER_IP_PER_MIN`으로 한 번 더 제한합니다.

오류 응답은 `{"detail": "..."}` 형식입니다.

| 코드 | 의미 |
|---|---|
| 422 | 파라미터 오류 |
| 404 | 아직 수집되지 않았거나 해당 예보 시간이 없음 |
| 503 | 소스가 구성되지 않음. lite 모드에서도 503을 돌려줍니다. |
| 429 | 요청 한도 초과 |
| 502 | 백엔드 연결 실패 |

### GET /api/weather/current
- **파라미터:** `lat` (-90…90), `lon` (-180…180), `live` (기본 true). `live`가 true이고 저장된 실황이 오래됐으면 이 격자만 즉시 조회해 저장합니다. 실패하면 5분 동안 다시 시도하지 않습니다.
- **응답:**
  - `location{lat, lon, in_korea, kma_grid{nx, ny}}`
  - `observation`: kind=observation, station(거리 km), observed_at, collected_at, values{temperature_c, humidity_pct, wind_dir_deg, wind_speed_ms, wind_max_10min_ms, wind_max_1min_ms, precip_1h_mm, precip_day_mm, pressure_station_hpa, pressure_sea_hpa}, definitions
  - `analysis`: kind=analysis, base_at, collected_at, items[{valid_at, values{T1H, RN1, REH, WSD, VEC, PTY …}}]
  - `model`: kind=forecast, run_at, valid_at, values
  - `unavailable[]`
- **관측 지점 선택:** 반경 30 km 안에서 최근 3시간 안에 관측이 있는 AWS 중 가장 가까운 곳을 씁니다.
- **캐시:** `Cache-Control: max-age=120`

### GET /api/weather/forecast
- **파라미터:** `lat`, `lon`, `hours` (1…240, 기본 48), `live`
- **응답:** `kma_ultra`(초단기예보 블록), `kma_short`(단기예보 블록), `ecmwf{run_at, items[{step_h, valid_at, temperature_c, wind_speed_ms, wind_dir_deg, gust_ms, pressure_sea_hpa, precip_accum_mm}]}`
- **캐시:** max-age=300

### GET /api/weather/wind-field
- **파라미터:**
  - `level`: 10m · 850hPa · 500hPa · 250hPa
  - `step` (예보 시간, h) 또는 `time` (ISO 8601, 가장 가까운 예보 시간)
  - `bbox`: west,south,east,north. 날짜변경선을 넘는 범위도 지원합니다.
  - `stride`: 1…10, 1° 격자를 몇 칸마다 하나씩 쓸지
- **응답:** kind=forecast, label "ECMWF 예보 (관측값 아님)", run_at, step_h, valid_at, lats[], lons[], u[][], v[][] (m/s, null은 결측)
- **캐시:** Redis 1시간, HTTP max-age=600

### GET /api/weather/field
- **파라미터:** `var`, `step|time`, `bbox`, `stride`
  - `var` 값: `t2m_c` (°C), `msl_hpa`, `tp_mm` (예보 시작부터 누적), `gust_ms` (ECMWF 10fg), `speed10`
- **동작:** `tp_mm`·`gust_ms`는 step 0에 없으므로 404를 돌려줍니다.
- **캐시:** 위와 같음

### GET /api/weather/alerts
- **응답:**
  - snapshot_at, connected, last_error, count
  - items[{wrn, wrn_name, lvl, cmd, reg_id, reg_ko, reg_up_ko, issued_at, effective_at}]
  - notes, official_url
- **캐시:** max-age=60. 워커가 5분마다 갱신합니다.

### GET /api/weather/stations
- **파라미터:** `bbox`, `network` (AWS|SFC), `with_latest`, `limit` (≤5000)
- **응답:** 지점 위치·고도와 최근 3시간 안의 최신 관측값
- **캐시:** max-age=300

### 보조 엔드포인트
- `GET /api/weather/runs`: 최신 ECMWF 실행, 예보 시간 목록, 고도 목록 (max-age=300)
- `GET /api/weather/status`: 기상 소스별 상태

## 5. 수집 주기 (워커)

| 소스 키 | 주기 | 내용 |
|---|---|---|
| `kma_stations` | 24시간 | AWS·ASOS 지점정보 |
| `kma_aws` | 10분 | 최근 정시 AWS 관측. 정시 후 15분이 지나야 조회합니다. |
| `kma_ultra_ncst` | 20분 | 초단기실황. 매시 정각 기준이며 약 40분 뒤 제공되므로 정각 +45분부터 조회합니다. 주요 도시 15개 격자를 대상으로 합니다. |
| `kma_ultra_fcst` | 30분 | 초단기예보. 매시 30분 기준이며 약 45분에 제공되므로 매시 50분부터 그 발표를 씁니다. |
| `kma_vilage_fcst` | 60분 | 단기예보. 02·05·08·11·14·17·20·23시 기준이며 각 +10분 이후 제공되므로 +15분부터 조회합니다. |
| `kma_warnings` | 5분 | 특보현황 스냅샷 |
| `ecmwf_ifs` | 60분 | 새 실행(00/06/12/18 UTC)이 나오면 `ECMWF_STEPS`를 내려받습니다. 같은 실행은 다시 받지 않고, `ECMWF_KEEP_RUNS`개까지만 보관합니다. |

- 개발계정 일일 한도는 10,000건입니다. 기본 설정의 하루 호출량은 약 2,600건입니다. 계산식은 초단기실황 72회 + 초단기예보 48회 + 단기예보 24회에 격자 15개를 곱하고, AWS 144회와 특보 288회를 더한 것입니다. 여기에 사용자가 지점을 클릭할 때 발표시각당 한 번씩 즉시 조회가 추가됩니다. 격자를 더 늘리려면 관리자 화면에서 소스 설정을 바꾸고 일일 호출량을 확인하세요.
- 저장소 정리: 소스별 `retention_days`가 지나면 삭제됩니다. 기본값은 AWS 관측 30일, 실황·예보 격자값 14일, 특보 90일입니다. ECMWF npz는 실행 단위로 정리됩니다.

## 6. 키 설정

1. **기상청 API허브** (https://apihub.kma.go.kr): 회원가입 후 "지상관측", "예특보(단기예보)", "기상특보" API를 활용 신청하면 인증키(authKey)가 발급됩니다. 이 키를 `.env`의 `KMA_APIHUB_KEY`에 넣습니다.
2. 단기예보는 대신 **공공데이터포털**의 "기상청_단기예보 조회서비스" 일반 인증키(**Decoding**)를 `DATA_GO_KR_KEY`로 써도 됩니다. 이 경우 지상관측과 특보는 API허브 키가 있어야 동작합니다.
3. **ECMWF Open Data**는 키가 필요 없습니다. 라이선스는 CC BY 4.0이며, 화면 출처 표기 "© ECMWF"가 자동으로 붙습니다. 미러는 `ECMWF_SOURCE`로 고릅니다 (ecmwf, aws, azure, google).
4. 키는 서버 환경변수나 관리자 API(DB에 암호화 저장)로만 넣습니다. 브라우저로는 전달되지 않습니다.

## 7. 설치

```bash
cp .env.example .env          # POSTGRES_PASSWORD, SECRET_KEY, ADMIN_*, KMA_APIHUB_KEY 등 입력
docker compose up -d --build  # db, redis, api, worker, web, nginx
docker compose logs -f worker # 첫 수집 확인: kma_stations → kma_aws … ecmwf_ifs (첫 실행은 몇 분 걸립니다)
curl -s https://<host>/api/weather/status | jq
```

- `wxdata` 볼륨은 api와 worker가 함께 씁니다. ECMWF 1° npz는 예보 시간당 약 0.6 MB입니다.
- 관리자 화면 `/monitor/admin`의 소스 목록에서 기상 소스를 켜고 끄거나, 키를 넣거나, 바로 실행할 수 있습니다.

## 8. 테스트

```bash
cd backend && pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql+asyncpg://kgdi:kgdi@localhost:5432/kgdi_test pytest -q   # 32 passed
```

- KMA 응답은 공식 문서의 형식대로 만든 픽스처로 검사합니다 (헤더 주석, 결측값 -99, resultCode 오류 등).
- ECMWF는 ecCodes로 만든 0.25° 합성 GRIB2로 다운로드 → 디코딩 → 단위 변환 → API 전 과정을 검사합니다.
- **이 개발 환경에서는 외부망이 막혀 있어 실제 기상청·ECMWF 서버 호출은 검증하지 못했습니다.** 배포 서버에서 키를 넣은 뒤 아래 두 가지를 확인하세요.
  - 관리자 화면의 "지금 실행" 결과
  - `/api/weather/status`의 `last_status: ok`

## 9. 화면 사용법

- 상단의 **기상** 버튼을 누르면 우측 패널이 기상 통합 제어 패널로 바뀝니다. 이때 Open-Meteo 바람·기온 오버레이는 자동으로 꺼집니다.
- 탭 구성: 실시간 기상 / 풍향 / 풍속 / 기온 / 기압 / 강수 / 고도 / 예보시간 / 기상특보
- 지도를 클릭하거나, 도시를 검색하거나, 좌표를 입력하면(`37.5, 127`) 그 지점의 관측·실황·예보가 블록별로 표시됩니다.
- 화살표 밀도는 줌에 따라 바뀝니다 (stride 1~6). 화면 범위만 요청하며, 고도 250만 m 이하로 들어가면 AWS 관측소 기온이 표시됩니다.
- 예보시간 탭의 슬라이더와 재생 버튼으로 예보 시간을 넘겨 볼 수 있습니다.
