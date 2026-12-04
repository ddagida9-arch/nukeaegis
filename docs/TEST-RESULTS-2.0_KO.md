# NUKE AEGIS 최종 통합판 (2.0 + 4.0) — 시험·보안 점검 결과 (2026-11-24, 개발 환경에서 실제 실행)

## 1. 실행한 시험

| 시험 | 명령 | 결과 |
|---|---|---|
| 타입 검사 | `npx tsc --noEmit -p tsconfig.json` | 통과 |
| 2.0 단위 시험 (공유 링크·내보내기·대피시설 CSV·기상 신선도·CEP 통계·신뢰도) | `npm run test:guide` | 14 / 14 |
| 기존 프런트 단위 시험 13묶음 (model, explosion, sound, monitor, weather, scenario, radiation, evacuation, shelters, ops, reports, pop, dash) | `npm run test:*` | 전부 통과 |
| 백엔드 통합 시험 (실제 PostgreSQL 16 + PostGIS 3.4 + pgRouting + Redis, 기존 시험 + `test_cost.py` 5개) | `python -m pytest` | 102 / 102 |
| 정적판 빌드 + Cloudflare Pages 무료 한도 검사 | `npm run build:static` | 통과 — 파일 491개, 최대 13.4 MiB, 총 29.9 MiB, `_headers` 15규칙, `_redirects` 14줄 |
| 서버판 빌드 (Oracle `monitor` 프로필·Vercel용) | `npm run build` | 통과, 클라이언트 청크 110/110 구문 검사 통과 |
| **2.0 브라우저 시험** (정적판을 Cloudflare식 `_headers`와 함께 제공, 외부 서비스는 모의 응답) + 최종판 화면 간 연결 시험 | `npm run e2e:guide` | **24 / 24** |
| 기존 정적판 브라우저 시험 (회귀) | `node scripts/e2e-static.cjs` | 16 / 16 |
| 기존 사이트 운영 브라우저 시험 (전체 스택, 유료 기능을 **명시적으로 켠** 상태 — 켰을 때 기존 기능이 그대로인지) | `node scripts/e2e-site.cjs` | 9 / 9 |
| 전체 스택 ZERO COST 기본값 점검 (Next + FastAPI + DB) | 임시 스크립트 | 8 / 8 — 관리자 `/cost` 응답(모드 켜짐·월 0원·Cloudflare "조회 불가"), 비로그인 401/403, 결제 설정 `sales_enabled:false`, 유료 주문 거절, 관리자 ZERO COST 탭 표시, 포털에 /guide·/science |
| Oracle compose 검증 | `docker compose … config` | 통과 (API만 / `monitor` 프로필 6개 서비스) |
| ARM64 패키지 확인 | `pip download --platform manylinux…aarch64` | 백엔드 의존성 전부 aarch64 휠 존재 (eccodeslib, osmium, netCDF4, pyproj 등) |

