# 핵재난 대응 교육 시나리오 (`/scenario`) — 설치·운영 설명서

> 통합 이후: 이 기능은 통합 상황실 `/monitor`의 모듈입니다. 기존 주소는 `/monitor?m=…`로 이동합니다. 통합 구조는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


민방위 교육, 시민 보호 교육, 방호시설 안내에 쓰는 3D 시나리오 화면입니다. CesiumJS 지구본(실제 지형, OSM 3D 건물) 위에 다음 두 계층을 **완전히 분리**해 그립니다.

| 계층 | 코드 | 무엇을 보여주나 | 수치의 의미 |
|---|---|---|---|
| **시각 연출** | `components/scenario/VisualLayer.ts`, `lib/scenario/visual.ts` | 섬광, 화구, 충격파 링, 버섯구름, 먼지, 가상도시 | 없음. 크기·높이·속도는 고정된 연출 상수이고, 연출 등급(S/M/L)으로만 커지거나 작아집니다. 위력(kt)이나 피해 반경과는 대응하지 않습니다. |
| **외부 모델 결과** | `components/scenario/ModelLayers.ts`, `backend/app/scenario/adapters.py` | 검토·승인된 외부 피해평가 모델 출력 (GeoJSON, KML/KMZ, 3D Tiles) | 모델이 제공한 값 그대로입니다. 이 시스템은 계산하지 않습니다. 화면에서는 빗금 무늬로 구분하고, 출처·버전·가정·불확실성·적용 한계를 함께 표시합니다. |

이 시스템이 하지 않는 일:
- 위력, 폭발 고도, 피해 반경, 사상자를 계산하지 않습니다.
- 표적 선택이나 피해 최적화 기능이 없습니다.

## 화면 구성

- **좌측 — 시나리오 설정**
  1. 교육용 시나리오 프리셋
  2. 가상 위치: 가상도시, 지도 클릭, 도시·좌표 검색
  3. 공중·지표 폭발 유형
  4. 교육용 연출 등급
  5. 날짜·현지 시각
  6. 주간·야간
  7. 카메라 모드(지도 수직 / 3D 조감 / 지상 시점), 3D 건물, 구름 이동 방향(연출)
- **중앙 — Cesium 3D 지도**
  - 가상도시: 실제 도시가 아닌 절차 생성 건물입니다. 이때 OSM 건물은 끕니다.
- **우측 — 피해평가 참고정보**
  - 위험 개념: 열복사, 폭풍압, 초기 방사선, 낙진·잔류 방사선, 건축물 방호성능, 실내와 외부의 차이
  - 모델 결과: 레이어 켜기·끄기와 출처 정보
  - 행동요령: 지금 단계를 강조합니다.
  - 대피·경보: 공식 링크, 교육 영상, 가까운 대피시설
- **하단 — 타임라인**
  - 재생, 일시정지, 처음으로, 속도(자동/1×~600×)
  - 로그 눈금: −2분 → 50시간
  - 교육 단계 표시: 경보 → 섬광 → 충격파 → 실내 대피 → +10분 → +1시간 → +7시간 → +24시간 → +49시간
- **섬광 효과**: 운영체제의 '동작 줄이기' 설정을 켠 사용자에게는 섬광 밝기를 25%로 낮춥니다.

## 교육 콘텐츠와 출처

`backend/seed/scenario_reference.json` 한 파일에 들어 있습니다. 모든 문장에 출처(`refs`)가 달려 있고, 이 출처가 실제로 있는지는 자동 테스트가 확인합니다.

| 출처 | 쓰인 곳 |
|---|---|
| FEMA, Planning Guidance for Response to a Nuclear Detonation, 3rd ed. (2022) | 피해구역은 관찰된 피해로 구분(pp.17–19), 위험방사선구역 ≥10 R/h·핫존 0.01–10 R/h(pp.34–35), "Get Inside, Stay Inside, Stay Tuned" 12–24시간(p.43), 적절한 대피처는 선량을 10배 이상 감소(p.46), 낙진 도착 전 10분 이상(p.54), 첫 1시간에 에너지의 절반 이상(p.33) |
| Ready.gov — Radiation Emergencies | 엎드려 피부 보호, 충격파 후 건물 안으로, 창문에서 떨어지기, 최소 24시간 대피, 오염 제거 |
| CDC — Preparing for Radiation Incidents (2024) | 낙진 정의, 유리 파편 부상, 피해구역별 특징 |
| 행정안전부 「비상시 국민행동요령」 영상 (서울시 안전누리집 게시, 국민안전방송) | 경보 시 지하·창문 없는 곳으로 대피, 섬광 시 행동, 낙진 통제구역 행동, 자가 제염 |
| DHS CDP AWR-923-W | 7:10 경험칙 |
| Glasstone & Dolan (1977) | 열복사(VII장), 폭풍(III–V장), 초기 방사선(VIII장), 낙진(IX장) 개념 |
| LLNL NARAC HotSpot 3.0 | KML 등고선 내보내기 기능과 모델의 적용 범위 |

## 외부 모델 결과 연동

### 지원 형식 (`backend/app/scenario/adapters.py`)

