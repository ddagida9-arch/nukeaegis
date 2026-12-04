# NUKE AEGIS 배포 안내 — 서버용 전체 기능판 · 일반 웹호스팅용 정적판

NUKE AEGIS는 두 가지 형태로 올릴 수 있습니다. 올릴 서버 종류에 맞는 것을 고르세요.

| | **전체 기능판** (`nuke-aegis-server-full.zip`) | **정적판** (`nuke-aegis-static-webhosting.zip`) |
|---|---|---|
| 맞는 서버 | VPS·클라우드 가상서버 (AWS EC2·Lightsail, 네이버클라우드, 카페24 가상서버, 가비아 g클라우드 등). Ubuntu + root 권한 | 일반 웹호스팅 (카페24·가비아·닷홈 등 FTP로 파일만 올리는 호스팅) |
| 올리는 방법 | 서버에 압축 풀고 설치 스크립트 1회 실행 (Docker) | `public_html` 안의 파일을 FTP로 웹 루트에 업로드 |
| 핵재난 시뮬레이터 `/` | ✅ | ✅ |
| 지구 탐색 `/earth`, 임베드 `/earth/embed` | ✅ | ✅ (장소 검색·위키백과 카드는 브라우저가 직접 조회) |
| 폭발 시각화 `/explosion` | ✅ | ✅ |
| 통합 상황실 `/monitor` (8개 메뉴: 3D 지구본, 핵폭발 시뮬레이션, 실시간 기상, 방사성 낙진, 대피경로, 대피시설, 분석 보고서, 시스템 설정) | ✅ | ❌ 서버 필요 |
| PDF·Word 보고서, 데이터베이스, 수집 워커, 관리자 화면, 로그인·권한, AI 상황 분석 | ✅ | ❌ 서버 필요 |
| 앱 설치 (홈 화면 추가, PWA) | ✅ | ✅ |
| 필요 사양 | 2 vCPU · 4 GB RAM · 디스크 30 GB 이상 권장, 도메인 | 용량 약 26 MB |

## 1. 공통 — 지도 토큰

고해상도 위성지도·지형·3D 건물을 쓰려면 Cesium ion 토큰이 필요합니다 (없으면 저해상도 기본 지도로 열립니다).

1. https://ion.cesium.com/tokens 에서 토큰 발급 → **Allowed URLs에 내 도메인만 등록** (브라우저에 공개되는 키입니다).
2. 사이트의 `aegis-config.js` 파일을 열어 `cesiumIonToken: ''` 따옴표 안에 붙여 넣습니다. 다시 빌드할 필요가 없습니다.
3. (선택) Google 실사 3D 타일: `googleMapsApiKey`에 Map Tiles API 키 (HTTP 리퍼러 제한 필수).

## 2. 전체 기능판 — VPS·클라우드 서버

### 준비
- Ubuntu 22.04 또는 24.04 서버, root(sudo) 권한
- 도메인의 A 레코드가 서버 IP를 가리키도록 설정 (인증서 발급에 필요)
- 방화벽에서 80, 443 포트 열기

### 설치
```bash
# 압축 파일을 서버로 복사한 뒤
unzip nuke-aegis-server-full.zip && cd nuke-aegis
sudo DOMAIN=aegis.example.com EMAIL=ops@example.com bash deploy/install-ubuntu.sh
```
스크립트가 하는 일:
1. Docker 설치 (없을 때만)
2. `.env` 생성 — DB 비밀번호·SECRET_KEY·관리자 비밀번호를 무작위로 만들고, **관리자 비밀번호를 화면에 한 번만** 보여 줍니다
3. Let's Encrypt 인증서 발급, 하루 2번 자동 갱신 등록 (`DOMAIN=localhost`이면 시험용 자체 서명 인증서)
4. db(PostGIS+pgRouting) · redis · api · worker · web · nginx 빌드·실행 (처음 10~20분)
5. `/api/health` 응답 확인

