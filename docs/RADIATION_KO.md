# 환경방사선 · 대기확산 통합 모니터링 (`/radiation`) — 설치·운영 설명서

> 통합 이후: 이 기능은 통합 상황실 `/monitor`의 모듈입니다. 기존 주소는 `/monitor?m=…`로 이동합니다. 통합 구조는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


이 화면은 세 종류의 데이터를 **섞지 않고** 보여줍니다. 각 데이터의 종류는 API 응답 필드와 화면 표시 두 곳에 모두 표시합니다.

| 종류 | 무엇인가 | 화면 표시 | API 필드 |
|---|---|---|---|
| **관측** | 관측소에서 측정한 공간선량률(주변선량당량률, Sv/h 계열) | 색 점 + 값·단위, "관측값" | `kind: observation`, `observed_at`(관측 시각), `collected_at`(수집 시각) |
| **모델 예측** | 외부에서 실행한 대기확산 모델 결과. 공기 중 농도(Bq/m³), 침적량(Bq/m²), 선량률, 궤적 등 | 로그 색 격자, 점선 궤적, "모델 예측값 (관측값 아님)" | `kind: model`, `valid_start~valid_end`(예측 유효시간), `run_at` |
| **샘플** | 시연·시험용 합성 데이터 | 보라 테두리·빗금, "샘플 — 실측값 아님" | `is_sample: true` |

**서로 다른 물리량은 변환하지 않습니다.**
- 같은 계열 안에서 접두어만 바꿉니다: Sv↔Sv, Gy↔Gy, R↔R, Bq/m³↔Bq/m³ (`backend/app/radiation/units.py`).
- 공간선량률(Sv/h)과 방사능 농도(Bq/m³)는 변환하지 않습니다. 변환하려면 핵종, 기하 조건, 노출 경로 모델이 필요하기 때문입니다.
- 모델과 관측의 비교는 모델 결과가 공간선량률일 때만 합니다. 그 밖의 물리량을 비교하려 하면 API가 409를 돌려줍니다.

## 1. 데이터 공급원 검토 결과

| 공급원 | 상태 | 근거 / 사유 |
|---|---|---|
| 기상청 관측·예보 API | **연동됨** (기존 기상 모듈) | AWS 관측, 초단기실황·예보, 단기예보, 특보. `docs/WEATHER_KO.md` |
| ECMWF 기상장 | **연동됨** | IFS 0.25° 공개 자료. `/radiation`에서 확산 프레임 시각에 가장 가까운 10 m 바람 예보를 화살표로 겹쳐 보여줍니다(관측 아님). |
| KINS 국가환경방사선자동감시망(IERNet) | **CSV 가져오기** | 공개 사이트에서 실시간 값을 보여주지만, 기계가 읽을 수 있는 공개 API 문서는 확인하지 못했습니다. 내려받은 CSV를 열 이름 지정 방식으로 가져옵니다. |
| 한국원자력환경공단 환경방사선량 Open API (data.go.kr 15158786) | **미구현** (소스 `korad_openapi`, 꺼짐) | 데이터셋은 있지만 요청 변수와 응답 필드가 공개 문서로 확인되지 않아 어댑터를 만들지 않았습니다. 처분시설 부지 공간감마선량률 파일 데이터는 CSV 가져오기로 넣을 수 있습니다. |
| IAEA IRMIS | **연동 불가** | 회원국, 국제기구, IAEA 공식 연락창구 전용 시스템입니다. IAEA 공개 정보는 링크로만 안내합니다. |
| 공공기관 공식 경보 | **CAP 1.2 수신기 + 수기 등록** | `RAD_CAP_URL`에 발령기관의 CAP 피드를 지정합니다. `status=Actual`이면서 방사선 관련 키워드가 있는 경보만 공식 경보로 저장합니다. 그 밖의 경로로 받은 발표는 관리자가 발령기관과 원문 링크를 반드시 적어 등록합니다. |
| 공공기관 확산 예측 결과 | **파일 등록 + 검토** | NetCDF, GRIB, GeoJSON, HYSPLIT cdump/tdump 파일을 받습니다. 출처 정보 전부와 올린 사람이 아닌 관리자의 승인이 필요합니다. |

## 2. 대기확산 모델 연동 (NOAA HYSPLIT 기준)

HYSPLIT 사용자 안내서에서 확인한 내용:
- **농도 파일(cdump):** 빅엔디언 Fortran 이진 레코드입니다. 순서는 #1 헤더(기상모델, 시작시각, 방출지점 수, packing 여부) → #2 방출지점 → #3 격자(위도 수, 경도 수, 간격, 좌하단) → #4 고도 → #5 오염물질 → #6/#7 표본 시작·종료 시각 → #8 농도(packed 형식은 0이 아닌 칸만 I, J, 값으로 저장)입니다.
  - packed 형식은 `read_cdump`가 직접 읽습니다. 고도 0은 침적량입니다.
  - unpacked 형식은 배열 순서가 문서로 확정되지 않아 직접 읽지 않습니다. HYSPLIT의 `con2cdf4`(cdump를 NetCDF로 변환하는 공식 유틸리티)로 바꾼 뒤 NetCDF로 올립니다.
