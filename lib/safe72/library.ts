// 생존 자료실 (명령서 §15): 20 printable documents, written for SAFE72 or built from its own item / disaster data.
// Each one renders to a Korean PDF in the browser (lib/safe72/pdf.ts) and to a print view; nothing is sent to a server.
import { CARRY_BOTTLES, WATER, carryLiters, homeBottles, homeLiters } from './water';
import { DISASTERS } from './disasters';
import { ITEMS, NEED_LABEL, type Item } from './items';
import { NUCLEAR_TOPICS } from './nuclear';
import { meta, type Meta } from './sources';

export type Section = { h: string; items?: string[]; check?: boolean; blanks?: string[]; table?: { head: string[]; rows: string[][] } };
export type Doc = { id: string; no: number; title: string; desc: string; sections: Section[]; meta: Meta };

const listOf = (pred: (i: Item) => boolean) => ITEMS.filter(pred).map((i) => `${i.name}  [${NEED_LABEL[i.need]}]${i.caution ? ` — ${i.caution}` : ''}`);
const dis = (k: string) => DISASTERS.find((d) => d.key === k)!;
const topic = (id: string) => NUCLEAR_TOPICS.find((t) => t.id === id)!;
const blankRows = (n: number, cols: number) => Array.from({ length: n }, () => Array.from({ length: cols }, () => ''));
const fromDisaster = (k: string): Section[] => { const d = dis(k); return [{ h: '이렇게 행동하세요', items: d.actions }, { h: '주의', items: d.cautions }]; };
const water = (days: number) => ({ h: `물 계산 — 가정 비축 1인 1일 ${WATER.homeL} L × ${days}일, 배낭 휴대 1인 1일분 ${WATER.surviveL} L`, table: { head: ['가족 수', '가정 비축용수', '배낭 휴대 식수(1일분)'], rows: [1, 2, 3, 4, 5].map((n) => [`${n}명`, `${homeLiters(n, days)} L (2 L 병 ${homeBottles(n, days)}개)`, `약 ${carryLiters(n)} L (500 mL × ${CARRY_BOTTLES * n}병)`]) } });
const KIT = meta(['ready_kit', 'safekorea_act'], '가정·개인 비상 준비', '가족 상황에 맞게 조정하세요.');

