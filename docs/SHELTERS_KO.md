# 전국 대피시설 3D 디지털 트윈 (`/shelters`) — 설치·운영 설명서

> 통합 이후: 이 기능은 통합 상황실 `/monitor`의 모듈입니다. 기존 주소는 `/monitor?m=…`로 이동합니다. 통합 구조는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


시민용 화면 `/shelters`와 관리자 화면 `/shelters/admin`이 있습니다. 민방위 대피시설 공공데이터와 관리자가 검증한 정보를 하나의 검색 서비스로 묶습니다.

## 1. 원칙

| 원칙 | 구현 |
|---|---|
| 공공데이터와 관리자 입력 분리 | 공공데이터는 `shelters`의 원래 열에 들어가며 동기화 때만 바뀝니다. 관리자 입력은 `shelter_changes`·`shelter_documents`·`shelter_photos`·`shelter_entrances`·`shelter_models`에 따로 저장되고, **다른 관리자가 승인한 뒤에만** `shelters.admin_attrs`를 통해 화면에 반영됩니다. 다시 동기화해도 승인된 관리자 값은 지워지지 않습니다. |
| 출처 표시 | 응답의 모든 항목에 출처(`origin`)가 붙습니다: `public`(공공데이터) · `admin`(관리자 확인) · `operator_report`(운영자 보고) · `unknown`(미확인). 관리자가 공공데이터 값을 정정하면 두 값을 함께 보여줍니다. |
| 미확인 저장 | 공공데이터에 없고 승인된 관리자 값도 없는 항목은 NULL로 저장하고 '미확인'으로 표시합니다. 필터의 '예'는 확인된 값만 찾습니다. 미확인을 '없음'으로 취급하지 않습니다. |
| 핵방호 자동 분류 금지 | 내부 관리등급은 승인된 문서와 자료원의 지정 여부로만 정합니다. 시설명, 유형, 지하 여부, 면적, 수용인원은 등급에 영향을 주지 않습니다(시험으로 확인). |
| 민감정보 비공개 | 문서 원본은 시민 API로 내보내지 않습니다. 공개 API는 승인된 문서의 건수만 보여주고, `sensitivity=public`인 문서만 제목·기관·일자를 보여줍니다. 3D 모델은 `exterior`와 `public_interior`만 받습니다. 내부 방호 구조가 포함되었다고 표시하면 등록을 거부합니다. 사진은 다시 인코딩해 EXIF(위치·기기)를 지웁니다. |
| 잔여 인원 추정 금지 | 실시간 입실 인원이 없거나 `SHELTER_OCCUPANCY_STALE_MIN`(기본 30분)보다 오래되었으면 잔여 인원을 계산하지 않고 그 이유를 보여줍니다. |
| 위치정보 | 동의 창을 거친 뒤에만 현재 위치를 씁니다. 서버는 저장하지 않으며 접속 로그에서도 좌표를 지웁니다(uvicorn 필터, nginx `access_log off`). |

## 2. 내부 관리등급 (공식 인증 아님)

| 등급 | 의미 | 근거 (`app/shelters/grade.py`) |
|---|---|---|
| A | 방호성능 검증 자료 확보 | 승인된 `protection_full` 문서 |
| B | 일부 방호성능 자료 확보 | 승인된 `protection_partial` 문서, 또는 기존 방호 근거 기록(001의 `protection_evidence`) |
| C | 일반 민방위 대피시설 | 민방위 대피시설 공식 목록 자료원(`config.designation = civil_defence`) 또는 승인된 `designation` 문서 |
| U | 방호성능 미확인 | 위 어느 것도 없음. 예: 관리자가 문서 없이 등록한 시설, 민방위 지정이 아닌 자료원 |

- 모든 응답에 `official_certification: false`와 다음 안내문이 붙습니다: "내부 데이터 관리 구분이며 국가 공식 인증등급이 아닙니다. 핵폭발·방사선 방호 성능을 보장하지 않습니다."
- C는 "방호성능 검증 여부: 미확인 (일반 민방위 대피시설)"로 표시합니다.
- 001의 `protection_class`(A=일반, B=낙진, C=복합)는 기존 상황실 화면 호환을 위해 그대로 둡니다. 새 등급과 글자가 겹치므로, 새 화면은 `grade` 객체만 씁니다.

## 3. 공공데이터 확인 결과 (2026-10-29)