- **궤적 파일(tdump):** ASCII 끝점 파일입니다. 기상 격자, 방향·연직 운동 방식, 시작점, 진단 변수 이름, 끝점 행을 읽습니다.
- **기타:** GIS용 KML/Shapefile 출력 유틸리티(gridplot, isochron, con2arcv 등)도 있습니다. KML 등고선은 교육 시나리오의 KML 어댑터로 등록할 수 있지만, 시간 차원이 필요한 확산 재생에는 NetCDF를 권장합니다.

**NetCDF·GRIB:**
- xarray(netCDF4 / cfgrib)로 읽습니다. CF 좌표 이름(lat/lon/time, `standard_name`)을 찾고, `time_bnds`가 있으면 평균 구간으로 씁니다.
- 고도 차원은 레벨별 프레임으로 나눕니다.
- `spread_variable`을 지정하면 앙상블 표준편차 같은 불확실성 격자를 함께 저장하고, 지도에서는 빗금으로 표시합니다.
- 칸이 너무 많으면 화면용으로 일정 간격만 골라 쓰고, 원본 파일은 그대로 보관합니다.

**GeoJSON:** 피처마다 `valid_start`, (`valid_end`), `value`, (`level_m`, `species`)가 있어야 합니다.

**가져올 때 하는 품질검사:**
- NaN·무한대 값, 음수, 값이 전부 0인 프레임을 셉니다.
- 단위와 물리량이 맞는지 봅니다(예: 공기 중 농도인데 nSv/h면 거부).
- 단위를 파일에서도 신고값에서도 찾을 수 없으면 거부합니다(단위를 짐작하지 않음).
- 같은 파일을 다시 올리면 SHA-256으로 거부합니다.

모델의 물리 계산은 하지 않습니다. 이 시스템은 수집, 검증, 시각화만 맡습니다.

## 3. 품질검사와 자동 탐지 (모두 "시스템 자체 탐지 — 공식 경보 아님")

| 항목 | 규칙 (기본값, `QcConfig`) |
|---|---|
| 이상값(spike) | 최근 값들의 중앙값 대비 robust z > 6 **이고** 차이 > 30 nSv/h |
| 실패(fail) | 음수, 10 mSv/h 초과(장비·전송 오류로 보고 확인), 미래 시각 |
| 평탄(flatline) | 0이 아닌 같은 값이 12회 연속 |
| 관측소 지연·중단 | 보고 주기 × `RAD_STALE_FACTOR`(3) 동안 수신 없음. 자료가 다시 들어오면 자동 해제 |
| 수집 지연 | 데이터 소스의 마지막 성공 시각이 주기 × 3을 넘음 |
| 모델-관측 차이 | 지금 유효한 승인 선량률 결과에서 관측소 5곳 이상 중 FAC2(모델이 관측의 0.5~2배) 비율이 50% 미만 |

- 품질검사에 걸린 값도 지우거나 고치지 않습니다. `qc_status`·`qc_flags`만 붙여 보존합니다.
- 비교 통계는 FB, NMSE, FAC2입니다(Chang & Hanna 2004). 모델 값은 관측소 위치에서 격자를 쌍선형 보간해 구합니다.
- 관측소 색 구간(<100, 100–200, … nSv/h)은 화면 표시용입니다. 법정 기준이나 보호조치 기준이 아닙니다.

## 4. 데이터베이스 (마이그레이션 `004_radiation_dispersion.sql`)

| 테이블 | 담는 내용 |
|---|---|
| `rad_stations` | 위치(PostGIS), 운영기관, 검출기, 보고 주기, 상태, 출처·라이선스, `is_sample` |
| `rad_measurements` | 관측 시각, 평균 구간, 물리량, 원래 값·단위, nSv/h 값(Sv 계열일 때만), 품질검사 상태·플래그, 수집 시각 |
| `dispersion_runs` | 모델·버전·기관·출처·라이선스, 물리량·단위·핵종·고도, 원본 파일 경로와 SHA-256, 실행 시각, 유효시간, 영역, 기상 입력 메타데이터, 방출 정보(받은 그대로), 가정·한계·불확실성·검증, 가져오기 품질검사 결과, 검토 상태 |
| `dispersion_frames` | 프레임별 유효시간·고도·핵종, 격자 npz 또는 GeoJSON 파일 경로, 최소·최대값, 불확실성 격자 유무 |
| `dispersion_trajectories` | 궤적 끝점 |
| `rad_alerts` | `origin = official \| system`. 발령기관, 원문 링크, 영역(geometry), 만료 시각, 해제 시각 |

