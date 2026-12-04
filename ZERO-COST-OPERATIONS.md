# NUKE AEGIS 2.0 — ZERO COST 운영 안내

목표는 **월 인프라 운영비 0원**입니다. 이 문서는 (1) 무엇이 무료 한도 안에서 돌아가는지, (2) 유료가 될 수 있는 기능을 어떻게 막아 두었는지, (3) 한도를 넘을 때 어떻게 되는지, (4) 유료 기능을 켜야 할 때의 승인 절차를 정리합니다.

> 무료 한도는 각 회사가 언제든 바꿀 수 있습니다. 아래 수치는 **2026-11-24에 공식 문서에서 확인한 값**입니다. 운영 전·분기마다 링크된 원문을 다시 확인하세요. 클라우드 예산 알림은 **과금을 자동으로 막지 않습니다** — 이 프로젝트는 예산 알림에 기대지 않고, 유료 기능을 코드에서 꺼 둡니다.

## 1. 구조

```
사용자 PC·스마트폰
  └─ Cloudflare CDN ── Cloudflare Pages (공개 웹사이트, 정적 파일만 · Functions/Worker 없음)
        └─ 브라우저 안에서: MapLibre 2D 지도 · (선택 시) CesiumJS 3D · 정적 JSON 검색 · 교육 시각화
                           · PDF·Word·CSV·KML·GeoJSON 생성 · 규칙 기반 안전정보 · LocalStorage
        └─ 브라우저가 직접 부르는 무료 공개 서비스: OpenFreeMap 지도, Open-Meteo 기상, USGS 지진, Nominatim 주소 검색
  └─ (필요할 때만) Oracle Cloud Always Free 보조 서버 — 관리자 API·로그인, 데이터 수집, DB, 예약 작업, 백업, 통합 상황실
```

Oracle 서버가 멈추거나 회수돼도 Pages의 공개 교육·정적 대피시설 조회·체크리스트·행동요령·오프라인 안내는 그대로 작동합니다 (e2e 시험: 보조 서버 없이 모든 공개 화면 작동, `/api` 호출 0건).

## 2. 월간 운영비 산정표

