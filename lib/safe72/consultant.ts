// AI 생존 컨설턴트 (명령서 §16) — rule-based part. Matches the question to SAFE72's own sourced content.
// This is NOT an AI model and the page says so. The optional AI mode (server edition, external AI allowed by the operator)
// lives in the backend (/api/safe72/consult); the API key never reaches the browser.
import { CARRY_BOTTLES, WATER, carryLiters, homeBottles, homeLiters } from './water';
import { DISASTERS } from './disasters';
import { ITEMS } from './items';
import { NUCLEAR_TOPICS } from './nuclear';
import { srcLine } from './sources';

export type Reply = { urgent: boolean; title: string; lines: string[]; links: { label: string; href: string }[]; sources: string[] };

export const URGENT_LINES = [
  '지금 실제 비상 상황이라면 이 화면보다 정부 재난문자·TV·라디오 안내를 먼저 따르세요.',
  '다치거나 갇혔다면 119, 범죄·위협은 112에 신고하세요.',
  '핵·방사능 경보라면 가까운 튼튼한 건물이나 지하로 들어가 머무르세요(밖으로 멀리 이동하지 마세요).',
];

const has = (q: string, ...ws: string[]) => ws.some((w) => q.includes(w));
const num = (q: string, unit: string) => { const m = q.match(new RegExp(`(\\d{1,3})\\s*${unit}`)); return m ? Number(m[1]) : null; };

