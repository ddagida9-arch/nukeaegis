# NUKE AEGIS 2.0 — 배포 안내 (Cloudflare Pages + Oracle Always Free)

기존 배포 방식(Docker 전체 기능판, FTP 정적판, Vercel)은 그대로 쓸 수 있습니다 — [docs/DEPLOY_KO.md](docs/DEPLOY_KO.md).
2.0의 기본 구성은 **공개 사이트 = Cloudflare Pages(정적)**, **보조 서버 = Oracle Cloud Always Free(선택)** 입니다. 비용 원칙은 [ZERO-COST-OPERATIONS.md](ZERO-COST-OPERATIONS.md).

> 이 문서의 절차 중 **실제 Cloudflare 계정 배포, Oracle VM 생성·설치, 인증서 발급은 이 개발 환경에서 실행하지 못했습니다** (외부 계정 로그인 필요). 아래 "운영자가 할 일"로 표시했습니다. 빌드와 브라우저 시험은 실제로 실행했습니다 — [docs/TEST-RESULTS-2.0_KO.md](docs/TEST-RESULTS-2.0_KO.md).

## 0. 준비물
- GitHub 저장소 (이 폴더 전체. `.env`·키는 올리지 않습니다 — `.gitignore`에 포함)
- Cloudflare 계정 (무료)
- (선택) Oracle Cloud 계정 — Always Free 자원만 사용
- Node 22 (`.nvmrc`)

## 1. 공개 사이트 — Cloudflare Pages

### 1-1. 로컬에서 먼저 확인
```bash
npm ci                   # public/cesium, public/maplibre 자동 생성
npm run build:static     # → dist/static/public_html (+ _headers, _redirects, 무료 한도 검사)
npm run e2e:guide        # 2.0 화면 브라우저 시험 (외부 서비스는 모의 응답)
```
빌드 마지막 줄에 `[pages] 491 files · largest 13.4 MiB …`처럼 무료 한도 검사 결과가 나옵니다. 한도를 넘으면 빌드가 실패합니다.

### 1-2. 배포 방법 A — GitHub Actions (권장: Pages 빌드 횟수를 쓰지 않음)
**운영자가 할 일**
1. Cloudflare 대시보드 → Workers & Pages → Create → Pages → **Direct Upload** 로 프로젝트 `nuke-aegis` 생성 (빈 프로젝트).
2. My Profile → API Tokens → 템플릿 없이 만들기: 권한 `Account · Cloudflare Pages · Edit` 하나만.
3. GitHub 저장소 → Settings → Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. (선택) Variables: `SITE_URL=https://nuke-aegis.pages.dev`.
4. `main`에 push → `.github/workflows/deploy-cloudflare-pages.yml`이 타입 검사·단위 시험·정적 빌드 후 업로드.
5. `https://nuke-aegis.pages.dev/guide/` 확인.

### 1-3. 배포 방법 B — Cloudflare Git 연동
Pages → Connect to Git → 저장소 선택 → Build command `npm run build:static`, Output `dist/static/public_html`, 환경변수 `NODE_VERSION=22`. (빌드마다 월 500회 한도에서 차감)

### 1-4. 배포 후 설정 (다시 빌드 없이)
`public/aegis-config.js`를 고쳐 커밋하면 됩니다.
- `apiBase`: Oracle 보조 서버 주소 (`https://api.example.com`). 이 주소는 CSP 허용 목록에도 필요하므로 GitHub Variables `AEGIS_EXTRA_CONNECT=https://api.example.com`을 넣고 한 번 다시 배포하세요.
- `cesiumIonToken`: 이용조건(개인·비상업)을 충족할 때만. Cesium ion 대시보드에서 **Allowed URLs를 pages.dev 주소로 제한**.
- `policy`: ZERO COST 설정 (기본값 그대로 두면 유료 기능 전부 차단).

### 1-5. 대피시설 데이터 넣기
```bash
# 공공데이터포털에서 '행정안전부 민방위 대피시설' CSV(위도·경도 WGS84 열 포함)를 내려받은 뒤
npm run data:shelters -- 민방위대피시설.csv --published 2026-10-31 --license "공공누리 제1유형(출처표시)" --url https://www.data.go.kr/data/…
git add public/data/shelters && git commit -m "대피시설 데이터 갱신" && git push
```
- 라이선스 문구는 원본 페이지에 적힌 그대로 넣으세요. 넣지 않으면 "이용허락 조건 확인 필요"로 표시됩니다.
- 위경도가 한국 범위를 벗어나거나 시설명이 없는 행은 버리고 개수를 `index.json`의 `skipped`에 남깁니다. 숫자를 만들어 넣지 않습니다.
- 데이터가 없으면 화면은 "공식 데이터 미구축"과 국민재난안전포털 링크를 보여 줍니다.
- 갱신 주기 권장: 월 1회 (원본 데이터 기준일 확인).

