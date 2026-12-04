# 시뮬레이션 결과 보고서 (PDF · Word) — 구조, 설치, 시험 결과

통합 상황실 `/monitor?m=scenario`에서 시나리오를 실행한 뒤 버튼 한 번으로 PDF 또는 Word(DOCX) 보고서를 받습니다. 기존 화면과 기능은 그대로 두고 메뉴, 탭, 미리보기 창만 추가했습니다.

> **원칙**: 보고서는 새 피해 계산을 하지 않습니다. 서버에 저장된 **승인된(approved) 실데이터**만 옮겨 적고, 데이터가 없는 항목은 숫자를 지어내지 않고 `데이터 미연동` · `분석 미수행` · `일부 연동` · `선택 제외`로 표시합니다.

## 1. 기존 구조 분석과 연결 지점

| 기존 요소 | 보고서에서의 쓰임 |
|---|---|
| `components/earth/engine.ts` (공유 Cesium Viewer 1개) | `capture()`·`attributions()`·`sceneInfo()` 추가. 타일 로딩을 최대 6초 기다린 뒤 렌더하고 캔버스를 복사합니다. |
| `components/scenario/ScenarioApp.tsx` | 상단 보고서 메뉴, `보고서` 탭, 미리보기 창 추가. 기존 탭/시뮬레이션 로직은 변경 없음. |
| `backend/app/routers/weather.py` | `current()` / `forecast()`를 `live=False`(저장분만)로 호출 → 5장 |
| `backend/app/radiation`, `dispersion.store` | 승인된 비표본 측정값·확산 실행 결과 → 6장 |
| `backend/app/shelters.service.search` | 반경 내 대피시설 (등급 근거가 있을 때만 등급 표시) → 7장 |
| `backend/app/evacuation.policy / service` | 정책 판단, `evacuate`일 때만 경로 계획 → 8장 |
| 모델 출력(`model_outputs`, approved 만) | 4장 피해 분석. **화면의 "/" 교육용 근사 시뮬레이터 값은 검증 모델이 아니므로 보고서 수치로 넣지 않습니다.** |
| `status.classify` (API 상태 감시) | 1.4 데이터 소스 연결 상태 |
| `audit()`, Redis, RBAC | 감사 로그, 시간당 한도, 로그인 필수 |

## 2. 파일 목록

**백엔드 (신규)**
- `backend/app/reports/models.py` — 요청(Pydantic)과 렌더러 중립 문서 모델 `ReportDoc`
- `backend/app/reports/collect.py` — 어댑터: 기존 서비스 출력 → `ReportDoc` (마스킹, 보고서 번호, 지도 PNG 검증)
- `backend/app/reports/render_pdf.py` — ReportLab: A4 세로, 표지, 쪽번호가 있는 목차, 책갈피, 머리말/꼬리말 "n / N", 표 머리행 반복, 선택 A3 가로 지도 부록
- `backend/app/reports/render_docx.py` — python-docx: 제목 스타일, 목차 필드, SEQ 캡션, 표 머리행 반복/행 분할 금지, PAGE/NUMPAGES, 동아시아 글꼴, 메타데이터, A3 가로 구역
- `backend/app/reports/render_html.py` — 미리보기·인쇄용 HTML
- `backend/app/routers/reports.py` — API 3개, 인증, 크기/한도, 감사, 임시 파일 정리
- `backend/tests/test_reports.py` — 자동 시험 9개

**백엔드 (수정)**: `config.py`(REPORT_* 설정), `main.py`(라우터 등록), `requirements.txt`(reportlab 5.1.0, python-docx 1.2.0), `requirements-dev.txt`(pypdf), `Dockerfile`(fonts-nanum)

**프런트엔드 (신규)**: `lib/reports/{types,logic,capture,client}.ts`, `components/reports/{ReportCenter.tsx,reports.module.css}`, `scripts/test-reports.cjs`, `scripts/e2e-reports.cjs`

**프런트엔드/배포 (수정)**: `components/earth/engine.ts`, `components/scenario/ScenarioApp.tsx`, `app/api/monitor/[...path]/route.ts`(보고서 헤더 전달), `deploy/nginx.conf`(16 MB, 180 s), `.env.example`, `package.json`

## 3. API

| 메서드 | 경로 | 응답 |
|---|---|---|
| POST | `/api/reports/preview` | JSON: 개요(장별 상태), 지도 상태, 인쇄용 HTML |
| POST | `/api/reports/export/pdf` | `application/pdf` 첨부 |
| POST | `/api/reports/export/docx` | DOCX 첨부 |