### 설치 후
| 할 일 | 방법 |
|---|---|
| 접속 | `https://도메인/` (시뮬레이터), `https://도메인/monitor` (통합 상황실) |
| 관리자 로그인 | `/monitor` → 로그인 (스크립트가 보여 준 계정) → 비밀번호 변경 |
| 지도 토큰 | `public/aegis-config.js` 편집 → `docker compose restart web` |
| 기상청·공공데이터 키 | `.env`의 `KMA_APIHUB_KEY`, `DATA_GO_KR_KEY` 등 또는 관리자 화면(암호화 저장) → `docker compose up -d api worker` |
| AI 상황 분석 | `.env`에 `ANTHROPIC_API_KEY` → `docker compose up -d api` (없으면 "AI 분석 없음"으로 표시) |
| 공식 재난문자 | `.env`에 `SAFETYDATA_KEY` (재난안전데이터공유플랫폼 인증키) → `docker compose up -d api worker` (없으면 "미연결"로 표시) |
| 휴대폰 알림 | `.env`에 `VAPID_SUBJECT=mailto:운영자메일` → `docker compose up -d api worker`. HTTPS 필수 |
| 보고서 자동화 | `/monitor/admin/reports`. 파일은 `reportdata` 볼륨(`/data/reports`), 보관 `REPORT_KEEP_DAYS`일 |
| 상태 확인 | `docker compose ps` (worker가 healthy인지), `docker compose logs -f api` |
| 업데이트 | 새 압축본을 덮어쓴 뒤 `docker compose up -d --build` (`.env`·DB 데이터는 유지) |
| 백업 | `docker compose exec db pg_dump -U kgdi kgdi > backup.sql` |

## 3. 정적판 — 일반 웹호스팅 (FTP)

1. 압축을 풀면 `public_html` 폴더가 나옵니다.
2. FTP 프로그램(FileZilla 등)으로 호스팅의 웹 루트(보통 `public_html` 또는 `www`)에 **`public_html` 안의 파일과 폴더 전부**를 올립니다. 숨김 파일 `.htaccess`도 함께 올리세요.
3. `aegis-config.js`에 Cesium 토큰을 넣습니다 (1절).
4. 브라우저에서 `https://도메인/` 확인. 주소는 `/earth/`, `/explosion/`처럼 끝에 `/`가 붙습니다.

참고:
- `.htaccess`는 Apache용(국내 웹호스팅 대부분)입니다. `.wasm`, `.webmanifest` 파일 형식, 캐시, 404 화면을 설정합니다. nginx 호스팅이면 같은 MIME 설정을 관리 화면에서 하세요.
- 앱 설치(홈 화면 추가)는 **HTTPS**에서만 됩니다. 호스팅의 무료 SSL을 켜세요.
- 장소 검색은 OpenStreetMap Nominatim을, 장소 카드는 위키백과를 브라우저가 직접 부릅니다. Nominatim 공개 서버는 초당 1회로 제한되며(코드에 적용됨) 방문자가 많으면 막힐 수 있습니다. 많은 사용이 예상되면 전체 기능판(서버 캐시·한도 적용)을 쓰세요.
- 통합 상황실·보고서·관리자 링크는 정적판에서 숨겨집니다.

## 4. 직접 다시 만들기 (개발자)

```bash
npm ci
npm run build            # 전체 기능판 웹 (docker compose가 자동으로 실행)
npm run build:static     # 정적판 → dist/static/public_html
npm run e2e:static       # 정적판을 일반 파일 서버로 띄워 브라우저 시험
```

`build:static`은 `.next` 폴더를 덮어씁니다. 두 판을 모두 만들 때는 **정적판을 먼저**, 전체 기능판(`npm run build`)을 나중에 만드세요.

## 5. 시험 결과 (2026-11-04, 이 개발 환경에서 실제 실행)

