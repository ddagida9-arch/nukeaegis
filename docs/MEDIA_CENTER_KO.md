# AI MEDIA CENTER 연결 (v5.7.0)

AI MEDIA CENTER(v1.0.0)는 뉴스·교육·홍보 영상을 만드는 **별도 프로그램**입니다. 관리자 PC나 렌더링 서버에서 돌아갑니다.
이 사이트(서버판)는 그 프로그램과 서버끼리 연결해 **읽기만** 합니다. 영상 제작·검수·최종 승인은 Media Center 화면에서 합니다.

## 사이트에 생긴 것
| 위치 | 내용 |
|---|---|
| 관리 메뉴 → **AI MEDIA CENTER · 영상 제작** (`/monitor/admin/media`) | 연결 상태, 제작 현황(검수 대기·제작 중·대기·최종 승인·실패·오늘·누적), 이번 달 유료 사용액, "AI MEDIA CENTER 열기" 버튼(새 탭) |
| 뉴스레터 및 SNS 관리 → 작성 · 승인 → **영상에서 가져오기** | Media Center에서 최종 승인된 영상을 골라 기사 하나로 넣기 |
| 백엔드 `/api/site/admin/media/status · jobs · export/{작업번호}` | 관리자(사이트 운영과 같은 로그인, 2단계 인증 설정 시 포함)만. 읽기 전용 |

정적판(Cloudflare Pages)은 서버가 없으므로 바뀌지 않습니다.

## 연결 방법
1. Media Center 화면 → 사용자 관리에서 역할 **일반 조회 사용자**(viewer)로 사용자를 만들고, 한 번만 표시되는 토큰을 복사합니다.
2. 이 사이트 서버의 `.env`에 넣고 다시 시작합니다(`deploy/oracle/aegis.sh up -d`).
   ```
   MEDIA_CENTER_URL=https://media.example.org        # 이 서버가 Media Center에 접속하는 주소
   MEDIA_CENTER_TOKEN=…                               # 1번의 토큰 (서버에만 보관, 브라우저로 보내지 않음)
   MEDIA_CENTER_PUBLIC_URL=https://media.example.org # 관리자가 브라우저로 여는 주소 (다를 때만)
   ```
3. Media Center의 `.env`에 `AMC_ALLOWED_ORIGINS=https://사이트주소`를 넣습니다.

주소 고르기
- Media Center가 **관리자 PC**에 있고 사이트는 Oracle 서버에 있으면, 서버가 PC에 닿을 길이 필요합니다. Cloudflare Tunnel로 PC를 `https://media.도메인`에 연결하는 방법(Media Center 문서의 방식 C)을 권장합니다. 연결하지 않으면 상태 화면에 "연결 안 됨"이 나오고, 다른 기능에는 영향이 없습니다.
- 같은 컴퓨터에서 Docker로 사이트를 돌리면 `127.0.0.1`은 컨테이너 자신을 뜻합니다. `http://host.docker.internal:8790`(Docker Desktop) 또는 호스트 IP를 쓰세요.

## 영상에서 가져오기 규칙
- **최종 승인(approved)·게시됨(published)** 영상만 목록에 나오고 가져올 수 있습니다.
- 분야는 Media Center 23개 분야를 뉴스레터 12개 분야로 바꿉니다(예: 북한 핵·미사일·국방 → 핵안보, 자연·사회재난 → 재난안전, 핵벙커·민방위 대피시설 → 핵대피시설 및 핵벙커, 도서 홍보·브랜드 → NUKE AEGIS NEWS).
- 출처는 첫 번째 https 출처를 넣습니다. 출처가 여럿이면 안내 문구가 나옵니다.
- **사실 확인은 자동으로 켜지지 않습니다.** AI가 쓴 대본이면 원문과 대조한 뒤 직접 표시해야 승인됩니다. 출처·원문 링크·사건 발생일 규칙도 그대로입니다.
- 가져올 때마다 감사 기록(`media_center.import`)이 남습니다.

## 시험
`backend/tests/test_media_center_unit.py` (`pytest --noconftest tests/test_media_center_unit.py`) — 가짜 Media Center 응답으로 설정 없음·연결 실패·토큰 거부·승인 안 된 영상 거부·분야 변환·권한(관리자만)을 확인합니다.
