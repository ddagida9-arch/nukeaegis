# AI 대피 경로 안내 (`/evacuation`) — 설치·운영 설명서

> 통합 이후: 이 기능은 통합 상황실 `/monitor`의 모듈입니다. 기존 주소는 `/monitor?m=…`로 이동합니다. 통합 구조는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


이 기능은 실제 도로망(OpenStreetMap)을 따라 대피 경로를 계산합니다.
- 직선거리나 직선 방향은 안내하지 않습니다.
- 도로망 자료가 없거나 경로를 찾지 못하면, 경로 대신 이유와 실내 대피 안내를 보여줍니다.

## 1. 안전 원칙

| 원칙 | 구현 |
|---|---|
| 공식 지침 우선 | `backend/app/evacuation/policy.py`가 경로 계산보다 먼저 실행됩니다. 아래 경우에는 **경로를 만들지 않고** 실내 대피 안내만 돌려줍니다(`mode: shelter_in_place`). 사용자가 "대피(이동) 지시를 받았습니다"를 선택했을 때만 경로를 계산하고, 그때도 "공식 지시가 우선"이라는 경고를 붙입니다. |
| 핵재난에서 이동을 강요하지 않음 | 근거: FEMA 2022 p.43 "Get Inside, Stay Inside, Stay Tuned", Ready.gov |
| 통제정보 없음 ≠ 안전 | 최근 6시간 안에 갱신된 공식 통제정보가 없으면 "공식 통제정보" 불확실성(높음)을 붙입니다. GET `/road-closures` 응답에도 같은 문구가 들어 있습니다. |
| 위험 데이터 미확보 경고 | 검증된 위험지역이 없으면 "위험지역 정보" 불확실성(높음)을 붙입니다. 검증되지 않은 신고는 무시하지 않고 '주의' 구간으로 처리합니다(비용 ×3, 경로에 표시). |
| 위치정보 동의·최소 수집 | 아래 표 참고 |
| 통신 장애 대비 | 마지막 결과와 실내 대피 행동요령을 이 기기에 저장합니다. 서비스 워커(`public/evac-sw.js`)가 페이지 틀을 캐시해 오프라인에서도 열립니다. 경로 응답은 캐시하지 않아, 오래된 경로를 최신처럼 보여주지 않습니다. |
| 장애인·고령자 | 휠체어 프로필은 계단, `wheelchair=no`, 비포장 노면을 제외합니다. 고령자 프로필은 보행 속도를 낮게 잡습니다. 시설의 휠체어 접근이 불가로 보고되면 제외하고, 확인되지 않았으면 그렇다고 표시합니다. 그 밖에 큰 글씨 전환, 큰 터치 버튼, `aria-live` 안내, 키보드 조작을 지원합니다. |

경로를 만들지 않는 경우:
- 공식 지시가 실내 대피일 때
- 재난 종류가 핵·방사능·화학이고 공식 대피 지시가 확인되지 않았을 때
- 위치에 공식 방사선 경보(`rad_alerts`, origin = official)가 발효 중일 때

위치정보 처리:
- 위치를 쓰기 전에 동의 창을 띄웁니다. 동의하지 않아도 지도에서 위치를 직접 지정하거나 좌표를 입력할 수 있습니다.
- API는 `consent: true`가 없으면 요청을 거부합니다(422).
- 서버는 좌표를 저장하지 않습니다(DB, 감사 로그 모두). 접속 로그에서도 좌표를 지웁니다: uvicorn 로그 필터와 nginx `access_log off`.
- 기기에 저장한 마지막 결과는 [위치 사용 중지·삭제] 버튼으로 지울 수 있습니다.

## 2. 도로망 (OpenStreetMap → PostGIS / pgRouting)

```bash
# 한국 전체 추출본 예시 (Geofabrik). 파일은 운영자가 받아 둡니다.
docker compose exec api python -m app.evacuation.import_osm /data/south-korea-latest.osm.pbf --source "Geofabrik south-korea 2026-10-28"
# 작은 지역은 관리자 API로 올려도 됩니다:  POST /api/evacuation/network (file, source)
```