### 1-6. 자체 도메인 (선택)
Pages → Custom domains → 도메인 추가 (무료 SSL 자동). 그 뒤 `SITE_URL`을 그 주소로 바꿔 다시 배포(사이트맵·공유 카드).

## 2. 보조 서버 — Oracle Cloud Always Free (선택)

없어도 공개 사이트는 작동합니다. 통합 상황실(`/monitor`)·관리자·재난문자 수집·DB가 필요할 때 씁니다.

**운영자가 할 일 (콘솔)**
1. 홈 리전에서 인스턴스 생성: Shape `VM.Standard.A1.Flex`, **Always Free 범위 안**(현재 합계 2 OCPU·12 GB — 콘솔에 "Always Free-eligible" 표시 확인), 이미지 Ubuntu 24.04 (ARM), 부트 볼륨 50~100 GB (블록 스토리지 합계 200 GB 이내).
2. VCN 보안 목록에 TCP 80·443 인바운드 허용.
3. DNS: `api.example.com` A 레코드 → 인스턴스 공인 IP. (Cloudflare DNS를 쓰면 처음엔 프록시 끔(회색 구름)으로 두고 인증서 발급 후 켜도 됩니다.)
4. 유료 자원(유료 셰이프, 추가 볼륨 초과, 로드밸런서 유료 등급 등)은 만들지 않습니다.

**서버에서**
```bash
git clone https://github.com/<you>/nukeaegis.git nuke-aegis && cd nuke-aegis
sudo API_DOMAIN=api.example.com PAGES_ORIGIN=https://nuke-aegis.pages.dev ADMIN_EMAIL=ops@example.com \
     bash deploy/oracle/install-oracle.sh
```
스크립트: Docker 설치 → 호스트 방화벽 80/443 열기 → 2 GB 스왑 → `.env` 생성(비밀번호·키 무작위, 관리자 비밀번호 1회 표시, `ADMIN_REQUIRE_2FA=true`, `CORS_ORIGINS`=Pages 주소) → 빌드·실행 → 매일 03:30 DB 백업 cron 등록.

이후 명령은 항상 `deploy/oracle/aegis.sh …` (예: `deploy/oracle/aegis.sh ps`, `deploy/oracle/aegis.sh logs -f api`).
통합 상황실까지: `deploy/oracle/aegis.sh --profile monitor up -d --build`.

ARM64 참고: `postgis/postgis` 이미지는 amd64 전용이라(2026-11-24 확인) `deploy/oracle/db.Dockerfile`이 공식 다중 아키텍처 `postgres:16` 위에 PostGIS·pgRouting 패키지를 설치합니다. 백엔드 파이썬 패키지는 모두 aarch64 휠이 있음을 확인했습니다.

### 2-1. 업데이트
GitHub → Actions → `deploy-oracle` → Run workflow (Secrets: `ORACLE_HOST`, `ORACLE_USER`, `ORACLE_SSH_KEY`, `ORACLE_APP_DIR`). 백업 → `git reset --hard origin/main` → 다시 빌드 → `/api/health` 확인. 실패 시 로그에 롤백 명령이 나옵니다.

## 3. 롤백
| 대상 | 방법 |
|---|---|
| Pages | 대시보드 → 프로젝트 → Deployments → 이전 배포 → **Rollback** (즉시). 또는 이전 커밋으로 `git revert` 후 push |
| Oracle | `git reset --hard <이전 커밋> && deploy/oracle/aegis.sh up -d --build`, DB는 `deploy/oracle/restore.sh backups/<파일>` |
| 기존 v4.0 | 원본 압축본(`nuke-aegis-server-full-v4.0.zip`, `nuke-aegis-static-webhosting-v4.0.zip`)은 그대로 두었습니다. 2.0 패키지는 별도 폴더에 저장됩니다 |

## 4. 보안 체크리스트 (배포 전)
- [ ] `.env`가 저장소에 없음 (`git ls-files | grep -E '(^|/)\.env$'` 결과 없음)
- [ ] `aegis-config.js`에 비밀키 없음 (공개 토큰만, 도메인 제한)
- [ ] 관리자 2단계 인증 설정 후 `ADMIN_REQUIRE_2FA=true`
- [ ] `CORS_ORIGINS`에 Pages 주소와 API 주소만
- [ ] Cloudflare API 토큰 권한은 Pages Edit 하나
- [ ] Oracle 콘솔에서 유료 자원 없음 확인