| 구성 요소 | 무료 한도 (공식 문서, 2026-11-24 확인) | NUKE AEGIS 사용 방식 | 예상 월 비용 |
|---|---|---|---|
| Cloudflare Pages | 사이트·정적 요청·대역폭 무제한, 빌드 월 500회·동시 1개, 사이트당 파일 20,000개, 파일당 25 MiB, `_headers` 100규칙 ([limits](https://developers.cloudflare.com/pages/platform/limits/), [pages.cloudflare.com](https://pages.cloudflare.com/)) | 정적판 491개 파일, 최대 13.4 MiB(Cesium 묶음), 총 29.9 MiB, `_headers` 15규칙, `_redirects` 14줄. 빌드는 GitHub Actions에서 하고 업로드만 → Pages 빌드 횟수 미사용 | 0원 |
| Cloudflare Workers / Pages Functions | 하루 100,000요청, 요청당 CPU 10 ms, Cron 5개 ([limits](https://developers.cloudflare.com/workers/platform/limits/)) | **사용하지 않음** (모든 요청이 정적 파일) | 0원 |
| Oracle Cloud Always Free (선택) | Ampere A1: 월 1,500 OCPU-시간·9,000 GB-시간 ≈ **2 OCPU·12 GB**, 블록 스토리지 합계 200 GB, 아웃바운드 월 10 TB ([Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)) | 컨테이너 메모리 상한 합계 약 7.5 GB(db 2 GB, worker 2 GB, api 1.5 GB, web 1.5 GB, redis 0.3 GB, caddy 0.1 GB) | 0원 (Always Free 자원만 만들 때) |
| OpenFreeMap 지도 | 무료·키 없음, 출처 표시, 맞춤 스타일은 직접 호스팅 ([quick start](https://openfreemap.org/quick_start/)) | 기본 2D 지도 (dark / positron) | 0원 |
| Open-Meteo 기상 | 비상업용 무료: 하루 10,000 · 시간당 5,000 · 분당 600 호출, CC BY 4.0 ([terms](https://open-meteo.com/en/terms)) | 방문자 브라우저가 직접 호출(사이트 서버 부담 없음), 지점당 15분마다 1회 | 0원 (비상업 운영일 때) |
| USGS 지진 피드 | 공공 영역 데이터 | 레이어를 켤 때만 1회 | 0원 |
| Nominatim 주소 검색 | 초당 1회 이하, 자동완성 금지 ([정책](https://operations.osmfoundation.org/policies/nominatim/)) | 검색 버튼을 누를 때만, 1.1초 간격, 결과 캐시 | 0원 |
| Cesium ion (선택) | Community 무료: 저장 10 GB, 스트리밍 월 15 GB, Global Imagery 세션 월 1,000 — **개인·비상업용** ([pricing](https://cesium.com/platform/cesium-ion/pricing/)) | 토큰을 넣지 않으면 쓰지 않음(기본). 3D 지구본은 저해상도 무료 대체 지도로 열림 | 0원 |
| Google 실사 3D | 유료 API | **기본 차단** (아래 3절) | 0원 |
| Claude API (AI 상황 분석) | 무료 한도 없음 | **기본 차단** | 0원 |
| 토스페이먼츠 | 가맹 수수료 | **기본 차단** (유료 보고서 판매 꺼짐) | 0원 |
| 도메인 | — | `*.pages.dev` 무료 주소 사용 (자체 도메인은 선택, 연간 비용 별도) | 0원 |
| **합계** | | | **0원** (자체 도메인 제외) |

### 이용조건에서 꼭 확인할 점
- **Cesium ion Community 플랜은 개인·비상업용**입니다. 공식 FAQ 기준으로 연 매출 또는 투자 유치가 5만 달러를 넘는 회사, **정부 프로젝트**, 연구비를 받는 교육 연구는 유료 상용 계정이 필요합니다. 운영 주체가 여기에 해당하면 `aegis-config.js`의 `policy.enableCesiumIon: false`로 두거나 토큰을 넣지 마세요 → 3D 지구본이 무료 대체 지도로만 열립니다.
- **Open-Meteo 무료 API는 비상업용**입니다. 구독·광고가 있는 사이트는 상업용으로 봅니다. 유료 보고서 판매(ZERO COST MODE에서 꺼짐)나 광고를 켜면 Open-Meteo 상용 키가 필요합니다.
- OpenFreeMap·OpenStreetMap 출처 표시는 지도와 스크린샷 PNG에서 지우지 않습니다 (스크린샷에도 출처 문구가 그려짐 — e2e 시험으로 확인).

## 3. ZERO COST MODE 설정

### 브라우저 (Cloudflare Pages) — `public/aegis-config.js` → `policy`
다시 빌드하지 않고 이 파일만 고쳐 배포하면 바뀝니다.

| 설정 | 기본값 | 의미 |
|---|---|---|
| `zeroCostMode` (ZERO_COST_MODE) | `true` | 켜져 있으면 아래 유료 항목이 **모두** 꺼집니다 |
| `enablePaidApi` (ENABLE_PAID_API) | `false` | 유료 API 전체 허용 스위치 |
| `enableGoogle3d` (ENABLE_GOOGLE_3D) | `false` | Google 실사 3D. `zeroCostMode:false` + `enablePaidApi:true` + 이 값 `true`일 때만 키가 지도 엔진에 전달됨 (ion 경유 포함 차단) |
| `enableExternalAi` (ENABLE_EXTERNAL_AI) | `false` | 외부 AI |
| `enable3dDefault` (ENABLE_3D_DEFAULT) | `false` | 2D를 먼저, 3D는 버튼으로 |
| `enableServerReport` (ENABLE_SERVER_REPORT) | `false` | 유료 보고서 판매 |
| `enableStaticFallback` (ENABLE_STATIC_FALLBACK) | `true` | 지도 서비스 장애 시 내장 대체 지도 |
| `enableLocalReport` (ENABLE_LOCAL_REPORT) | `true` | 브라우저 PDF·Word |
| `enableOfflineGuide` (ENABLE_OFFLINE_GUIDE) | `true` | 오프라인 행동요령 |
| `enableUsageMonitoring` (ENABLE_USAGE_MONITORING) | `true` | 관리자 화면 자원 표시 |
| `enableCesiumIon` | `true` | Cesium ion 사용 허용(토큰이 있을 때). 이용조건 미충족 시 `false` |

빌드 때 `NEXT_PUBLIC_ZERO_COST_MODE` 등 같은 이름의 환경변수로도 기본값을 정할 수 있습니다 (`.env.example`).

### 서버 (Oracle) — `.env`
`ZERO_COST_MODE=true`, `ENABLE_PAID_API=false`, `ENABLE_EXTERNAL_AI=false`, `ENABLE_SERVER_REPORT=false`, `ENABLE_USAGE_MONITORING=true`.
- 외부 AI: 키가 있어도 `backend/app/cost.py`가 호출 전에 막고 "AI 분석 없음"으로 표시합니다 (규칙 기반 결과를 AI라고 부르지 않음).
- Open-Meteo 상용 키(유료 요금제)는 무시되고 무료 엔드포인트를 씁니다. 기상청·공공데이터포털·재난안전데이터 키(무료)는 영향 없음.
- 유료 보고서 주문은 `403 DISABLED_ZERO_COST`로 거절되고, 화면에는 "인쇄로 무료 저장" 안내가 나옵니다.
- 관리자 화면 `/monitor/admin/site → ZERO COST 운영`: 모드·플래그·과금 경고·CPU·메모리·디스크·DB 크기. Cloudflare·Oracle 사용량과 요금은 서버가 읽을 수 없어 **"조회 불가"**로 표시하고 숫자를 만들지 않습니다.

### 유료 기능을 켜야 할 때 (승인 절차)
1. 운영 책임자가 필요성과 예상 비용을 문서로 승인 (공급자 요금표 링크 첨부).
2. 공급자 콘솔에서 **사용량 상한(쿼터)**을 먼저 설정 — 예산 알림만으로는 부족합니다.
3. `.env`(서버) 또는 `aegis-config.js`(브라우저)에서 `ZERO_COST_MODE=false` + 해당 플래그 + 키를 함께 설정하고 재시작.
4. 관리자 화면의 과금 경고를 확인하고, 다음 날 공급자 콘솔에서 실제 사용량을 확인.
5. 필요가 끝나면 즉시 `ZERO_COST_MODE=true`로 되돌립니다.

## 4. 한도를 넘거나 서비스가 멈출 때

| 상황 | 자동 동작 | 운영자 조치 |
|---|---|---|
| OpenFreeMap 응답 없음·오류 | 9초 안에 타일이 안 오면 **내장 저해상도 지도**로 전환, "대체 지도로 표시 중" 안내 | 상태 확인. 장기 장애면 `aegis-config.js` `mapStyle`에 이용정책을 지키는 다른 스타일 URL을 넣고, `AEGIS_EXTRA_CONNECT`에 그 주소를 넣어 다시 빌드(CSP) |
| Open-Meteo 실패·한도 | 마지막 정상값을 **관측·수집 시각과 함께 "지연"**으로 표시, 실시간처럼 보이지 않음 | 없음 (방문자별 호출이라 사이트 전체 한도에 걸리기 어려움) |
| Nominatim 429·차단 | "검색 요청이 몰려 있습니다" 안내, 시·도 버튼·지도 선택은 계속 작동 | 많아지면 자체/상용 Nominatim (`NOMINATIM_BASE_URL`, 서버판) |
| Cloudflare Pages 빌드 한도 | GitHub Actions에서 빌드하므로 해당 없음 | — |
| Oracle 서버 회수·장애 | 공개 사이트는 영향 없음. `/guide` 설정 칸에 "보조 서버 응답 없음 — 공개 기능은 정적 데이터로 계속 작동" | `docs/RECOVERY_KO.md` 절차로 재구성·백업 복원 |
| Oracle 유휴 회수 기준 | Oracle은 7일 동안 CPU(95백분위)·네트워크·메모리(A1) 사용률이 모두 20% 미만이면 회수할 수 있다고 안내 | 회수돼도 공개 서비스는 유지되도록 설계. 백업을 매일 받고, 회수 대비 재설치 절차를 연 1회 연습 |

## 5. 무료 API·데이터 출처 목록

| 데이터 | 제공 | 이용조건 | 쓰는 곳 |
|---|---|---|---|
| 2D 지도 타일·스타일 | OpenFreeMap (OpenMapTiles, © OpenStreetMap 기여자) | 무료, 출처 표시, ODbL(OSM 데이터) | `/guide` |
| 대체 세계 지도 | Natural Earth (world-atlas) | 공공 영역 | `/guide` 장애 시 |
| 주소·지명 검색 | OpenStreetMap Nominatim | 초당 1회, 자동완성 금지 | `/guide`, `/earth` |
| 현재 기상 | Open-Meteo | 비상업 무료, CC BY 4.0 | `/guide` |
| 지진 (공공 재난정보 레이어) | USGS Earthquake Hazards Program | 공공 영역 | `/guide` |
| 민방위 대피시설 | 행정안전부 · 공공데이터포털 | 원본 페이지의 이용허락 조건(공공누리 유형)을 확인해 `--license`로 기록 | `/guide` (정적 JSON) |
| 행동요령 | 행정안전부 비상시 국민행동요령, Ready.gov, FEMA(2022), CDC | 공공 자료, 출처 표시 | `/guide`, `/now`, 보고서 |
| 과학 교육 | Arms Control Association, 미국 국립학술원, Glasstone & Dolan(1977), NIST, UNODA, CTBTO, MTCR | 인용·출처 표시 | `/science` |
| 기상청 API허브·공공데이터포털·재난안전데이터 (서버판) | 기상청·행정안전부 | 무료 인증키 | Oracle 보조 서버 |

## 6. 대규모 접속 대비 — 단계별 성능 검증 계획

공개 화면은 전부 CDN의 정적 파일이라 사이트 쪽 서버 부하가 접속자 수에 비례해 늘지 않습니다. 그래도 **실제로 시험하지 않은 동시접속 수용 능력은 보장하지 않습니다.**

| 단계 | 목표 | 방법 | 통과 기준 |
|---|---|---|---|
| 1 | 동시 1,000명 | 자체 Pages 주소에 대해 정적 파일만 대상으로 부하 시험(k6 등). **OpenFreeMap·Open-Meteo·Nominatim 등 외부 서비스에는 부하 시험을 하지 않음** (이용정책 위반) | p95 응답 < 500 ms, 오류 < 0.1% |
| 2 | 동시 10,000명 | Cloudflare에 사전 문의 후 같은 방법, 외부 서비스는 모의 서버로 대체 | 동일 |
| 3 | 동시 100,000명 | 실제 재난 시나리오 리허설. 외부 무료 서비스의 한도(예: Nominatim)는 이 규모를 감당하지 못하므로 자체 지오코더·자체 지도 타일(PMTiles를 Pages/R2에) 검토 | 동일 + 외부 의존 0 |

현재 측정값 (이 환경, 2026-11-24): `/guide` 최초 JS 145 kB, MapLibre는 별도 묶음으로 지도를 열 때만, Cesium(13.4 MiB)은 3D 버튼을 누를 때만 받음 — 휴대폰 첫 화면에서 Cesium 요청 0건 (e2e 시험).
