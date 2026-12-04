# SAFE72 (통합 메뉴 06 생존배낭 SAFE72) 운영·유지관리 안내

## 1. 어디에 무엇이 있나

| 구분 | 위치 |
|---|---|
| 화면 12개 | `app/safe72/**` (페이지·메타데이터·구조화 데이터) · `components/safe72/*.tsx` |
| 콘텐츠·계산 로직 | `lib/safe72/` — `diagnosis.ts`(50문항·점수), `builder.ts`(배낭 계산), `items.ts`(물품 DB), `products.ts`, `disasters.ts`, `nuclear.ts`, `magazine.ts`, `academy.ts`, `library.ts`, `consultant.ts`(규칙 기반 상담), `pdf.ts`(한글 PDF), `store.ts`(브라우저 저장), `cms.ts`(운영자 데이터 병합), `sources.ts`(출처·작성일·검토일) |
| 서버(서버판) | `backend/app/routers/safe72.py` · `backend/migrations/010_safe72.sql` |
| 관리자 화면 | `/monitor/admin/safe72` (서버판) |
| 시험 | `npm run test:safe72` · `npm run e2e:safe72`(정적판) · `node scripts/e2e-safe72-server.cjs`(서버판) · `backend/tests/test_safe72.py` |
| 이미지 목록 | `docs/SAFE72_IMAGES_KO.md` (100종: 파일명·위치·프롬프트) |

## 2. 운영자 데이터 넣기

### 서버판 (권장)
1. `/monitor/admin/safe72`에 운영자(operator) 또는 관리자(admin) 계정으로 로그인합니다.
2. **이미지** 탭에서 실제 제품 사진을 올리고 주소를 복사합니다(PNG·JPEG·WebP, 2 MB 이하, 파일 내용으로 형식 검사).
3. **콘텐츠** 탭 → 종류 선택(상품·물품 가격·매거진 기사·도서·교육 프로그램·공지·FAQ·진단 문항 문구·추천 규칙·사이트 설정) → 새로 만들기 → 칸을 채우고 **임시저장**.
4. 운영자는 **검토 요청**, 관리자는 **승인·공개**(예약 공개 시각을 넣으면 그 시각부터 공개). 공개된 내용을 고치면 다시 임시저장 상태가 되어 승인이 필요합니다.
5. 모든 변경은 **변경 이력** 탭과 감사 로그(`audit_logs`)에 남습니다. 방문자 통계·뉴스레터·관리자 권한은 기존 `/monitor/admin/site`, `/monitor/admin`을 씁니다.

규칙(서버가 다시 검사): 상품을 ‘판매 중’으로 하려면 공식 구매처 URL이 필요합니다 · URL은 http(s) 또는 사이트 내부 경로만 · 가격은 0 이상 · 진단 문항은 **문구만** 수정 가능(배점·분야는 100점 체계 보호를 위해 코드에서만).

### 정적판 (Cloudflare Pages 등)
서버가 없으므로 `public/aegis-config.js`(배포 후에도 파일만 고치면 됨)에 넣습니다.

```js
window.AEGIS_CONFIG = {
  // …기존 설정…
  safe72: {
    heroImage: '/safe72/img/hero-01.webp',
    products: [{ id: 'basic', status: 'on-sale', price: 59000, stock: 'in', officialUrl: 'https://공식판매처/…', photo: '/safe72/img/product-basic-main.webp', weightKg: 3.2, size: '…', contents: [{ name: '…', howTo: '…' }] }],
    prices: { radio: 25000 },
    books: [{ title: '핵벙커', author: '…', publisher: '…', published: '…', url: 'https://…', image: '/safe72/img/book.webp', desc: '…' }],
    programs: [{ title: '…', desc: '…', schedule: '…', url: 'https://…' }],
    notices: [{ title: '…', body: '…', date: '2026-12-01' }],
    faqs: [{ q: '…', a: '…' }],
  },
};
```
이미지 파일은 `public/safe72/img/`에 넣고 다시 올립니다. **확인된 실제 정보만** 넣으세요. 넣지 않은 값은 사이트에 ‘정보 등록 필요’로 표시됩니다.

## 3. 대피시설 데이터
공공데이터포털의 「민방위 대피시설」 CSV를 받아 `npm run data:shelters -- 받은파일.csv` → `npm run build:static`. 데이터가 없으면 SAFE72 대피시설 화면은 공식 서비스 링크와 ‘공식 CSV 열기’(브라우저 안에서만 읽음)를 보여 줍니다. 민방위 대피시설을 핵방호시설로 표시하지 않으며, 공개되지 않은 실시간 개방·수용 현황은 ‘미확인’입니다.

## 4. AI 생존 컨설턴트
기본은 **규칙 기반 안내**(AI 아님, 화면에 표시). AI를 켜려면 서버판에서 `ZERO_COST_MODE=false`, `ENABLE_PAID_API=true`, `ENABLE_EXTERNAL_AI=true`, `ANTHROPIC_API_KEY`(서버 환경변수, 프런트엔드·Git에 넣지 않음)를 모두 설정해야 합니다. **유료 API라 요금이 발생할 수 있습니다.** 질문은 IP당 분당 10회로 제한되고, 긴급 표현이 들어간 질문은 AI로 보내지 않고 119·112·공식 안내를 먼저 보여 줍니다.

## 5. 개인정보
- 진단·배낭·보유 물품·교육 진도·목표·즐겨찾기는 **브라우저(localStorage)에만** 저장됩니다. MY SAFE72의 ‘백업 파일로 저장/불러오기/모두 지우기’로 관리합니다.
- 회원 서버 저장(기기 간 동기화)은 구현하지 않았습니다. 켜려면 기존 로그인 체계 확장, 개인정보 처리방침 개정, 별도 동의 화면이 먼저 필요합니다.
- 구매·교육 문의는 동의를 받은 경우에만 저장하며 이름·연락처는 암호화(Fernet, `SECRET_KEY`)합니다. 답변 후 관리자가 삭제하세요. 개인정보 처리방침(`/privacy`)에 SAFE72 문의 항목을 운영자가 추가해야 합니다.

## 6. 정기 점검
- 6개월마다: 콘텐츠의 ‘최종 검토일’을 갱신하고 공식 출처 링크가 살아 있는지 확인(`lib/safe72/sources.ts`의 `REVIEWED`).
- 가격·재고·구매처는 바뀔 때마다 관리자 화면에서 수정(확인일 칸 사용).
- 백업: 서버판은 기존 `deploy/oracle/backup.sh`가 SAFE72 표도 함께 백업합니다(같은 데이터베이스).
