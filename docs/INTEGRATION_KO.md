# NUKE AEGIS 통합 상황실 (`/monitor`) — 통합 구조 · 설치 · 운영 · 시험 결과

5개 기능을 별도 데모 화면이 아니라 하나의 운영 화면으로 묶었습니다. 이 화면은 Cesium Viewer 1개를 공유합니다. 통합한 기능은 다음과 같습니다.

1. 실시간 기상·풍향·풍속
2. 핵폭발 재난 시나리오 3D 시각화
3. 방사성 물질 대기확산·환경방사선 모니터링
4. AI 대피 경로 추천
5. 전국 대피시설 DB

## 1. 구조

```
/monitor  (components/monitor/CommandCenter.tsx — 셸, Viewer 1개 생성)
 ├─ 재난 상황  (기존 상황실 기능: 이벤트·AI 분석·타임라인 — 셸 내장)
 ├─ 기상·바람  components/monitor/weather/WeatherConsole.tsx
 ├─ 재난 시나리오  components/scenario/ScenarioApp.tsx      ┐
 ├─ 방사선·확산   components/radiation/RadiationApp.tsx    │ embed 모드:
 ├─ 대피 경로     components/evacuation/EvacuationApp.tsx  │ 공유 Viewer + 셸의 슬롯
 └─ 대피시설      components/shelters/ShelterApp.tsx       ┘
공통 계층: lib/ops/* (모듈 계약·레이어 정의·데이터 종류·연결 상태·좌표 해석), components/ops/* (ModuleFrame, OpsSources, ConnectionStatus, AdminNav)
엔진: components/earth/engine.ts — addListener()로 여러 모듈이 클릭·시점 이벤트를 함께 받음
```

**모듈 계약 (`lib/ops/embed.ts`):** 셸이 각 모듈에 넘기는 값은 다음과 같습니다.
- `eng`: 공유 엔진
- `active`: 패널을 표시할지 여부
- `layers`: 레이어 ON/OFF 상태
- `leftSlot`, `bottomSlot`: 조작부와 타임라인이 들어갈 DOM 위치
- `rightClass`
- `activate()`, `goto()`
- `command`: 통합 검색 결과 전달

모듈이 지키는 규칙:
- `components/ops/ModuleFrame.tsx`의 `useModuleEngine`을 씁니다. 독립 실행 시에는 Viewer를 직접 만들고, 셸 안에서는 공유 Viewer에 붙습니다.
- 모듈 레이어는 패널을 닫아도 남습니다. 레이어 스위치로 끕니다.
- 카메라 이동, 조명, 지표 반투명, 재생처럼 화면 전체에 영향을 주는 동작은 그 모듈이 열려 있을 때만 합니다.
- 다른 모듈이 열려 있을 때 이 모듈의 지도 객체(대피시설, 관측소, 모델 결과)를 누르면 이 모듈로 전환합니다.

**화면 구성:**
- 왼쪽: 통합 메뉴(모듈별 연결 상태 점), 통합 검색, 모듈 조작부, 전체 레이어
- 오른쪽: 활성 모듈의 정보 패널
- 아래: 모듈의 타임라인·범례, 그 모듈 자료원의 연결 상태와 마지막 갱신
- 모바일(1100px 이하): 지도 → 모듈 패널 → 조작부 순으로 쌓이고, 아래에 모듈 전환 탭바가 고정됩니다.

**기존 주소:** `/scenario`, `/radiation`, `/evacuation`, `/shelters`는 `/monitor?m=…`로 이동합니다(307). 그 밖의 화면은 그대로 둡니다.
- `/`(시뮬레이터), `/earth`, `/explosion`
- 관리자 화면: `/monitor/admin`, `/shelters/admin`, `/radiation/admin`, `/scenario/review`. 이제 공통 관리 메뉴로 서로 연결됩니다.

## 2. 이번 단계 변경 파일