**가져오기 (`app/evacuation/osm.py`, pyosmium):**
- `highway=*` 길을 교차점마다 끊어 `road_edges`로 저장합니다. 정점 id는 OSM 노드 id입니다.
- 저장하는 속성:
  - 도로 종류, 이름
  - 보행 가능·차량 통행 가능 여부
  - 차량 일방통행
  - 교량, 터널, 계단, 노면, `wheelchair` 태그
  - 제한속도, 길이
  - pgRouting A*에 필요한 x1, y1, x2, y2
- 같은 지역을 새로 가져오면 이전 자료는 비활성화합니다. 자료 시각(OSM 타임스탬프)과 가져온 시각을 응답에 함께 보여줍니다.
- 라이선스: ODbL 1.0 (© OpenStreetMap contributors).

**통행 규칙:**
- 차량: 차량 도로 등급이면서 `access`·`vehicle`·`motor_vehicle`·`motorcar`가 `no`나 `private`가 아닐 때
- 보행: `motorway`와 `motorroad=yes`(자동차전용도로)를 제외한 모든 길. `foot`·`access` 태그가 있으면 그것을 따릅니다.
- 일방통행(차량만): `oneway`, 회전교차로, 고속도로 등급의 암묵적 일방통행을 반영합니다.

**속도 (가정값, `graph.py`):**
- 보행 1.2 m/s, 고령자 0.9 m/s, 휠체어 0.8 m/s
- 차량은 도로 등급별 평균 속도. 제한속도가 있으면 그 80%를 상한으로 씁니다.
- 모두 측정값이 아닌 가정값이며, 화면에 그렇게 표시합니다.

**국내 도로·교통 공공데이터:** 국가교통정보센터의 실시간 소통·돌발상황 정보는 요청·응답 필드를 공개 문서로 확인하지 못해 **연동하지 않았습니다**. 그래서 혼잡도는 반영하지 않고, 차량 시간에는 "혼잡 미반영" 불확실성을 붙입니다. 통제정보는 운영자가 공식 발표를 등록해 넣습니다(아래 5장).

## 3. 경로탐색

엔진이 둘이고, 같은 비용(초)으로 계산합니다. 시험에서 두 엔진의 결과가 같은지 확인합니다.
- **pgRouting** (기본, 확장이 설치돼 있을 때):
  - 시설별 이동 시간: `pgr_dijkstraCost`
  - 경로: `pgr_aStar` (heuristic 4 × 과대추정하지 않도록 맞춘 계수)
- **Python**: 힙 기반 Dijkstra와 A*(대권거리 / 최고 속도). pgRouting이 없을 때 쓰는 대체 엔진입니다.
- 설정: `EVAC_ENGINE` = `auto` | `pgrouting` | `python`

**비용 규칙:**

| 구간 | 처리 |
|---|---|
| 공식·운영자 통제(`closed`, 해당 이동수단) | 제외 |
| 검증된 `avoid` 위험지역 | 제외 |
| `caution` 위험지역, 검증되지 않은 신고 | 시간 ×3, 경로에 "주의 구간"으로 표시 |
| 대체 경로 | 우선 경로가 지나는 구간에 ×2.5 벌점을 준 A*. 겹치는 비율이 85% 이상이면 버립니다. |
| 다른 대피시설 | 두 번째로 좋은 시설까지의 A* 경로 |

**대피시설 선택:**
- 제외: 운영 중단, 수용 초과(점유 ≥ 정원), 휠체어 접근 불가, 도로망으로 도달 불가
- 순위: 도로망 이동 시간 × (운영 상태 미확인 1.15) × (현재 인원 미확인 1.10)
- 대피시설의 핵·방사선 방호성능은 검증 근거가 있을 때만 인정하고, 그 밖에는 "미확인"으로 표시합니다.

**AI의 역할:** AI는 경로를 정하지 않습니다. 경로는 위 알고리즘이 정합니다. 추천 이유는 계산된 사실만으로 만든 규칙 기반 설명(`explanation`)입니다. 이 사실을 받아 문장을 다듬는 AI 설명은 Claude API 키를 넣은 뒤 같은 구조로 붙일 수 있습니다. 지금 기본값은 규칙 기반입니다.

## 4. API