| 자료 | 형식 | 상태 |
|---|---|---|
| 행정안전부_민방위대피시설 (공공데이터포털 15044951) | 전국 CSV. 약 18,676건. 좌표는 EPSG:5174(Bessel 중부원점TM). 매일 자동 갱신(약 2일 전 상태). 이용허락범위 제한 없음 | **연동**: 자료원 `mois_shelter_file`. 설정된 URL에서 받거나 받은 파일을 올립니다. 좌표는 pyproj로 WGS84로 바꿉니다. |
| 민방위대피시설 표준데이터 (15021098) | 다운로드 `https://file.localdata.go.kr/file/civil_defense_shelter_info/info` | 위 자료원의 기본 URL로 넣었습니다. 이 환경에서는 외부망이 막혀 실제 내려받기는 확인하지 못했습니다. |
| 행정안전부_민방위대피시설 조회서비스 OpenAPI (15155067) | REST | **미구현**: 요청·응답 필드를 공식 문서로 확인하지 못했습니다. 자료원 `mois_shelter_openapi`(kind=pending)로 등록만 했습니다. |
| 재난안전데이터 공유플랫폼 민방위대피소 (dataSn=834) | REST, 이용신청 필요 | **미구현**: 명세 비공개. `safetydata_shelter`(pending) |
| 행정안전부_수용_공간_시설 (15150673) | 파일 | **미구현**: 필드 미확인. 민방위 지정 목록이 아니므로 연동해도 등급 U |
| 남양주시 민방위 대피시설 (15144110) | 파일, 연간. 열: 민방위대피시설명·구분·소재지 도로명/지번주소·면적·대피가능인원수·개방여부·평시활용유형·관리기관명 | `shelter_csv` 업로드로 넣을 수 있습니다. 좌표 열이 없어 지도에는 나오지 않습니다. 주소 지오코딩은 하지 않았습니다. |
| 대전 대덕구 (15159914) | 파일, 위도·경도 있음 | `daedeok_shelter_file` (수동 업로드) |
| 서울 서초구 (15094221) | 파일. 공공누리 제4유형(상업적 이용금지·변경금지) | `seocho_shelter_file`. `SHELTER_ALLOW_NONCOMMERCIAL=true`가 아니면 **수집을 거부**합니다. |

**전국 파일의 열 이름:** 공식 명세를 열람하지 못했습니다. 그래서 별칭 목록(`app/adapters/shelters.py`의 `ALIASES`)으로 읽습니다. 예: 관리번호, 민방위대피시설명/시설명/사업장명, 도로명전체주소, 시설면적/소재지면적, 대피가능인원수, 영업상태명, 좌표정보x(epsg5174) 등. 시설명 열을 찾지 못하면 실제 헤더 목록을 오류로 돌려주고 아무것도 바꾸지 않습니다. 처음 동기화할 때 결과를 확인하세요.

**좌표계:** 좌표계는 자료원 설정(`config.crs`)이나 열 이름(예: `epsg5174`)에 명시된 경우에만 씁니다. 표시 없는 x·y 열은 추측해서 변환하지 않습니다. 변환 결과가 한반도 범위를 벗어나면 버립니다.

## 4. ETL (`app/shelters/etl.py`)

순서: 받기 → ZIP 풀기 → 문자 인코딩 판별(UTF-8·CP949) → 별칭 매핑 → 좌표 변환 → 검증 → 바뀐 것 판별(`content_hash`) → upsert → 사라진 시설 처리 → 등급 재계산 → 품질 점검 → 실행 기록(`shelter_sync_runs`)

- **사라진 시설:** 전체 스냅샷 자료원(`full_snapshot`)에서 빠진 시설은 지우지 않습니다. `publish_status = removed`로 숨기고, 다시 나타나면 되살립니다.
  - 받은 건수가 기존의 50% 미만이면 파일이 잘렸을 수 있으므로 이 단계를 건너뜁니다.
- **주기 실행:** 워커가 `interval_s`(기본 1일)마다 실행합니다. 관리자 화면이나 `POST /api/admin/shelters/sync`로 바로 실행할 수도 있습니다.
- **라이선스:** `config.license_flags.noncommercial`이 켜진 자료원은 상업 운영에서 수집하지 않습니다.
- 지역(시도·시군구)과 아이콘 분류(`type_group`)는 주소·공시 유형에서 만듭니다. 화면 표시에만 씁니다.

## 5. 데이터 품질 점검 (`app/shelters/quality.py`)

동기화와 승인 때마다 다시 계산합니다. 자동으로 고치지 않습니다.

