# NUKE AEGIS 2.0 — 장애 대응 및 복구 매뉴얼

원칙: **공개 사이트(Cloudflare Pages)는 다른 어떤 서비스가 멈춰도 교육·행동요령·체크리스트·정적 대피시설 조회를 계속 제공**합니다. 아래 표에서 상황을 찾아 순서대로 처리하세요.

## 1. 빠른 판별

| 증상 | 먼저 볼 곳 | 원인 후보 |
|---|---|---|
| 사이트 전체가 안 열림 | https://www.cloudflarestatus.com · Pages 대시보드 Deployments | Cloudflare 장애, 잘못된 배포 |
| 지도에 "대체 지도로 표시 중" | https://tiles.openfreemap.org/styles/dark 를 브라우저로 열기 | OpenFreeMap 장애 (사이트는 정상 동작) |
| 기상 카드가 "지연" | https://api.open-meteo.com 상태 | Open-Meteo 장애·한도 |
| 주소 검색 실패 | Nominatim 응답 | 공개 지오코더 혼잡·차단 (시·도 버튼·지도 선택은 가능) |
| `/guide` 설정 칸 "보조 서버 응답 없음" | `https://<API_DOMAIN>/api/health` | Oracle VM 정지·회수, 인증서, Docker |
| 관리자 로그인 불가 | `deploy/oracle/aegis.sh logs api` | DB·Redis·비밀키 |

## 2. 상황별 절차

### A. 잘못된 배포 (화면 오류·빈 화면)
1. Pages → Deployments → 직전 정상 배포 → **Rollback** (1분 이내 반영).
2. 원인 커밋을 `git revert` → push. CI(`ci.yml`)와 `npm run e2e:guide`가 통과하는지 확인 후 다시 배포.

### B. 지도 서비스(OpenFreeMap) 장기 장애
1. 사이트는 자동으로 내장 대체 지도로 전환됩니다 (조치 없이도 대피시설·행동요령 사용 가능).
2. 다른 무료 스타일을 쓸 경우: 해당 제공자의 이용정책(키·호출 한도·출처 표시)을 확인 → `aegis-config.js`의 `mapStyle.dark/light`에 URL → GitHub Variable `AEGIS_EXTRA_CONNECT`에 그 출처(타일·글꼴 호스트 포함) 추가 → 다시 배포.
3. 정책상 대량 사용이 금지된 서버(예: tile.openstreetmap.org)는 쓰지 않습니다.

### C. Oracle 보조 서버 정지·회수
1. 공개 사이트는 영향 없음을 확인(`/guide`, `/now`, `/prepare`).
2. VM이 **정지**만 된 경우: 콘솔에서 Start → `deploy/oracle/aegis.sh ps`로 전부 `healthy` 확인.
3. VM이 **회수(삭제)**된 경우:
   1. 새 Always Free A1 인스턴스 생성 ([DEPLOYMENT.md](../DEPLOYMENT.md) 2장), DNS A 레코드 갱신.
   2. 저장소 clone → 보관해 둔 `.env`를 같은 위치에 복사 (없으면 설치 스크립트가 새로 만듦 — 기존 암호화 키로 저장된 공급자 키는 다시 입력해야 함).
   3. `install-oracle.sh` 실행.
   4. 최신 백업 파일을 `deploy/oracle/backups/`에 복사 → `deploy/oracle/restore.sh backups/<파일>`.
   5. `/api/health`, 관리자 로그인, `/monitor/admin/site → ZERO COST 운영` 확인.
4. 회수 대비: 백업을 VM 밖에도 두세요(`RCLONE_REMOTE`로 무료 범위 오브젝트 스토리지 또는 운영자 PC로 주기적 복사). `.env`는 비밀번호 관리자에 따로 보관.

### D. 데이터베이스 손상·잘못된 데이터 입력
1. `deploy/oracle/aegis.sh stop api worker`
2. `ls deploy/oracle/backups/` → 문제 이전 파일 선택 → `deploy/oracle/restore.sh backups/<파일>` (확인 질문에 `yes`)
3. `deploy/oracle/aegis.sh start api worker`, 관리자 화면 감사 로그 확인.

### E. 비밀키 유출 의심 (API 토큰·관리자 비밀번호)
1. 해당 공급자 콘솔에서 즉시 키 폐기·재발급 (Cloudflare 토큰, Cesium ion 토큰, 공공데이터 인증키 등).
2. `.env`의 `SECRET_KEY` 교체 → `deploy/oracle/aegis.sh up -d` (모든 관리자 세션 만료). 관리자 비밀번호 변경, 2단계 인증 재설정.
3. `git log -p | grep -i -E "key|secret|token"`으로 저장소에 올라간 적이 있는지 확인. 있었다면 키를 폐기했는지 다시 확인(이력 삭제만으로는 부족).

### F. 예상치 못한 과금 알림
1. `/monitor/admin/site → ZERO COST 운영`에서 `ZERO_COST_MODE`가 `true`인지 확인.
2. `aegis-config.js` `policy.zeroCostMode`가 `true`인지 확인.
3. 공급자 콘솔에서 해당 키 비활성화 (코드 설정보다 확실함).
4. Oracle: 콘솔 → Billing → Cost Analysis에서 유료 자원 확인 후 종료. Always Free 표시가 없는 자원이 있으면 삭제.

## 3. 정기 점검 (월 1회)
- [ ] Pages 배포 상태, 무료 한도 검사 결과(빌드 로그 `[pages]` 줄)
- [ ] 대피시설 데이터 기준일 (`/data/shelters/index.json`의 `published_at`) — 오래되면 갱신
- [ ] Oracle: `deploy/oracle/aegis.sh ps`, 디스크 사용량(관리자 화면), 최근 백업 파일 날짜
- [ ] 무료 한도 문서 재확인 (ZERO-COST-OPERATIONS.md의 링크)
- [ ] 분기 1회: 백업 복원 연습 (새 VM 또는 로컬 Docker에서 restore.sh)