### `e2e:guide` 23개 항목
1. `/guide` 열림, CSP 헤더 적용, 3단계 UI, 지도 캔버스가 영역을 꽉 채움
2. 지도 서비스 장애(타일 차단) → 내장 대체 지도로 전환, 지도 가운데 픽셀이 육지 색(#16263d) — 실제로 그려짐
3. 시·도 선택 → 정적 데이터에서 가까운 순 대피시설, "검증 자료 없음" 표시, 공개되지 않은 수용인원은 만들지 않음
4. 기상: 값·관측/수집 시각·제공기관, 좌표 소수 둘째 자리 반올림
5. 기상 장애 → 마지막 정상값을 "수신 실패 / 마지막으로 정상 수집한 값"으로 표시
6. 주소 검색: 입력 중에는 외부 요청 0건, 검색 버튼 때만; 국외 결과 제외 → 2단계 이동
7. 교육 주제·건물 단면도·폭발 유형 전환, "피해 예측을 하지 않고" 안내
8. 공유 링크: 주소창 상태 → 새 창에서 복원
9. CSV(BOM·출처·검증 여부)·KML(좌표 순서)·GeoJSON(출처 메타데이터)
10. 캔버스 한글 렌더링(서로 다른 음절이 다르게 그려짐 = 깨짐 없음)
11. PDF 보고서 생성 (`%PDF-`, 60 KB 이상), 서버 호출 0건
12. Word 보고서: 7개 절 제목·대피시설 이름이 실제 텍스트로, 맑은 고딕, 이미지 포함
13. 스크린샷 모드: 머리말·메뉴 숨김, 범례·지도 출처 유지, PNG 저장
14. 비교 화면 5종, 좌우 분할
15. USGS 레이어 로드, 데이터 속 `<img onerror>` 문자열이 실행되지 않음
16. "지금 할 일": 공식 지침, AI 아님 명시
17. 정적판에서 `/api/*` 0건, Google 3D 타일 요청 0건
18. `/guide` CSP 위반 0건
19. 대피시설 데이터가 없을 때: 공식 링크만, 가짜 시설 0건
20. 휴대폰 390×844: 하단 내비게이션, 햄버거 메뉴(정적판 9개), Cesium 요청 0건, 가로 넘침 없음
21. `/science`: CEP·가상 단위·1.1774·kt·신뢰 수준·New START·5,500 km, 슬라이더 반응, 캔버스·지도 타일 없음, CSP 적용
22. axe (WCAG 2 A/AA): `/guide` 다크·라이트, 1~3단계, `/science` — 심각·치명 위반 0건 (지도 캔버스 제외)
23. 페이지 오류 0건

## 2. 보안 점검

| 항목 | 결과 |
|---|---|
| 비밀정보 저장소 포함 여부 | `.env` 미포함(`.gitignore`), 실제 키 패턴 검색 결과 예시 문자열만 (`.env.example`, 문서) |
| 공개 설정 파일 | `aegis-config.js`에 공개 토큰 자리만 (주석으로 "비밀키 금지" 명시) |
| CSP | `/guide/*`, `/science/*`에 적용 (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, 연결 허용 목록). Next 정적 내보내기의 인라인 부트스트랩 때문에 `script-src 'unsafe-inline'`은 필요(eval 없음). 3D 화면(Cesium·Google·위키백과)은 기존처럼 CSP 미적용 — 향후 과제 |
| 보안 헤더 | 전체: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`(임베드 화면 제외), `Permissions-Policy`(위치는 자기 사이트만), HSTS |
| XSS | 지도 팝업·데이터 문자열은 `textContent`로만 출력, 외부 데이터 주입 시험 통과 |
| 공유 링크 주입 | 허용 목록 외 값·범위 밖 좌표·긴 해시는 기본값으로 (단위 시험) |
| CSV 수식 주입 | `= + - @`로 시작하는 셀은 `'` 접두 (단위 시험) |
| 개인정보 | 위치는 동의 후에만, 서버 저장 없음, 기상 요청 좌표 ≈1 km 반올림, 공유 링크에 GPS 기본 제외, 길찾기 링크에 출발지 미포함, 보고서·내보내기는 브라우저 안에서 생성 |
| 관리자 | `/api/site/admin/cost` 관리자 전용(비로그인 401/403 확인), 설치 스크립트가 `ADMIN_REQUIRE_2FA=true`·무작위 비밀번호·`CORS_ORIGINS` 설정 |
| Oracle 프록시 | Caddy 자동 HTTPS, admin 끔, 좌표 포함 경로 로그 제외, 본문 32 MB 제한 |
| 의존성 (`npm audit --omit=dev`) | Next 15.5.28 → **15.5.29로 올려 Next 권고 해결**. 남은 1건: Next에 묶인 `postcss`(빌드 때 우리 CSS만 처리 — 외부 입력 없음). 해결하려면 Next 16(호환성 변경)이 필요해 이번 범위에서 제외, 잔여 위험으로 기록 |

## 3. 실행하지 못한 것 — 완료라고 하지 않습니다
- **실제 Cloudflare Pages 배포·`pages.dev` 주소** (계정 로그인 필요). 따라서 운영 URL은 없습니다.
- **실제 Oracle VM 생성·`install-oracle.sh` 실행·Docker 이미지 빌드·Let's Encrypt 발급** (계정 필요, 이 환경에는 Docker 데몬 없음). compose 문법과 ARM64 패키지 존재만 확인.
- **실제 OpenFreeMap 타일로 그린 지도** — 이 환경은 해당 서버에 접속할 수 없어, 장애 시 대체 지도 경로로 시험했습니다. 실제 스타일 주소(dark/positron)는 공식 문서·응답으로 확인.
- **실제 Open-Meteo·USGS·Nominatim 응답** — 형식에 맞춘 모의 응답으로 시험.
- **실제 행정안전부 민방위 대피시설 전국 데이터** — 원본 CSV를 받을 수 없어 합성 시험 데이터(이름에 "시험용")로만 시험. 배포 패키지에는 대피시설 데이터가 들어 있지 않으며, 화면은 "미구축"으로 표시합니다.
- GitHub Actions 워크플로(`deploy-cloudflare-pages.yml`, `deploy-oracle.yml`) 실제 실행.
- 동시접속 부하 시험 (ZERO-COST-OPERATIONS.md 6절 계획만).
- 실제 iOS/Android 기기 (Chromium 휴대폰 화면 크기로만 시험).

## 4. 기존 대비 기능 개선 비교표

| 영역 | v4.0 | 2.0 |
|---|---|---|
| 첫 화면 지도 | Cesium 3D (13.4 MiB 묶음) | `/guide` MapLibre 2D, 3D는 버튼으로 (휴대폰 첫 화면 Cesium 0건) |
| 지도 장애 대응 | Cesium 저해상도 기본 지도 | 2D: 9초 안에 내장 대체 지도 자동 전환 |
| 지역 선택 | 3D 검색 | 시·도 즉시 버튼 + 주소 검색 + 지도 클릭 + 동의 후 현재 위치 + 최근 검색 |
| 교육 흐름 | 시뮬레이터 중심 | 3단계(지역→교육 7종→폭발 유형), 교육/실제 데이터 구분 배지, 위험 5단계 색+아이콘+글자 |
| 대피시설 (정적판) | 없음 ("국민재난안전포털 확인") | 공식 CSV → 정적 JSON, 가까운 순·필터·상세·길찾기·내보내기, 방호성능 검증 여부 구분 |
| 기상 (정적판) | 대시보드에만 | 안전 지도에 현재 기상, 지연 표시·마지막 정상값 |
| 과학 교육 | 없음 | `/science` (CEP 가상 예제, 출처·신뢰 수준) |
| 보고서 | 서버 PDF·Word(서버판), 유료 PDF | 브라우저 PDF·Word(정적판 포함, 서버 없음) |
| 내보내기 | 일부 | 대피시설 CSV·KML·GeoJSON, 기상 CSV, 교육 메타데이터 |
| 공유·스크린샷·비교 | 3D 화면 공유 링크 | 교육 설정 공유(위치 보호), 스크린샷 모드, 비교 화면 5종 |
| 유료 기능 통제 | 키가 있으면 사용 | ZERO COST MODE로 기본 차단(브라우저·서버 이중), 관리자 화면 표시 |
| 기본 호스팅 | Docker VPS / FTP / Vercel | Cloudflare Pages(무료) + 선택 Oracle Always Free |
| ARM64 서버 | 미지원(postgis 이미지 amd64 전용) | 지원 (ARM64 DB 이미지) |
| 백업·복구 | `pg_dump` 안내 | 매일 자동 백업·보관·복원 스크립트·복구 매뉴얼 |

## 5. 최종 변경 파일 목록 (v4.0 대비, package-lock.json 제외 61개)

새 파일: `app/guide/page.tsx`, `app/science/page.tsx`, `components/guide/{GuideApp.tsx, map.ts, Compare.tsx, Diagrams.tsx, guide.module.css}`, `components/science/{ScienceApp.tsx, science.module.css}`, `lib/guide/{content,export,geo,live,maplibre-version,regions,report,share,shelters}.ts`, `lib/science/stats.ts`, `backend/app/cost.py`, `backend/tests/test_cost.py`, `scripts/{cloudflare-pages.mjs, copy-maplibre.mjs, test-guide.cjs, e2e-guide.cjs}`, `scripts/data/{build-shelters.cjs, fixtures/shelters-sample.csv}`, `deploy/oracle/{docker-compose.oracle.yml, db.Dockerfile, Caddyfile, install-oracle.sh, aegis.sh, backup.sh, restore.sh, .gitignore}`, `.github/workflows/{deploy-cloudflare-pages.yml, deploy-oracle.yml}`, `wrangler.toml`, `.nvmrc`, `DEPLOYMENT.md`, `ZERO-COST-OPERATIONS.md`, `CHANGELOG.md`, `docs/RECOVERY_KO.md`, `docs/TEST-RESULTS-2.0_KO.md`

수정: `lib/site/config.ts`(정책), `public/aegis-config.js`(policy·apiBase·mapStyle), `components/earth/engine.ts`·`i18n.ts`(Google 3D 차단), `components/dash/ReportPurchase.tsx`(판매 숨김), `components/dash/DashHub.tsx`(포털 메뉴), `components/site/SiteAdmin.tsx`(ZERO COST 탭), `app/sitemap.ts`, `backend/app/{config.py, ai/claude.py, pipeline/runner.py, routers/site.py, routers/site_admin.py}`, `backend/tests/conftest.py`(시험용 명시적 허용), `scripts/build-static.mjs`(Pages 파일·한도 검사), `.github/workflows/ci.yml`, `.env.example`, `.gitignore`, `package.json`(4.1.0, maplibre-gl·jspdf·docx, next 15.5.29, 스크립트), `README.md`