| 점검 | 심각도 |
|---|---|
| 좌표 없음, 좌표가 대한민국 범위 밖 | error |
| 주소 없음, 수용인원 없음, 수용인원 0명, 데이터 기준일 400일 경과, 다른 출처에 같은 이름 시설이 30m 안에 있음(중복 의심), 방호 근거 기록은 있으나 문서 파일 없음 | warning |
| 공시 수용인원이 면적 ÷ 0.825㎡보다 5% 이상 많음 | warning |
| 시도 판독 불가, 면적 없음, 지상·지하 미확인, 연락처 없음 | info |

0.825㎡ 기준의 출처: 1인당 소요 전용 면적 기준 0.825㎡ (서울특별시 안전누리집).

## 6. 수용인원 4종

| 값 | 출처 | 갱신 |
|---|---|---|
| 공시 수용인원 | 공공데이터 `대피가능인원수` | 동기화. 관리자가 수정할 수 없습니다. |
| 현장 검증 수용인원 | 관리자 제안 `capacity_verified` | 승인 후 반영. 조사일과 근거를 함께 저장합니다. |
| 현재 이용 가능 인원 | 운영자 입력 `available_now` | 즉시 반영. 시각을 기록합니다. |
| 실시간 입실 인원 | 운영자 보고 또는 계수기 API (`occupancy_source`) | 측정 시각을 함께 저장합니다. 미래 시각은 거부합니다. |

- 잔여 인원 = (현재 이용 가능 → 현장 검증 → 공시 중 먼저 있는 값) − 실시간 입실 인원
- 실시간 입실 인원이 있고 최신일 때만 계산합니다.
- 모든 변경은 `shelter_capacity_log`와 감사로그에 남습니다.

## 7. API

**공개 API** (`PUBLIC_READ=true`이면 로그인 없이):

| 경로 | 설명 |
|---|---|
| GET `/api/shelters` | 검색과 필터 |
| GET `/api/shelters/nearby?lat&lon&radius_km` | 반경 검색. 거리순이며 카카오·네이버 길찾기 링크를 붙입니다. |
| GET `/api/shelters/{id}` | 상세: 항목별 값과 출처, 등급, 수용인원 4종, 운영 상태, 승인된 출입구·사진·모델, 문서 건수, 지하 정보, 출처·라이선스 |
| GET `/api/shelters/capacity?ids=` 또는 필터 | 수용인원 4종과 잔여 인원(또는 계산하지 않은 이유) |
| GET `/api/shelters/geojson?cluster=none\|sido\|grid&cell_deg` | 지도용. 시도별 묶음, 격자 묶음, 개별 점 |
| GET `/api/shelters/regions` | 시도·시군구별 시설 수 |
| GET `/api/shelters/photos/{id}` | 승인된 공개 사진 |

`/api/shelters`의 필터:
- `q`: 시설명·주소·관리번호
- `sido`, `sigungu`
- `underground`
- `area_min`, `area_max`
- `capacity_min`, `capacity_max`
- `operating=open,full,closed,unknown`
- `accessible`
- `grade=A,B,C,U`
- `protection_checked`: A·B만
- `emergency_power`, `water_supply`
- `lat`, `lon`, `radius_km`
- `bbox`
- `sort`, `limit`, `offset`

기존 `bbox` 목록 응답의 키(`count`, `total_in_db`, `items[].protection_class` 등)는 그대로 유지합니다.

**관리 API** (운영자 이상):

| 경로 | 설명 |
|---|---|
| POST `/api/admin/shelters/sync?source=` (+ 파일) | 공공데이터 동기화 |
| GET `/sources`, `/sync-runs` | 자료원과 실행 이력 |
| GET `/quality?code=`, POST `/quality/recheck` | 품질 점검 |
| GET `/api/admin/shelters` | 미게시 시설 포함 목록 |
| GET `/{id}`, `/{id}/history` | 상세와 감사로그·수용인원 이력 |
| POST `/api/admin/shelters` | 시설 등록. 승인 대기로 시작하며 등급은 U입니다. |
| POST `/{id}/changes` | 정보 수정 제안. 근거가 필수입니다. 좌표는 관리자 등록 시설만 바꿀 수 있습니다. |
| POST `/{id}/documents` | PDF·PNG·JPEG. 파일 시작 바이트를 검사하고 SHA-256을 기록합니다. |
| POST `/{id}/photos` | 사진 |
| POST `/{id}/entrances` | 출입구. 시설에서 1km 안이어야 합니다. |
| POST `/{id}/models` | https URL. 제작·버전·검증기관·검증일·라이선스가 필수입니다. |
| PUT `/{id}/operations` | 운영 상태, 현재 이용 가능 인원, 실시간 입실 인원, 값 지우기 |
| GET `/queue`, POST `/review` | 승인·반려. 제출자 본인은 할 수 없습니다(`SHELTER_ALLOW_SELF_REVIEW`). |
| GET `/documents/{id}/file` | 문서 내려받기. 감사로그에 남습니다. |