export const DOCS: Doc[] = [
  { id: 'bag-72', no: 1, title: '72시간 생존배낭 체크리스트', desc: '배낭에 넣을 품목', meta: KIT,
    sections: [{ h: '배낭 휴대 품목', check: true, items: listOf((i) => i.where === 'bag' && !i.when && i.need !== 'optional') }, { h: '가족에 따라 추가', check: true, items: listOf((i) => i.where === 'bag' && !!i.when) }] },
  { id: 'self-check', no: 2, title: '개인 생존 준비 점검표', desc: '나 혼자 점검', meta: KIT,
    sections: [{ h: '점검', check: true, items: ['재난문자 수신 켜짐', '가까운 대피시설 2곳 확인', '비상배낭 있음 (6개월 내 점검)', '물 3일분 이상', '보조배터리 충전됨', '복용약 여분', '비상연락 카드 지갑에 있음', '응급처치 교육 이수'] }] },
  { id: 'family-check', no: 3, title: '가족 생존 준비 점검표', desc: '가족과 함께 점검', meta: KIT,
    sections: [{ h: '점검', check: true, items: ['연락 담당자(지역 밖) 정함', '집결 장소 동네 안·밖 정함', '가족별 배낭 준비', '아이 연락처 카드', '어르신 의료정보 카드', '반려동물 대피 준비', '가정 비축 7일분', '연 1회 가족 훈련'] }] },
  { id: 'contacts', no: 4, title: '가족 비상연락망', desc: '빈칸에 적어 냉장고·배낭에', meta: meta(['ready_plan'], '가족 연락', '개인정보이니 보관에 주의하세요.'),
    sections: [{ h: '가족', table: { head: ['이름', '관계', '휴대폰', '직장·학교 연락처'], rows: blankRows(6, 4) } }, { h: '연락 담당자 (재난 지역 밖)', blanks: ['이름', '연락처', '사는 곳'] }, { h: '긴급 번호', items: ['화재·구조·구급 119', '경찰 112', '정부 민원 안내 110'] }] },
  { id: 'evac-plan', no: 5, title: '가족 비상대피계획표', desc: '대피 장소와 경로', meta: meta(['ready_plan', 'safekorea_shelter'], '대피 계획', ''),
    sections: [{ h: '대피 장소', blanks: ['집 안 실내 대피 장소', '가까운 대피시설 1', '가까운 대피시설 2', '집결 장소 (동네 안)', '집결 장소 (동네 밖)'] }, { h: '역할', table: { head: ['이름', '맡을 일 (배낭·약·반려동물·연락)'], rows: blankRows(5, 2) } }, { h: '점검', check: true, items: ['대피 경로 걸어 보기', '가스·전기·수도 차단 위치 확인'] }] },
  { id: 'nuclear-first', no: 6, title: '핵재난 초기 행동요령', desc: '들어가고, 머물고, 듣기', meta: topic('first').meta, sections: [{ h: '초기 행동', items: topic('first').body }, { h: '실내 대피', items: topic('shelter').body }] },
  { id: 'decon', no: 7, title: '방사성 오염 저감 행동요령', desc: '실내에 들어온 뒤', meta: topic('decon').meta, sections: [{ h: '순서', items: topic('decon').body }] },
  { id: 'quake', no: 8, title: '지진 행동요령', desc: '', meta: dis('quake').meta, sections: fromDisaster('quake') },
  { id: 'fire', no: 9, title: '화재 대피 체크리스트', desc: '', meta: dis('fire').meta, sections: [...fromDisaster('fire'), { h: '평소 점검', check: true, items: ['소화기 위치·압력', '비상구·계단 확인', '연기 감지기 작동'] }] },
  { id: 'flood', no: 10, title: '침수 및 홍수 행동요령', desc: '', meta: dis('flood').meta, sections: fromDisaster('flood') },
  { id: 'blackout', no: 11, title: '정전 대비 체크리스트', desc: '', meta: dis('blackout').meta, sections: [...fromDisaster('blackout'), { h: '준비물', check: true, items: listOf((i) => i.category === 'power') }] },
  { id: 'water-cut', no: 12, title: '단수 대비 체크리스트', desc: '', meta: dis('supply').meta, sections: [water(3), { h: '준비물', check: true, items: listOf((i) => ['water', 'hygiene'].includes(i.category)) }] },
  { id: 'food-7', no: 13, title: '7일 비상식량 준비표', desc: '', meta: KIT, sections: [water(7), { h: '식량 기록', table: { head: ['품목', '수량', '유통기한', '보관 위치'], rows: blankRows(10, 4) } }] },
  { id: 'stock-14', no: 14, title: '14일 가정 비축 계획표', desc: '', meta: KIT, sections: [water(14), { h: '비축 품목', check: true, items: listOf((i) => i.category === 'stock' || i.where === 'home') }] },
  { id: 'stock-30', no: 15, title: '30일 장기 비축 계획표', desc: '', meta: KIT, sections: [water(30), { h: '월간 순환 계획', table: { head: ['주차', '먹을 것 (오래된 것부터)', '새로 채울 것'], rows: blankRows(4, 3) } }] },
  { id: 'kids', no: 16, title: '어린이 비상용품 목록', desc: '', meta: meta(['ready_kids', 'ready_kit'], '어린이', ''), sections: [{ h: '목록', check: true, items: listOf((i) => i.category === 'kids' || i.when === 'child' || i.when === 'infant') }] },
  { id: 'seniors', no: 17, title: '고령자 비상용품 목록', desc: '', meta: meta(['ready_seniors'], '고령자', ''), sections: [{ h: '목록', check: true, items: listOf((i) => i.category === 'seniors') }, { h: '의료정보', blanks: ['복용약 (이름·용량)', '지병', '병원·주치의 연락처', '보조기구'] }] },
  { id: 'pets', no: 18, title: '반려동물 대피 준비표', desc: '', meta: meta(['ready_pets'], '반려동물', '대피소마다 반려동물 수용 여부가 다릅니다.'), sections: [{ h: '목록', check: true, items: listOf((i) => i.category === 'pets') }, { h: '정보', blanks: ['이름·종·특징', '등록번호', '동물병원 연락처', '동반 가능한 대피 장소'] }] },
  { id: 'car', no: 19, title: '차량 비상용품 목록', desc: '', meta: dis('vehicle').meta, sections: [{ h: '목록', check: true, items: listOf((i) => i.category === 'car') }, ...fromDisaster('vehicle')] },
  { id: 'expiry', no: 20, title: '비상 물품 유효기간 관리표', desc: '', meta: KIT, sections: [{ h: '기록', table: { head: ['품목', '수량', '유효기간', '점검일', '교체일'], rows: blankRows(14, 5) } }] },
];