- **GeoJSON (RFC 7946)**
  - FeatureCollection, Feature, 단일 도형을 받습니다.
  - WGS84 경위도만 허용합니다. 다른 좌표계(`crs`)는 거부합니다.
  - 좌표 순서·범위, 링 닫힘, 피처 5,000개 이하, 좌표 25만 개 이하를 검사합니다.
  - 인식하는 속성: `label`, `value`, `unit`, `threshold`, `band`, `description`
- **KML/KMZ**
  - 예: HotSpot의 TEDE·Deposition Contour File
  - Placemark의 Polygon·LineString·Point·MultiGeometry와 ExtendedData를 읽어 GeoJSON으로 바꿉니다.
  - XML 폭탄과 외부 엔티티는 defusedxml로 차단합니다.
- **OGC 3D Tiles 1.0/1.1**
  - https로 된 `tileset.json` URL과 그 파일의 사본을 받아 구조(asset.version, geometricError, root.boundingVolume)를 검사합니다.
  - 3D Tiles를 배포하는 서버는 CORS를 허용해야 합니다.

### 출처 정보 (전부 필수)

- **필수:** `model_name`, `model_version`, `organization`, `source_url`, `license`, `assumptions[]`, `limitations[]`, `uncertainty`
- **선택:** `run_at`, `validation`, `input_summary`, `contact`
- 하나라도 빠지면 422 오류로 거부하고, 빠진 항목을 모두 알려 줍니다.

### 검토 절차

1. 운영자가 `/scenario/review`에서 등록합니다. 이때 상태는 `pending`(비공개)입니다.
2. **올린 사람이 아닌 관리자**가 승인하면 `approved`가 되고 공개됩니다.
   - 관리자 혼자 운영하는 환경에서만 `SCENARIO_ALLOW_SELF_REVIEW=true`로 이 제한을 풀 수 있습니다.
3. 등록, 승인, 반려, 삭제는 모두 감사 로그에 남습니다.
4. 같은 파일을 두 번 올리면 SHA-256으로 걸러냅니다(409).

## API

| 메서드·경로 | 권한 | 설명 |
|---|---|---|
| GET `/api/scenario/reference` | 공개 | 교육 콘텐츠와 출처 (캐시 1시간) |
| GET `/api/scenarios` / `/api/scenarios/{id\|slug}` | 공개 | 게시된 시나리오. `include_drafts=true`는 운영자 이상 |
| POST `/api/scenarios` · PATCH `/api/scenarios/{id}` | 운영자 | 설정은 엄격한 스키마로 검사합니다. 알 수 없는 필드(예: `yield_kt`)는 422. 프리셋은 관리자만 수정할 수 있습니다. |
| DELETE `/api/scenarios/{id}` | 관리자 | 프리셋은 삭제할 수 없습니다 (409) |
| GET `/api/scenarios/{key}/layers` | 공개 | 승인된 모델 결과. 없으면 `empty_note_ko`를 돌려줍니다. |
| GET `/api/model-outputs?status=` | 공개(approved) / 운영자(그 외) | |
| GET `/api/model-outputs/{id}`, `/geojson` | 공개(승인된 것) | GeoJSON 응답의 `k_global` 멤버에 출처 정보가 함께 실립니다. |
| POST `/api/model-outputs` | 운영자 | GeoJSON 또는 3D Tiles 등록 |
| POST `/api/model-outputs/kml` | 운영자 | multipart 형식(`file`, `meta` JSON). 최대 `SCENARIO_MAX_UPLOAD_MB`(기본 20) |
| POST `/api/model-outputs/{id}/review` | 관리자 | `{decision: approve\|reject, note}` |
| DELETE `/api/model-outputs/{id}` | 관리자 | |

기존 플랫폼의 요청 횟수 제한과 감사 로그가 그대로 적용됩니다. 백엔드 없이 띄운 간이 모드에서는 교육 콘텐츠와 프리셋만 정적 파일로 제공하고, 모델 결과는 빈 목록을 돌려줍니다.

## 설치·실행

```bash
# 기존 docker compose 스택 그대로 — 마이그레이션 003_scenarios.sql과 프리셋은 api가 시작될 때 자동 적용됩니다
docker compose up -d --build
# 브라우저: https://<host>/scenario  ·  등록·검토: https://<host>/scenario/review
```

- 실제 지형과 OSM 3D 건물을 보려면 `NEXT_PUBLIC_CESIUM_ION_TOKEN`이 필요합니다. 없으면 기본 지구본으로 표시합니다.
- nginx에서 업로드 크기를 제한한다면 `client_max_body_size`가 `SCENARIO_MAX_UPLOAD_MB`보다 커야 합니다.

## 테스트

```bash
cd backend && pytest -q tests/test_scenario.py   # 어댑터·출처 검사·권한·검토 절차 (전체 40개)
npm run test:scenario                            # 연출 타임라인, 로그 눈금, 가상도시, 교육 단계와 출처의 연결
```

## 결과 보고서 (PDF · Word)

시나리오 화면 상단의 보고서 메뉴와 `보고서` 탭에서 미리보기, PDF/Word 다운로드, 인쇄를 합니다. 근사 시뮬레이터 수치는 보고서 피해 값으로 넣지 않습니다. 자세한 내용은 [REPORTS_KO.md](REPORTS_KO.md).