## 8. 화면

**`/shelters` (시민용):**
- 지도: 전국 시도별 묶음 → 격자 묶음 → 개별 시설로 바뀝니다. 아이콘은 시설 유형, 색은 내부 관리등급입니다.
- 필터 10종을 제공합니다.
- 상세 패널: 항목별 출처 표시, 수용인원 4종, 출입구, 사진, 출처·라이선스, 길찾기 링크
- 3D 보기:
  - OSM 3D 건물
  - 지하 공간 보기: 지표를 반투명하게 하고, 층수·면적이 확인된 시설만 "개략 도식"을 그립니다. 실제 구조가 아니라고 표시합니다.
  - 승인된 BIM·3D 모델

**`/shelters/admin` (관리자용):** 공공데이터 동기화, 검증·승인, 시설 관리(정보 수정·수용인원·문서·사진·출입구·모델·변경 이력), 시설 등록, 데이터 품질

## 9. 설치·운영

- **Python 패키지:** `pyproj`(좌표 변환), `pillow`(사진 재인코딩)를 `backend/requirements.txt`에 추가했습니다.
- **Docker:** `shelterdata` 볼륨을 `/data/shelters`에 연결합니다(api와 worker 공용). 문서 원본이 들어 있으니 백업과 접근 권한을 관리하세요.
- **nginx:** 동기화 파일 업로드는 110MB까지 받습니다. `/api/shelters`와 `/api/monitor/shelters`는 접속 로그를 남기지 않습니다.
- **환경변수:** `.env.example` 참고
  - `SHELTER_FILES_DIR`
  - `SHELTER_MAX_UPLOAD_MB`
  - `SHELTER_ALLOW_SELF_REVIEW`
  - `SHELTER_ALLOW_NONCOMMERCIAL`
  - `SHELTER_OCCUPANCY_STALE_MIN`
- **첫 동기화:** `/shelters/admin` → 공공데이터 동기화 → "행정안전부 민방위대피시설 (전국 파일)" 행에서 [URL에서 받기]를 누릅니다. 받기에 실패하면 공공데이터포털에서 받은 파일로 [파일로 동기화]를 합니다. 결과에서 다음을 확인하세요:
  - 좌표변환 건수가 전체와 비슷한지
  - 좌표없음 건수
  - 품질 점검 결과
- **라이트 모드**(백엔드 없음): 목록은 빈 결과와 안내를 돌려주고, 상세·수용인원은 503을 돌려줍니다.

## 10. 테스트

```bash
cd backend && pytest -q tests/test_shelters.py   # 10개 (전체 71개)
npm run test:shelters                            # 필터 → 쿼리, 지도 표현 단계, bbox, 도식 크기
```

시험 범위:
- EPSG:5174 → WGS84 변환 오차 1m 미만
- 표시 없는 좌표계는 쓰지 않음
- 지역 판독
- ZIP과 CP949 파일
- 신규·변경·동일·사라진 시설 판별, 잘린 파일 보호, 헤더 오류
- 상업적 이용금지 자료원 거부, 미구현 자료원 건너뜀
- 공공데이터 → C, 승인 문서 → B·A, 반려 문서 무시, 지하·시설 속성은 등급에 영향 없음
- 필터, 반경 검색, 시도·격자 묶음, '미확인' 표시
- 수용인원 4종 분리, 오래된 입실 정보로 잔여 인원을 계산하지 않음, 미래 시각 거부
- 본인 승인 금지, 승인 뒤 반영, 재동기화 뒤 관리자 값 유지, 공공 값·관리자 값 함께 표시
- 문서 비공개와 다운로드 권한
- 사진 EXIF 제거와 승인 전 비공개
- 등록 시설의 승인 전 비공개, 출입구 거리 제한, 내부 도면 모델 거부, 권한
- 로그에서 좌표 제거

**검증하지 못한 것:** 이 개발 환경은 외부망이 막혀 실제 전국 파일을 받지 못했습니다. 시험과 화면 예시는 '[합성]'·'[샘플]'로 표시한 합성 데이터입니다. 배포 서버에서 첫 동기화 결과(열 매핑, 좌표 변환)를 꼭 확인하세요.