| 구분 | 파일 |
|---|---|
| 신규 (프론트) | `components/ops/{ModuleFrame,OpsSources,ConnectionStatus,AdminNav}.tsx`, `lib/ops/{types,logic,client,embed}.ts`, `scripts/test-ops.cjs`, `scripts/e2e-ops.cjs` |
| 수정 (프론트) | `components/earth/engine.ts` (다중 리스너), `components/monitor/{CommandCenter.tsx,monitor.module.css,i18n.ts,AdminConsole.tsx}`, `components/monitor/weather/WeatherConsole.tsx` (draw·레이어 스위치), `components/{scenario/ScenarioApp,scenario/VisualLayer,scenario/ModelLayers,radiation/RadiationApp,evacuation/EvacuationApp,shelters/ShelterApp}`, 관리자 화면 3개 (공통 메뉴), `app/api/monitor/[...path]/route.ts` (경량 모드 연결 상태), `next.config.ts` (리다이렉트), `public/evac-sw.js` (오프라인 범위 /monitor), `package.json` |
| 삭제 | `app/{scenario,radiation,evacuation,shelters}/page.tsx` (단독 데모 화면 → 리다이렉트) |
| 신규 (백엔드) | `backend/app/routers/status.py`, `backend/migrations/007_ops_status.sql`, `backend/tests/test_ops.py` |
| 수정 (백엔드) | `app/main.py` (라우터, `/api/health`에 워커 상태), `app/worker.py` (Redis 하트비트), `app/pipeline/store.py` (`source_runs` 보존기간 정리) |
| 배포 | `docker-compose.yml` (worker 헬스체크 = 하트비트) |

## 3. API 의존성

새 외부 API는 없습니다. 기존 API와 그 상태는 다음과 같습니다.

| 모듈 | 외부 자료 (서버에서 호출) | 키 |
|---|---|---|
| 재난 상황 | USGS, GDACS, NASA FIRMS, Open-Meteo | FIRMS·Open-Meteo 상업용: 서버 환경변수 또는 관리자 화면(암호화 저장) |
| 기상 | 기상청 API허브 / 공공데이터포털, ECMWF open data | `KMA_APIHUB_KEY`, `DATA_GO_KR_KEY` (서버만) |
| 방사선·확산 | 기관 CAP 피드, 관측 CSV 업로드, 모델 결과 업로드 | — (공식 실시간 API는 미구현으로 표시) |
| 대피 경로 | OSM 도로망 (가져오기), pgRouting | — |
| 대피시설 | 행정안전부 전국 파일, 지자체 파일 | 일부 OpenAPI는 미구현으로 표시 |
| 통합 검색 | OpenStreetMap Nominatim (`/api/earth-search`, 서버 경유·속도 제한) | — |
| 지도 | Cesium ion, Google Photorealistic 3D Tiles (선택) | `NEXT_PUBLIC_*`: 브라우저 공개 토큰이므로 각 콘솔에서 도메인 제한 필수 |

**새 내부 API:**
- `GET /api/status` (조회 권한): 모듈별·자료원별 연결 상태
  - 상태 종류: 연결됨 / 갱신 지연 / 오류 / API 키 미설정 / 미구현 / 수동 등록 / 비활성 / 자료 없음
  - 승인된 모델 결과, 확산 결과, 도로망, 통제정보 같은 운영자 자료도 함께 보여줍니다.
  - 인프라 상태(API·DB·Redis·워커)를 함께 돌려줍니다.
  - 응답에 키 값은 들어가지 않고 설정 여부만 들어갑니다(시험으로 확인).
- `GET /api/admin/status/history?key&hours` (관리자): 실행 기록, 성공률, 평균 지연시간
- `GET /api/health`: `worker.alive` 추가. 하트비트가 120초 안에 기록됐는지로 판단합니다.

## 4. DB 마이그레이션

`007_ops_status.sql`:
- `source_runs` 표 (source_key, at, status, count, latency_ms, error)
- `data_sources`의 `last_run_at`이 바뀔 때마다 트리거가 한 줄씩 기록합니다. 일반 수집기, 기상·방사선 작업, 대피시설 ETL이 모두 같은 표를 갱신하므로, 실행 기록이 빠질 수 없습니다.
- 90일이 지난 기록은 보존기간 작업이 지웁니다.
- 기존 표는 바꾸지 않습니다. API나 워커가 시작할 때 자동으로 적용됩니다.

## 5. 표시 원칙

