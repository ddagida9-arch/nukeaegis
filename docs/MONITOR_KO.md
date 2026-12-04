# NUKE AEGIS 통합 상황실 (1단계) — 설치·운영 안내

> 이 상황실은 5개 기능 모듈을 하나의 Viewer로 통합한 운영 화면입니다. 구조, 설치, 시험 결과는 [INTEGRATION_KO.md](INTEGRATION_KO.md)를 보세요.


한국형 AI 글로벌 군사·핵재난·재난안전 통합 모니터링 플랫폼의 1단계 구현입니다.
기존 사이트(핵재난 시뮬레이터 `/`, 지구 탐색 `/earth`, 3.0 시각화 `/explosion`)는 그대로 두고 `/monitor`, `/monitor/admin`을 추가했습니다.

## 1. 구성

```
브라우저 ──▶ nginx (HTTPS, /api 요청 제한)
              ├─ /            → Next.js (web)      화면 + /api/monitor 프록시
              ├─ /api/*       → FastAPI (api)      조회·인증·관리자·AI
              └─ /ws/events   → FastAPI WebSocket  실시간 갱신 알림
FastAPI ─▶ PostgreSQL 16 + PostGIS 3.4 (db)
        ─▶ Redis 7 (캐시·요청 제한·분산 잠금·Pub/Sub)
worker  ─▶ 외부 공개 API 수집 → 검증 → 정규화 → 중복 제거 → 저장 → 위험등급 → Redis 알림
```

| 경로 | 내용 |
|---|---|
| `backend/app/adapters/` | USGS, GDACS, Open-Meteo, NASA FIRMS, 민방위 대피시설(CSV·지자체 OpenAPI) 어댑터 |
| `backend/app/pipeline/` | HTTP 재시도·백오프·호스트별 호출 간격, 위험등급, 저장(upsert)·교차 중복·보존정책, 실행기 |
| `backend/app/routers/` | 조회 API, 인증, 관리자, 이상 증가 탐지·AI 상황보고 |
| `backend/migrations/001_init.sql` | 테이블 15개 (users, roles, data_sources, countries, cities, geo_events, security_events, disaster_events, radiation_observations, weather_observations, shelters, alerts, ai_analyses, watch_areas, audit_logs) |
| `components/monitor/` | 상황실 화면, Cesium 레이어, 관리자 콘솔 |
| `app/api/monitor/[...path]` | 백엔드 프록시. 백엔드가 없으면 경량 모드로 동작 |

## 2. 실행 방법

### A. 전체 스택 (권장: 상용 운영)

```bash
cp .env.example .env          # POSTGRES_PASSWORD, SECRET_KEY, ADMIN_EMAIL/PASSWORD, NEXT_PUBLIC_CESIUM_ION_TOKEN 등 입력
# docker-compose.yml 이 web 컨테이너에 MONITOR_API_URL=http://api:8000 을 자동으로 넣습니다
mkdir -p deploy/certs          # fullchain.pem / privkey.pem (Let's Encrypt 등)
docker compose up -d --build
```

- 첫 실행 때 DB 스키마, 국가 250개, 도시 1,552개, 데이터 소스 8개가 자동으로 등록되고 관리자 계정이 만들어집니다.
- 워커는 소스별 주기마다 자동 수집합니다. 기본 주기는 USGS 5분, GDACS 15분, Open-Meteo 30분, FIRMS 60분입니다.
- 관리자 화면 `https://<도메인>/monitor/admin`에서 다음을 설정합니다.
  - API 키 (암호화해서 저장)
  - 수집 주기와 보존기간
  - 즉시 수집
  - 사용자와 권한(관리자·운영자·조회자)
  - 대피시설 CSV 등록
  - 감사로그 조회
- API 문서: `https://<도메인>/api/docs`

### B. 경량 모드 (Vercel 등 Next.js 단독 배포)

`MONITOR_API_URL`을 비워 두면 Next.js가 USGS·GDACS·Open-Meteo를 직접 조회합니다. 캐시, 실패 시 60초 대기, 호스트별 호출 간격이 적용됩니다.
대피시설 DB, 로그인·관리자, AI 보고서, 이력 기반 이상 탐지는 전체 스택에서만 동작합니다.

### C. 개발

```bash
npm install && npm run dev                       # http://localhost:3000/monitor
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload                    # API
python -m app.worker                             # 수집 워커
pytest                                           # PostGIS + Redis 필요 (TEST_DATABASE_URL, TEST_REDIS_URL)
```

## 3. 데이터 출처와 이용조건

| 소스 | 키 | 주기 | 이용조건 |
|---|---|---|---|
| USGS 지진 (M4.5+ 주간 + 한반도 M2+ 30일) | 불필요 | 5분 | 미국 정부 저작물, 퍼블릭 도메인 |
| GDACS (지진·태풍·홍수·화산·가뭄·산불) | 불필요 | 15분 | GDACS 이용약관 (출처 표시) |
| Open-Meteo 기상·예보·대기질 | 비상업 무료 / **상업용은 유료 키 필요** | 30분 | 데이터 CC BY 4.0 |
| NASA FIRMS 산불 (VIIRS) | MAP_KEY 필요 (무료 발급) | 60분 | NASA 공개 데이터 |
| 민방위 대피시설 | CSV 업로드 또는 공공데이터포털 서비스키 | 수동·일 1회 | 데이터셋별 이용허락 범위 확인 |
| 국가·도시·국경 | — | 정적 | world-countries (ODbL), GeoNames (CC BY 4.0), Natural Earth (퍼블릭 도메인) |
| 환경방사선 감시망 | 공식 API 키 필요 | 연동 대기 | 연동 전까지 값을 만들지 않고 '미연결'로 표시 |