| 시험 | 결과 |
|---|---|
| 백엔드 `pytest` | 89 통과 |
| 프런트 단위 시험 11묶음, 타입 검사, 프로덕션 빌드(전체·정적) | 통과 |
| 통합 상황실 브라우저 시험 | 15 / 15 |
| 보고서 브라우저 시험 | 7 / 7 |
| 앱 설치(PWA) 시험 | 12 / 12 |
| 생활 안전 기능 시험 (`e2e:safety`, docs/SAFETY_KO.md) | 11 / 11 |
| 통합 대시보드 시험 (`e2e:dash`, docs/DASHBOARDS_KO.md, Open-Meteo는 합성 응답) | 12 / 12 |
| 인구 자료 시험 (`e2e:pop`, 합성 격자) | 6 / 6 |
| **정적판** — 일반 파일 서버에서 화면 열기(대시보드 3개 포함), 생활 안전 3개 화면, `/api` 호출 0건, 설치 가능 판정, 404 | 16 / 16 |

**시험하지 못한 것 — 완료라고 하지 않습니다**
- 실제 VPS에서 `install-ubuntu.sh` 실행, Docker 이미지 빌드 (이 환경은 Docker 이미지 저장소 접근이 막혀 있음)
- 실제 웹호스팅(카페24·가비아 등)에 FTP 업로드 후 `.htaccess` 동작
- Let's Encrypt 인증서 발급·갱신
- 실제 Nominatim·위키백과 응답 (이 환경은 외부망 차단 — 정적판 검색은 모의 응답으로만 시험)
- 실제 Cesium ion 토큰으로 고해상도 지도
- 실제 재난문자 API·실제 푸시 서비스를 거친 휴대폰 알림 (docs/SAFETY_KO.md)
- 대시보드의 실제 Open-Meteo 응답(예보·ERA5·CMIP6·대기질) — 이 환경에서 접속 불가 (docs/DASHBOARDS_KO.md)


## 6. Vercel 배포 (경량 서버판, v4.0)

Vercel은 Next.js 화면과 API 경로(`/api/monitor` 경량 모드, `/api/dash/om` Open-Meteo 중계, 장소 검색)는 실행하지만 FastAPI·PostgreSQL·Redis 백엔드는 실행하지 않습니다. 그래서 Vercel에 올리면:

- 동작: 시뮬레이터, 3D 지구 탐색, 폭발 시각화, 대시보드 3종(기상·기후 자료는 서버가 Open-Meteo를 대신 호출), 통합 상황실 경량 모드(USGS·GDACS·Open-Meteo 실시간 조회), 생활 안전 화면, 개인정보 안내
- 자동으로 숨김: 방문 통계, 뉴스레터, 보고서 결제, 사이트 운영 관리자 (`VERCEL=1`이고 `MONITOR_API_URL`이 없으면 빌드 때 `NEXT_PUBLIC_SITE_BACKEND=off`)
- 전체 기능을 쓰려면 백엔드를 다른 서버(2장)에 두고 Vercel 환경변수 `MONITOR_API_URL=https://api.your-domain`을 넣으세요.

절차:
1. 이 폴더를 GitHub 저장소에 올립니다(`backend/`는 시드 JSON 때문에 함께 올립니다. `.vercelignore`가 백엔드 코드는 빌드에서 뺍니다).
2. vercel.com → Add New → Project → 저장소 선택. `vercel.json`에 프레임워크(nextjs)·설치·빌드 명령·서울 리전(icn1)이 들어 있습니다.
3. 환경변수(선택): `NEXT_PUBLIC_CESIUM_ION_TOKEN`(고해상도 지도), `NOMINATIM_CONTACT_EMAIL`, `SITE_URL`(공유 카드·사이트맵 주소), `OPEN_METEO_API_KEY`(상업적 이용 시).
4. Deploy. 첫 빌드 후 `/dashboards`가 열리는지 확인합니다.

Open-Meteo 무료 API는 비상업용입니다. 상업 서비스로 운영하면 Open-Meteo 유료 키를 넣으세요.


검색 노출(v4.0): 정적판을 직접 다시 만들 때 `SITE_URL=https://내도메인 npm run build:static`으로 만들면 `sitemap.xml`과 공유 카드 주소가 그 도메인으로 들어갑니다. 받은 압축 파일에는 도메인을 몰라 `sitemap.xml`을 넣지 않았습니다. 서버판은 `.env`의 `SITE_URL`을 씁니다.