export function consult(raw: string): Reply {
  const q = raw.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 300);
  const out: Reply = { urgent: false, title: '', lines: [], links: [], sources: [] };
  if (!q) return { ...out, title: '질문을 입력하세요', lines: ['예: "4명 가족 7일 물은 얼마나?", "아이가 있는데 배낭에 뭘 넣어요?", "핵 경보 때 어디로 가요?"'] };
  if (has(q, '지금', '사이렌', '경보 울', '폭발했', '갇혔', '다쳤', '피가', '불났', '불이 났', '살려')) {
    out.urgent = true; out.lines.push(...URGENT_LINES); out.links.push({ label: '지금 할 일', href: '/now/' });
  }
  const parts: string[] = [];
  // water / food quantity
  if (has(q, '물', '식수', '식량', '비축')) {
    const n = num(q, '명') ?? num(q, '인'); const d = num(q, '일') ?? (has(q, '일주일') ? 7 : null);
    if (n || d) {
      const P = n ?? 1, D = d ?? 3;
      out.lines.push(`${P}명 × ${D}일 가정 비축 식수: ${homeLiters(P, D)} L (1인 1일 ${WATER.homeL} L, 2 L 병 ${homeBottles(P, D)}개).`);
      out.lines.push(`배낭 휴대 식수는 따로: ${P}명 × 1일분 약 ${carryLiters(P)} L(1인 500 mL × ${CARRY_BOTTLES}병). 72시간분 12 L를 모두 메면 1인 물 무게만 약 12 kg입니다.`);
    } else out.lines.push(`물은 두 가지로 나눠 준비하세요. 배낭: 1인 1일분 생존 식수 약 ${WATER.surviveL} L. 가정 비축: 1인 1일 ${WATER.homeL} L × 최소 3일(12 L), 가능하면 7일분 이상.`);
    out.lines.push(`대피 생활 전체 용수(마시기·조리·위생)는 1인 1일 ${WATER.shelterL} L(Sphere), 민방위 비상급수 기준은 ${WATER.civilL} L(음용 ${WATER.civilDrinkL} L + 생활 ${WATER.civilUseL} L)입니다.`);
    out.lines.push('식량: 배낭에는 조리·물 없이 먹는 식품 최대 3일분, 집에는 평소 먹는 음식을 순환 비축으로 7일 이상. 짠 음식은 물 소비를 늘립니다.');
    out.sources.push('ready_kit', 'sphere', 'civil_water'); parts.push('물·식량');
  }
  if (has(q, '배낭', '가방', '생존가방', '키트', '구성')) {
    out.lines.push(`배낭 필수: ${ITEMS.filter((i) => i.need === 'must' && i.where === 'bag' && !i.when).slice(0, 12).map((i) => i.name.replace(/\s*\(.*\)/, '')).join(', ')}.`);
    out.lines.push('메고 걸을 수 있는 무게가 중요합니다. 나만의 생존배낭 만들기에서 가족 수·휴대 중량을 넣으면 사람별 배낭과 무게를 계산해 드립니다.');
    out.links.push({ label: '나만의 생존배낭 만들기', href: '/safe72/builder/' }); out.sources.push('ready_kit'); parts.push('배낭');
  }
  if (has(q, '아이', '어린이', '아기', '영유아', '자녀')) {
    out.lines.push('어린이: 보호자 연락처 카드, 평소 먹는 간식, 작은 장난감, 맞는 크기의 마스크. 영유아는 분유·젖병·기저귀를 보호자 배낭에.');
    out.sources.push('ready_kids'); parts.push('어린이');
  }
  if (has(q, '어르신', '노인', '고령', '부모님', '할머니', '할아버지')) {
    out.lines.push('어르신: 복용약 목록·의료정보 카드, 여분 안경·보청기 배터리, 대피를 도울 사람(이웃·지인) 정하기. 배낭은 가볍게.');
    out.sources.push('ready_seniors'); parts.push('고령자');
  }
  if (has(q, '반려', '강아지', '고양이', '개 ', '애완')) {
    out.lines.push('반려동물: 사료·물·그릇·이동장·목줄·등록 기록 사본. 대피소마다 수용 여부가 다르니 미리 확인하세요.');
    out.sources.push('ready_pets'); parts.push('반려동물');
  }
  if (has(q, '예산', '돈', '비용', '가격', '만원', '원으로')) {
    out.lines.push('예산이 적다면 순서대로: 물 → 식량 → 손전등·건전지 → 라디오 → 구급상자 → 서류·현금. 이미 집에 있는 물건부터 모으세요.');
    out.lines.push('SAFE72에는 아직 확인된 판매 가격이 등록되지 않아 금액을 추정하지 않습니다. 배낭 만들기에서 직접 가격을 넣으면 합계를 계산합니다.');
    parts.push('예산');
  }
  if (has(q, '대피소', '대피시설', '피난처', '벙커', '지하')) {
    out.lines.push('가까운 민방위 대피시설은 전국 대피시설 찾기에서 확인하세요. 민방위 대피시설은 핵방호 성능이 검증된 핵벙커와 다릅니다.');
    out.links.push({ label: '전국 대피시설 찾기', href: '/safe72/shelters/' }); out.sources.push('safekorea_shelter'); parts.push('대피시설');
  }
  if (has(q, '핵', '방사능', '방사선', '낙진', '원전', '요오드')) {
    const t = has(q, '요오드') ? NUCLEAR_TOPICS.find((x) => x.id === 'faq')! : has(q, '씻', '오염', '옷') ? NUCLEAR_TOPICS.find((x) => x.id === 'decon')! : NUCLEAR_TOPICS.find((x) => x.id === 'first')!;
    out.lines.push(...t.body.filter((l) => !has(q, '요오드') || l.includes('요오드')).slice(0, 5));
    out.lines.push('핵·방사능 상황에서는 멀리 이동하기보다 가까운 건물 안에서 최소 24시간 머물며 공식 안내를 듣는 것이 기본입니다.');
    out.links.push({ label: '핵·방사능 재난 대비', href: '/safe72/nuclear/' }); out.sources.push(...t.meta.sources); parts.push('핵·방사능');
  }
  for (const d of DISASTERS) {
    if (d.key === 'nuclear') continue;
    const words: Record<string, string[]> = { war: ['전쟁', '공습', '미사일'], quake: ['지진', '여진'], fire: ['화재', '산불', '불이 ', '연기'], flood: ['홍수', '침수', '태풍', '호우'], blackout: ['정전'], supply: ['단수'], weather: ['폭염', '한파', '더위', '추위'], pandemic: ['감염', '전염', '코로나'], vehicle: ['차량', '자동차', '고립'] };
    if (has(q, ...(words[d.key] ?? []))) { out.lines.push(`[${d.name}] ${d.actions.slice(0, 3).join(' ')}`); out.sources.push(...d.meta.sources); parts.push(d.name); }
  }
  const item = ITEMS.find((i) => q.includes(i.name.replace(/\s*\(.*\)/, '').split('·')[0]) && has(q, '사용', '쓰는', '어떻게', '방법'));
  if (item) { out.lines.push(`${item.name}: ${item.howTo}${item.caution ? ` 주의: ${item.caution}` : ''}`); out.sources.push(...item.meta.sources); parts.push('사용법'); }
  if (!out.lines.length) {
    out.title = '질문을 이해하지 못했어요';
    out.lines.push('규칙 기반 안내는 물·식량, 배낭 구성, 어린이·어르신·반려동물, 예산, 대피시설, 핵·방사능, 지진·화재·홍수·정전 등 재난 유형, 물품 사용법에 답할 수 있습니다.');
    out.links.push({ label: '생존 준비도 진단', href: '/safe72/diagnosis/' }, { label: '생존 물품 데이터베이스', href: '/safe72/items/' });
    return out;
  }
  out.title = out.urgent ? '긴급 안내가 먼저입니다' : `${parts.join(' · ')} 안내`;
  out.sources = [...new Set(out.sources)].map(srcLine);
  return out;
}
