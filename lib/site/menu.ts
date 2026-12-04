// NUKE AEGIS 통합 메뉴 01–12 (2.0 안전 지도 + 4.0 시뮬레이션·대시보드). One list used by the safety map sidebar
// (/guide) and the full-menu hub (/dashboards), so both always show the same numbering and targets.
export type MenuItem = { n: string; label: string; href: string; server?: boolean; note: string };

export const MENU_12: MenuItem[] = [
  { n: '01', label: '핵재난 교육', href: '/guide/#v=1&s=2', note: '3단계 교육 · 폭발 유형' },
  { n: '02', label: '미사일 과학정보', href: '/science/', note: '사거리 · CEP · 단위 · 군축' },
  { n: '03', label: '실시간 기상정보', href: '/guide/#wx', note: '현재 기상 · 지연 표시' },
  { n: '04', label: '전국 대피시설', href: '/guide/#shelters', note: '가까운 순 · 내보내기' },
  { n: '05', label: '국민 재난 행동요령', href: '/now/', note: '위치 기준 행동 카드' },
  { n: '06', label: '생존배낭 SAFE 72', href: '/safe72/', note: '생존 준비 진단 · 맞춤 배낭 · 가족 계획' },
  { n: '07', label: '실시간 재난문자', href: '/alerts/', server: true, note: '행정안전부 재난문자 푸시' },
  { n: '08', label: '국가별 공개 핵안보 정보', href: '/nuclear/', note: '핵재난 관제 대시보드' },
  { n: '09', label: '교육자료 및 보고서', href: '/guide/#report', note: 'PDF · Word · CSV · KML' },
  { n: '10', label: '통합 재난 상황실', href: '/monitor/', server: true, note: '재난·기상·방사선·대피 경로' },
  { n: '11', label: '시스템 설정', href: '/guide/#settings', note: '표시 · 운영 정책' },
  { n: '12', label: '관리자 페이지', href: '/monitor/admin/site/', server: true, note: '운영·ZERO COST 상태' },
];

/** NUKE AEGIS 4.0 simulation and dashboard screens (all kept in the final edition). */
export const MENU_SIM: { label: string; href: string; note: string }[] = [
  { label: '한국형 핵재난 시뮬레이터', href: '/', note: '3D 지구본 · 피해·낙진·72시간' },
  { label: '폭발 시각화', href: '/explosion/', note: '화구·버섯구름·충격파' },
  { label: '핵폭발 위력 시각화', href: '/visualization/', note: '위력 비교 · 시네마틱 · 3D 가상 장면' },
  { label: '핵무기 백과사전', href: '/encyclopedia/', note: '공개자료 · 출처·신뢰도 표시' },
  { label: '3D 지구 탐색', href: '/earth/', note: '국가·도시 검색 · 장소 정보' },
  { label: '기후위기 대시보드', href: '/climate/', note: '관측 · 전망 구분' },
  { label: '탄소배출 대시보드', href: '/carbon/', note: '1990–2024 통계' },
  { label: 'GLOBAL WATCH 종합관제', href: '/globalwatch/', note: '글로벌 재난·안보 실시간 관제' },
  { label: '대피 훈련', href: '/training/', note: '혼자 · 교관 진행' },
  { label: '전체 메뉴', href: '/dashboards/', note: '모든 화면 한눈에' },
];
