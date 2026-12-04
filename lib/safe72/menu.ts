// SAFE72 sub-menu (명령서 §5) — 12 entries, in this order.
export type SubMenu = { n: string; key: string; label: string; href: string; desc: string };
export const SAFE72_MENU: SubMenu[] = [
  { n: '01', key: 'home', label: 'SAFE72 HOME', href: '/safe72/', desc: '생존 준비 플랫폼 첫 화면' },
  { n: '02', key: 'diagnosis', label: 'AI 생존 준비도 진단', href: '/safe72/diagnosis/', desc: '50문항 · 100점 자체 진단' },
  { n: '03', key: 'builder', label: '나만의 생존배낭 만들기', href: '/safe72/builder/', desc: '가족 맞춤 구성·무게·비용' },
  { n: '04', key: 'products', label: 'SAFE72 생존배낭', href: '/safe72/products/', desc: '제품 라인업 (기획안 포함)' },
  { n: '05', key: 'items', label: '생존 물품 데이터베이스', href: '/safe72/items/', desc: '검색·필터·비교·즐겨찾기' },
  { n: '06', key: 'nuclear', label: '핵·방사능 재난 대비', href: '/safe72/nuclear/', desc: '실내 대피·오염 저감' },
  { n: '07', key: 'magazine', label: '생존 매거진', href: '/safe72/magazine/', desc: '공식 출처 기반 기사' },
  { n: '08', key: 'academy', label: '생존 아카데미', href: '/safe72/academy/', desc: '10개 과정 · 50강' },
  { n: '09', key: 'shelters', label: '전국 대피시설 찾기', href: '/safe72/shelters/', desc: '공공데이터 기반 지도' },
  { n: '10', key: 'library', label: '생존 자료실', href: '/safe72/library/', desc: '무료 PDF 20종' },
  { n: '11', key: 'consultant', label: 'AI 생존 컨설턴트', href: '/safe72/consultant/', desc: '규칙 기반 상담 (AI 선택)' },
  { n: '12', key: 'my', label: 'MY SAFE72', href: '/safe72/my/', desc: '나의 준비 현황' },
];
export const QUICK = ['diagnosis', 'builder', 'shelters', 'my'];