브라우저는 `/api/monitor/reports/...` 프록시를 거칩니다. 응답 헤더: `Content-Disposition`(ASCII `filename` + 한글 `filename*`), `X-Report-No`, `X-Report-Sha256`.

오류: 401 로그인 필요 · 403 권한 없음 · 413 요청/이미지 크기 초과 · 422 입력 검증 실패 · 429 시간당 한도(`Retry-After`) · 500 생성 실패(오류 번호 표시) · 503 글꼴 없음/전체 백엔드 미연결(라이트 모드). 화면에는 한국어 문구로 표시합니다.

## 4. 데이터 항목 매핑

| 요청 항목 | 실제 출처 | 없을 때 |
|---|---|---|
| simulationId | 클라이언트 `simulationId()` (시나리오+위치+시각 해시) | — |
| scenarioName / scenarioParameters | 화면의 시나리오 설정 (ScenarioIn) | — |
| simulationTimestamp | 서버 생성 시각(KST) + 시뮬레이션 경과 시간 | — |
| cesiumMapImage | `captureMap()` PNG (Pillow로 재인코딩·검증) | "지도 이미지 생성 실패" + 사유, 보고서는 계속 생성 |
| weatherObservations | 저장된 AWS/ASOS 관측(표본 관측소 제외) | 데이터 미연동 |
| weatherForecast | 저장된 ECMWF 예보 계열 | 데이터 미연동 |
| validatedImpactResults | approved `model_outputs` (시나리오 ID 또는 범위) | 데이터 미연동 — 근사 시뮬레이터 값으로 채우지 않음 |
| radiationMeasurements | approved·비표본 측정값 (표본 수는 따로 표기) | 데이터 미연동 |
| dispersionModelOutputs | approved·비표본 확산 실행, 지점 시계열 | 분석 미수행 |
| shelterInformation | 대피시설 DB 반경 검색 (≤20 km) | 데이터 미연동 |
| evacuationRecommendations | `policy.decide` (+ evacuate일 때 `service.plan`) | 실내대피면 경로 = 분석 미수행 |
| dataSources | 소스 테이블 + 연결 상태 | — |
| modelVersions | 출력·실행 레코드의 모델명/버전 | 표기 없음 → "미기재" |
| uncertaintyInformation | 모델 출력의 불확실성 필드, 부록 D 일반 한계 | "정량 불확실성 미제공" |

가상 도시 시나리오는 5–7장이 `분석 미수행`입니다(실제 위치가 아님). 사용자가 끈 장은 `선택 제외`로 남겨 목차 번호가 바뀌지 않습니다. 이메일·휴대전화 번호는 마스킹합니다.

## 5. 환경 변수

```
REPORT_FONT_REGULAR=/usr/share/fonts/truetype/nanum/NanumGothic.ttf
REPORT_FONT_BOLD=/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf
REPORT_DOCX_FONT=맑은 고딕         # Word에서 표시할 글꼴 이름(문서에 포함되지 않음)
REPORT_TMP_DIR=/tmp/kgdi-reports
REPORT_MAX_IMAGE_MB=8
REPORT_MAX_REQUEST_MB=14
REPORT_PER_HOUR=30                 # 사용자당 시간당 생성 수
REPORT_ORG=NUKE AEGIS
```

## 6. 설치와 실행

```bash
# 글꼴 (Debian/Ubuntu) — 나눔고딕, SIL OFL
sudo apt-get install -y fonts-nanum
cd backend && pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --port 8000          # 기존 실행 방법과 동일
cd .. && npm ci && npm run build && MONITOR_API_URL=http://127.0.0.1:8000 npm start
```

Docker: `backend/Dockerfile`이 `fonts-nanum`을 설치합니다. `docker compose up --build`(기존 방식). nginx는 `/api/monitor/reports/`에 본문 16 MB, 시간 제한 180초를 줍니다.

## 7. 시험

### 7.1 자동 시험 (이 환경에서 실행, 통과)

| 시험 | 명령 | 결과 |
|---|---|---|
| 백엔드 전체 (보고서 9개 포함) | `cd backend && pytest -q` | 83 passed |
| 프런트 논리 (파일 이름, 오류 문구, 크기 맞춤) | `npm run test:reports` | 통과 |
| 프로덕션 빌드 | `npm run build` | 통과 |
| 브라우저 e2e (Chromium headless) | `npm run e2e:reports` | 7 / 7 통과 |