| 요구 | 구현 |
|---|---|
| 관측·예보·시뮬레이션 구분 | 모든 레이어에 데이터 종류를 붙입니다: 관측값 / 예보값 / 모델 결과(시뮬레이션) / 교육용 시각화(계산 아님) / 공식 발표 / 기준 자료 / 샘플. 시험에서 모든 종류가 표시되는지 확인합니다. |
| 출처·갱신 시각 | 아래 패널에 모듈별 자료원, 연결 상태, 마지막 성공 시각을 보여줍니다. 각 모듈 패널의 출처 표시는 그대로 둡니다. |
| 미연결 표시 | 연결된 실시간 자료가 없는 모듈은 "실시간 자료 미연결 — 빈 값은 '자료 없음'이며 '이상 없음'이 아닙니다"를 표시합니다. 경량 모드에서는 백엔드가 필요한 모듈을 모두 미연결로 표시합니다. |
| 서버 장애 | 상태 확인이 실패하면 상단 경고를 띄웁니다. 경고에는 장애 시작 시각, 마지막 정상 시각, 재연결까지 남은 초를 표시합니다. 재시도는 지수 백오프(5초→최대 5분)로 합니다. 화면의 자료는 마지막으로 받은 값으로 유지됩니다. |
| 수집 실패 | 자료원별 오류 메시지와 72시간 성공률을 관리자 '연결 상태'에서 봅니다. |
| 오프라인 | 서비스워커가 /monitor 화면 틀을 캐시합니다. 대피 모듈의 마지막 결과와 실내 대피 행동요령은 기기에 저장됩니다. |
| 자동 갱신 | 셸의 연결 상태는 1분마다 갱신합니다. 각 모듈은 자체 주기로 갱신합니다(이벤트 실시간 푸시 또는 2분, 방사선 2분, 경보 1분, 기상 10분, 대피 경로 1분 등). |
| 권한 | 시민은 조회만 할 수 있습니다. operator는 등록·운영을, admin은 승인·키·사용자 관리를 합니다. 관리 링크는 operator 이상에게만 보입니다. 본인 제출물은 본인이 승인할 수 없습니다. |
| API 키 | 서버 환경변수나 관리자 화면(암호화 저장)에만 둡니다. 브라우저에 내려가는 값은 공개 토큰(`NEXT_PUBLIC_*`)뿐입니다. |

## 6. 설치·실행

```bash
# 1) 개발 (백엔드 포함)
cp .env.example .env            # POSTGRES_PASSWORD, SECRET_KEY, ADMIN_EMAIL/PASSWORD, 각 API 키
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
uvicorn app.main:app --port 8000 &          # 마이그레이션 001~007 자동 적용
python -m app.worker &                       # 수집 워커 (하트비트 기록)
cd .. && npm ci && npm run build && MONITOR_API_URL=http://127.0.0.1:8000 npm start
# 브라우저: http://localhost:3000/monitor   (관리: /monitor/admin)

# 2) 경량 모드 (백엔드 없이)
npm ci && npm run build && npm start         # 미연결 모듈은 '미연결'로 표시

# 3) 배포
docker compose up -d --build                 # db(PostGIS+pgRouting) · redis · api · worker · web · nginx
docker compose ps                            # worker 상태가 healthy(하트비트)인지 확인
```

## 7. 시험과 결과 (2026-10-29, 이 개발 환경에서 실제 실행)

| 시험 | 명령 | 결과 |
|---|---|---|
| 백엔드 전체 (기존 + 통합) | `cd backend && pytest -q` | **74 passed** (이번 통합 시험 `test_ops.py` 3개 포함) |
| 프론트 단위 시험 | `npm run test:{weather,scenario,radiation,evacuation,monitor,shelters,ops,model,explosion,sound}` | **모두 통과** |
| 타입 검사·빌드 | `npx tsc --noEmit`, `npm run build` | **통과** (클라이언트 청크 53개 파싱 확인) |
| 통합 화면 E2E | `node scripts/e2e-ops.cjs http://localhost:3000 http://localhost:3001` | **15 passed, 0 failed** |
| 모바일 너비 390px | Playwright | 가로 스크롤 없음, 하단 모듈 탭바 표시 |
| Docker 설정 검증 | `docker compose config -q` | **통과** |
| Docker 이미지 빌드·실행 | `docker compose up --build` | **시험하지 못함**: 이 환경에서 Docker Hub 접근이 차단되어 기반 이미지를 받지 못했습니다(403). |

E2E 시험 항목은 다음과 같습니다.
- 6개 모듈을 차례로 전환하는 동안 Cesium Viewer가 정확히 1개인지
- 모듈마다 패널, 연결 상태, URL이 맞는지
- 활성 모듈 패널만 보이는지
- 레이어 스위치가 동작하고 저장되는지
- 데이터 종류 표시가 있는지
- 좌표 통합 검색이 되는지
- 기존 주소 4개가 307로 이동하는지
- 딥링크로 모듈이 바로 열리는지
- 페이지 오류가 0건인지
- 경량 모드에서 '미연결'을 표시하는지

**검증하지 못한 것:**
- 실제 외부 API(기상청, ECMWF, USGS, 공공데이터, Nominatim 주소 검색)와의 실연결: 외부망이 막혀 있어, 이 환경의 연결 상태 화면은 실제로 "오류/갱신 지연/미설정"을 표시합니다.
- 주소 검색: 코드 경로(서버 경유 Nominatim)는 기존 `/earth`와 같지만, 이 환경에서 실제 응답을 받아 보지는 못했습니다.
- 화면 예시의 방사선·대피시설 자료는 '[샘플]'로 표시한 합성 데이터입니다.