**Open-Meteo 상업 이용:** 회사 서비스로 운영하려면 Open-Meteo 상업 요금제 키(`OPEN_METEO_API_KEY`)를 넣으세요. 키를 넣으면 상업용 주소로 자동 전환됩니다.

## 4. 데이터 표시 원칙 (요구사항 반영)

- 모든 기록에 출처, 수집시각, 원본 발생·발표·갱신 시각, 검증상태, 위치 정확도, 라이선스를 저장하고 화면에 표시합니다.
- 검증상태는 '검증됨', '미검증', '검증 중' 세 가지입니다. USGS 자동 산출 지진과 GDACS 임시 사건은 '검증 중'으로 표시합니다.
- 값 구분은 '실측값', '추정값', '시뮬레이션값'입니다. Open-Meteo의 현재값은 관측소 실측이 아니므로 '모델 현재값'으로 표시합니다.
- 위험등급은 정상·관심·주의·경계·심각 5단계입니다. 모든 등급에 근거(예: `USGS M6.8 · PAGER yellow · tsunami flag → 등급 4`)를 함께 표시하고, "플랫폼 내부 분석등급이며 정부 공식 위기경보가 아님"을 화면에 고정 표시합니다.
- 같은 지진을 USGS와 GDACS가 함께 보고하면 하나로 묶습니다. 기준은 100 km·30분·규모 차 0.6 이내이며, USGS를 기준 기록으로 둡니다.
- 대피시설은 모두 'A형 · 핵방호 성능 미확인'으로 시작합니다.
  - 이름이나 지하 위치만으로 방호성능을 인정하지 않습니다.
  - B형·C형은 운영자가 검증 근거를 입력해야 지정되고, 이 규칙은 DB 제약으로도 막혀 있습니다.
  - CSV를 다시 등록해도 지정한 등급은 지워지지 않습니다.
- 길찾기는 카카오맵·네이버지도의 실제 도로망 길찾기로 연결합니다. 통제 정보는 지자체 발표를 확인하도록 안내합니다.
- AI 상황보고(Claude API)는 다음 규칙을 따릅니다.
  - 제공된 사건 목록만 근거로 쓰고, 모든 핵심 문장에 사건 번호를 붙입니다.
  - 근거 없는 문장과 목록에 없는 사건 번호는 저장 전에 자동으로 지웁니다.
  - 공격 시점·목표 예측, 군사자산 추적은 금지되어 있습니다.
  - "정부 공식 경보를 대체하지 않음"을 항상 덧붙입니다.
- 군사 관련 실시간 추적 기능(군용기·함정 위치, 이동 예측)은 구현하지 않았습니다.

## 5. 보안·운영

- 인증과 권한
  - JWT 로그인(8시간)을 씁니다. 비밀번호는 PBKDF2-SHA256(31만 회)로 저장합니다.
  - 로그인 시도는 IP당 분당 10회로 제한합니다.
  - 권한은 관리자·운영자·조회자 세 단계입니다. `PUBLIC_READ=false`로 두면 조회에도 로그인이 필요합니다.
- API 키는 SECRET_KEY로 파생한 키로 Fernet 암호화해서 저장합니다. 응답과 감사로그에 키 원문은 남지 않습니다.
- 요청 제한은 두 단계입니다: FastAPI는 Redis 기준 IP당 분당 120회(설정 가능), nginx는 초당 20회입니다.
- 외부 호출은 다음과 같이 처리합니다.
  - 시간 제한 20초, 재시도 3회(지수 백오프)를 적용하고 `Retry-After`를 따릅니다.
  - 호스트별 최소 호출 간격을 지킵니다.
  - 같은 소스를 두 번 동시에 수집하지 않도록 Redis 잠금을 씁니다.
  - 실패하면 소스 상태에 기록하고, 마지막 성공 데이터를 유지합니다.
- 보존정책: 소스별 보존일이 지난 데이터를 매일 지웁니다. 감사로그는 3년간 보관합니다.
- 상태 확인: `/api/health`에서 DB, PostGIS, Redis 상태를 확인할 수 있습니다. 화면 하단에는 소스별 마지막 성공 시각과 응답 시간이 표시됩니다.

## 6. 2단계 이후 (이번에 구현하지 않음)

- **M02 국제안보 공개정보:** GDELT·UN 보도자료 수집, 교차검증. 테이블은 준비되어 있습니다.
- **M03 북한 핵·미사일 공개자료 타임라인:** '검증 중' 상태 체계는 준비되어 있습니다.
- **M04 방사선 감시망 연동:** 원안위·KINS 공식 API 키를 받은 뒤 연결합니다. IAEA 원전 목록도 같은 단계입니다.
- **M06 기상청 특보 연동:** 기상청 API허브 키가 필요합니다.
- **M07 공개 항공·해상·위성 정보:** OpenSky, CelesTrak 등. 민감 객체는 제외합니다.