보고서 백엔드 시험이 확인하는 것:
- 미승인 출력, 표본 관측소는 들어가지 않음. 없는 데이터는 `데이터 미연동`/`분석 미수행`.
- PDF: 나눔고딕 포함, 목차에 쪽번호, 지도 이미지, A3 가로 쪽, "n / N", 감사 로그 sha256, 임시 폴더 비움.
- DOCX: 제목, 표, 그림 2개, 목차/SEQ/표 머리행 반복/행 분할 금지 필드, eastAsia 글꼴, PAGE/NUMPAGES, A3 구역.
- 지도 캡처 실패 시에도 생성. 401, 422, 413, 429.
- 대용량: 대피시설 300곳 → 20쪽 이상, 머리행이 5쪽 이상에서 반복, 60초 이내.

e2e: 미리보기 창, PDF 다운로드(파일명 `nuke-aegis-report-RPT-….pdf`, 이미지·글꼴 포함), Word 다운로드(그림 포함), 설정 탭, 비로그인 401 안내, 라이트 모드 503 안내, 페이지 오류 없음.

### 7.2 눈으로 확인한 것

- e2e로 받은 PDF(21쪽)를 이미지로 변환해 확인: 한글 깨짐 없음, 표 줄바꿈 정상, 지도 비율 유지·잘림 없음.
- DOCX를 LibreOffice로 PDF 변환해 확인: 한글, 표/그림 캡션, 쪽번호 정상. 목차는 LibreOffice가 필드를 갱신하지 않아 자리표시 문구로 보입니다.

### 7.3 시험하지 않은 것 (완료로 표시하지 않음)

| 항목 | 상태 |
|---|---|
| Microsoft Word에서 열기, 목차 필드 갱신 안내 | 미시험 (Word 없음) |
| Edge, Firefox, Safari | 미시험 (Chromium만 시험) |
| 실제 인쇄 대화상자·프린터 출력 | 미시험 (headless) |
| PDF/A 적합성 | 미주장. ReportLab 일반 PDF입니다. PDF/A-2b가 필요하면 veraPDF로 검증하고 ICC 출력 의도·XMP 메타데이터를 추가해야 합니다. |
| Docker 이미지 빌드 | 미시험 (이 환경에서 레지스트리 403) |
| 실제 외부 데이터(기상청, 원안위 등)로 생성 | 미시험 (데모 DB 데이터 사용) |
| 실제 GPU WebGL 캡처 | 미시험 (SwiftShader 소프트웨어 렌더링으로만 확인) |

## 8. 다운로드 수동 시험 절차

1. 관리자/구성원 계정으로 로그인 → `/monitor?m=scenario`.
2. 위치 검색으로 실제 지역(예: 서울) 선택, 시뮬레이션 실행.
3. `보고서 미리보기` → 9개 장과 부록 A–E, 지도 그림, 장별 상태 배지 확인.
4. `PDF 다운로드` → 진행률 표시 후 `nuke-aegis-report-RPT-YYYYMMDD-HHMMSS-XXXX.pdf` 저장. 표지, 목차 쪽번호, 3장 지도, 꼬리말 "n / N" 확인.
5. `Word 다운로드` → Word에서 열고 "필드 업데이트" 예 → 목차 쪽번호, 그림/표 번호, 머리말·꼬리말 확인. 표가 쪽을 넘을 때 머리행 반복 확인.
6. `보고서 인쇄` → 인쇄 대화상자에서 표 머리행 반복, 지도 잘림 없음 확인.
7. 로그아웃 상태에서 다운로드 → "로그인이 필요합니다" 안내, 파일 없음.
8. 시간당 한도 초과 → "잠시 후 다시" 안내와 대기 시간.
9. 감사 로그에서 `report_export` 기록과 sha256이 받은 파일과 같은지 확인 (`sha256sum`).

## 9. 한계

- 요청에 언급된 `nuclear_report_export_source.zip`은 첨부되지 않아 기존 프로젝트 코드를 기준으로 구현했습니다.
- 피해 수치는 승인된 모델 출력이 저장돼 있을 때만 나옵니다. 데모 데이터에는 없으므로 4장은 보통 `데이터 미연동`입니다.
- 지도 타일 제공자가 CORS를 허용하지 않으면 캡처가 실패하고 그 사유가 보고서에 적힙니다. 타일 저작권 표기는 그림 하단과 부록에 넣습니다.
- 보고서는 교육·훈련용이며 실제 피해 예측이나 대피 명령을 대신하지 않습니다(부록 E).
