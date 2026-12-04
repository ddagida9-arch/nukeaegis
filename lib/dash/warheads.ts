// The four warhead cards on the nuclear dashboard. Pictures are the user-supplied illustrations (not photographs).
// Only publicly documented facts are shown; Hwasan-31 has NO verified yield, so the simulation asks the user for an
// explicitly labelled assumption instead of fixing a number.
export type Warhead = {
  id: 'hwasan31' | 'fatman' | 'littleboy' | 'tsar';
  name: string; nameEn: string; img: string;
  facts: string[];
  yieldKt: number | null;            // documented yield, null = not verified
  uncertaintyPct: number | null;     // ± of the documented yield, when the source gives one
  yieldText: string;
  reliability: '공식 기록·추정' | '공개 기록' | '미검증';
  sources: { name: string; url: string }[];
};

export const WARHEADS: Warhead[] = [
  {
    id: 'hwasan31', name: '화산-31', nameEn: 'Hwasan-31', img: '/img/warheads/hwasan31.webp',
    facts: ['2023년 3월 27일 북한이 사진으로 공개한 전술핵탄두', '공개 사진 기준 추정 지름 40–50 cm (외부 분석)', '여러 단거리 탄도·순항 미사일 탑재 주장'],
    yieldKt: null, uncertaintyPct: null,
    yieldText: '공개적으로 검증된 위력 없음 · 외부 이미지 분석 추정 4–10 kt (미검증) — 시뮬레이션은 사용자가 정한 가정값으로만 실행',
    reliability: '미검증',
    sources: [{ name: 'Wikipedia: Hwasan-31 (2023 공개 보도 정리)', url: 'https://en.wikipedia.org/wiki/Hwasan-31' }],
  },
  {
    id: 'fatman', name: '팻맨', nameEn: 'Fat Man', img: '/img/warheads/fatman.webp',
    facts: ['플루토늄 내폭형 원자폭탄', '1945년 8월 9일 나가사키'],
    yieldKt: 21, uncertaintyPct: 10,
    yieldText: '21 kt (불확실성 ±10%, 로스앨러모스 LA-8819)',
    reliability: '공식 기록·추정',
    sources: [{ name: 'LANL LA-8819, Yields of the Hiroshima and Nagasaki nuclear explosions (OSTI 1489669)', url: 'https://www.osti.gov/biblio/1489669' }],
  },
  {
    id: 'littleboy', name: '리틀보이', nameEn: 'Little Boy', img: '/img/warheads/littleboy.webp',
    facts: ['우라늄 포신형 원자폭탄', '1945년 8월 6일 히로시마'],
    yieldKt: 15, uncertaintyPct: 20,
    yieldText: '15 kt (불확실성 ±20%, 로스앨러모스 LA-8819)',
    reliability: '공식 기록·추정',
    sources: [{ name: 'LANL LA-8819, Yields of the Hiroshima and Nagasaki nuclear explosions (OSTI 1489669)', url: 'https://www.osti.gov/biblio/1489669' }],
  },
  {
    id: 'tsar', name: '차르봄바', nameEn: 'Tsar Bomba', img: '/img/warheads/tsar.webp',
    facts: ['소련 열핵폭탄 실험 (AN602)', '1961년 10월 30일 노바야제믈랴 상공', '설계 용량 100 Mt, 실험 시 50 Mt로 축소'],
    yieldKt: 50000, uncertaintyPct: null,
    yieldText: '50 Mt (실험 기록 · 범위 미공개)',
    reliability: '공개 기록',
    sources: [{ name: 'Encyclopaedia Britannica: Tsar Bomba', url: 'https://www.britannica.com/topic/Tsar-Bomba' }],
  },
];