## 5. API

| 경로 | 설명 |
|---|---|
| GET `/api/radiation/stations?bbox&network&include_sample` | 관측소와 최신 관측값, 경과 시간, 지연 여부 |
| GET `/api/radiation/measurements?station=<id \| network:station_id>&from&to` | 관측 시계열 (최대 366일) |
| GET `/api/radiation/alerts?origin=official\|system\|all&open_only` | 공식 경보와 시스템 탐지를 **따로 된 목록**으로 돌려줌 |
| POST `/api/radiation/import-csv` (운영자) | `file` + `meta{network, source, license, mapping, unit?, quantity, time_format, tz, period_s}` |
| POST `/api/radiation/alerts/official` (관리자) | 공식 발표 수기 등록. 발령기관과 원문 URL 필수 |
| POST `/api/radiation/alerts/{id}/resolve` (운영자) | 시스템 탐지만 해제할 수 있습니다. 공식 경보는 발령기관의 취소나 만료로만 끝납니다. |
| POST `/api/radiation/sample?action=load\|clear` (관리자) | 샘플 모드. 넣기는 `RADIATION_SAMPLE_MODE=true`일 때만 됩니다. |
| GET `/api/dispersion/runs?status` | 승인된 결과 목록 (그 밖의 상태는 운영자만) |
| GET `/api/dispersion/metadata?run_id` | 출처, 기상 입력, 불확실성, 품질검사, 레벨·핵종별 프레임 목록 |
| GET `/api/dispersion/timeline?run_id&level_m&species` | 프레임 목록 (유효시간, 최소·최대값, 불확실성 격자 유무) |
| GET `/api/dispersion/forecast?run_id&idx\|time&level_m&species&bbox&max_cells` | 격자 값과 불확실성 격자, 또는 GeoJSON |
| GET `/api/dispersion/trajectories?run_id` | 궤적 |
| GET `/api/dispersion/compare?run_id&time&level_m` | 모델과 관측 비교 (같은 물리량일 때만, 아니면 409) |
| POST `/api/dispersion/runs` (운영자) · `/runs/{id}/review` (관리자, 올린 사람 제외) · DELETE (관리자) | 등록, 검토, 삭제 |

기존 통합 상황실 요약 `/api/radiation/latest`는 실제 관측 가운데 최근 6시간 값만 씁니다. 샘플은 넣지 않습니다.

## 6. 설치·운영

```bash
cp .env.example .env     # DISPERSION_DATA_DIR, (선택) RAD_CAP_URL, RADIATION_SAMPLE_MODE
docker compose up -d --build
# 화면: https://<host>/radiation   등록·검토: https://<host>/radiation/admin
```

**정기 수집 (워커):**
- `rad_health`(5분): 관측소 지연, 수집 지연, 모델-관측 차이를 점검합니다.
- `rad_cap`(5분): 관리자 화면에서 켜고 URL을 설정한 뒤 동작합니다.

**IERNet 자료 넣기:**
1. 기관 사이트에서 CSV를 내려받습니다.
2. `/radiation/admin`에서 네트워크 코드(예: IERNET), 출처, 이용조건, 단위를 입력합니다. 단위는 파일에 적힌 그대로 씁니다.
3. 열 이름(관측소 코드, 위도, 경도, 시각, 값)을 지정하고 가져옵니다.

**업로드 크기:** nginx는 `/api/monitor/dispersion/runs`만 210 MB까지 받도록 설정되어 있습니다. `DISPERSION_MAX_UPLOAD_MB` 기본값은 200입니다.

**운영 중 점검:**
- `/radiation/admin`의 "수집 소스 상태"
- `/api/radiation/status`
- 시스템 탐지 목록의 "관측소 자료 수신 지연·중단"

## 7. 테스트

```bash
cd backend && pytest -q tests/test_radiation.py     # 10개 (전체 50개)
npm run test:radiation                              # 색 구간, 로그 범례, 불확실성 투명도
```

테스트 범위:
- 단위 계열 분리
- 품질검사 규칙
- CSV 열 지정과 CP949 인코딩
- CAP(실제 경보만 받고, 훈련·무관 경보 제외, "위도,경도" 순서 변환)
- HYSPLIT packed cdump: 안내서의 레코드 구조대로 만든 시험 파일 사용
- tdump, NetCDF와 불확실성 격자, GeoJSON 프레임
- 등록 → 검토 → 공개 흐름
- 물리량이 다른 결과의 비교 거부(409)
- 샘플 격리(상황실 요약 제외, 샘플끼리만 비교)
- 관측소 지연 알림

**검증하지 못한 것:** 이 개발 환경에는 외부망이 없어 다음 두 가지는 확인하지 못했습니다. 배포 후 실제 파일과 피드로 확인해야 합니다.
- 실제 HYSPLIT·FLEXPART 출력 파일
- 실제 CAP 피드