| 경로 | 설명 |
|---|---|
| POST `/api/evacuation/routes` | `{origin{lat,lon}, profile: walk\|elderly\|wheelchair\|car, incident, official_instruction: shelter_in_place\|evacuate\|unknown, shelter_id?, max_km?, consent: true}` |
| POST `/api/evacuation/recalculate` | 위 요청 + `previous_edge_ids`. 이전 경로에 새 통제·위험 구간이 생겼는지 알려 주고, 고른 시설을 쓸 수 없게 되면 다른 시설로 다시 안내합니다. |
| GET `/api/evacuation/shelters?lat&lon&radius_km&profile` | 직선거리 순 목록 (운영 상태, 정원, 남은 인원, 접근성, 주의사항) |
| GET `/api/evacuation/hazards?bbox` · `/road-closures?bbox` | GeoJSON (검증 여부·공식 여부, 발령기관, 유효시간) |
| GET `/api/evacuation/status` | pgRouting 사용 가능 여부, 도로망 가져오기 이력 |
| POST `/road-closures`, `/hazards` · POST `/{kind}/{id}/end` (운영자) | 등록과 종료. 발령기관, 공식·검증 여부, 유효시간은 필수입니다. |
| PUT `/api/evacuation/shelters/{id}/status` (운영자) | 운영 상태 `open\|closed\|full\|unknown`, 현재 인원, 정원 보정, 휠체어 접근, 보고자 |
| POST `/api/evacuation/network` (관리자) | OSM 파일 업로드 (`EVAC_MAX_UPLOAD_MB`, 기본 512) |

**`routes` 응답 구성:**
- `policy` (mode, reasons, official_alerts, guidance)
- `routes[]`: kind, 거리, 시간, 도로 구간 geometry와 도로망 밖 연결 구간, 교량·터널·계단 수, 지나는 주의 구간, 주요 경유 도로
- `shelters[]`
- `freshness`: 도로망, 통제, 위험, 대피시설, 운영상태 각각의 갱신 시각과 혼잡도 연동 여부
- `uncertainty[]` (high / medium / low)
- `explanation`, `emergency_contacts`, `privacy`

## 5. 운영

- **통제·위험 등록:** 경찰, 지자체, 도로공사 등의 공식 발표를 받으면 운영자가 선이나 면으로 등록하고 `official`·`verified`를 표시합니다.
  - 시민 신고는 `verified=false`로 등록하면 '주의'로만 반영됩니다.
  - 상황이 끝나면 `/end`로 종료합니다.
- **대피시설 운영 상태:** 개방, 만원, 폐쇄를 `/shelters/{id}/status`로 갱신합니다. 갱신 시각이 화면에 그대로 나옵니다.
- **Docker:** `db` 서비스는 `deploy/db/Dockerfile`(postgis/postgis:16-3.4에 `postgresql-16-pgrouting` 추가)로 빌드합니다. 마이그레이션 `005_evacuation.sql`이 `CREATE EXTENSION pgrouting`을 실행하며, 확장이 없으면 Python 엔진으로 자동 전환합니다.

## 6. 테스트

```bash
cd backend && pytest -q tests/test_evacuation.py     # 11개 (전체 61개)
npm run test:evacuation                              # 경로 위 보간, 재계산 거리 판정, 좌표 입력, 기기 저장
```

테스트 범위 (합성 OSM 격자 사용):
- 교차점 분할과 통행 규칙
- 두 엔진의 결과 일치
- 경로가 도로 위로만 지나는지
- 공식 통제 회피와 재계산 시 이전 경로 변경 감지
- 검증된 위험지역 회피와 미검증 신고의 주의 처리
- 일방통행, 휠체어 계단 회피
- 수용 초과·운영 중단 시설 제외와 재안내
- 핵·방사능 상황의 실내 대피 정책, 공식 경보에 따른 이동 금지
- 동의 필수, 로그의 좌표 제거
- 도로망이 없을 때 직선 안내를 하지 않는지

**검증하지 못한 것:** 이 개발 환경은 외부망이 막혀 실제 한국 OSM 추출본은 받지 못했습니다. 화면 예시도 합성 샘플 도로망입니다. 배포 서버에서 추출본을 가져온 뒤 실제 지역에서 경로를 확인하세요.
