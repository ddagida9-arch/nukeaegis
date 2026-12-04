// SAFE72 생존 물품 데이터베이스 (명령서 §10). Structure holds up to 300 items; this release ships the items that can be
// backed by an official kit list (Ready.gov "Build A Kit" and its sub-pages, 행정안전부 국민행동요령).
// - weightG: a typical single-unit weight in grams, an approximation for planning (실제 제품마다 다름). null = varies too much.
// - price: null on purpose. No price is invented; operators register prices in the admin, users may type their own.
// - photo / buyUrl: null until an operator registers a real photo and an official seller.
import { meta, type Meta } from './sources';

export type DisasterKey = 'nuclear' | 'war' | 'quake' | 'fire' | 'flood' | 'blackout' | 'supply' | 'weather' | 'pandemic' | 'vehicle';
export type Where = 'bag' | 'home' | 'both' | 'car';
export type Need = 'must' | 'recommended' | 'optional';
/** person: per household member · personDay: per member per day · household: per household · pet / child / senior / infant: per such member */
export type Per = 'person' | 'personDay' | 'household' | 'pet' | 'child' | 'senior' | 'infant' | 'adult';
export type Qty = { per: Per; n: number; unit: string };

export type Category = { key: string; name: string; desc: string };
export const CATEGORIES: Category[] = [
  { key: 'water', name: '식수 및 정수', desc: '마실 물과 정수·보관 용기' },
  { key: 'food', name: '비상식량', desc: '조리 없이 먹을 수 있고 오래 두는 음식' },
  { key: 'aid', name: '응급처치', desc: '구급용품과 상비약' },
  { key: 'hygiene', name: '개인위생', desc: '물 없이 쓰는 위생용품과 오물 처리' },
  { key: 'breath', name: '호흡기 보호', desc: '먼지·연기·감염병 대비 마스크' },
  { key: 'decon', name: '방사성 오염 저감', desc: '오염된 옷·물건을 분리하고 몸을 씻는 데 쓰는 물품' },
  { key: 'power', name: '조명 및 전력', desc: '손전등·건전지·보조배터리' },
  { key: 'comm', name: '통신 및 구조 신호', desc: '라디오·호루라기·연락처' },
  { key: 'warmth', name: '체온 유지', desc: '보온 담요·방한 용품' },
  { key: 'camp', name: '비상 숙영', desc: '잠자리·가림막' },
  { key: 'wear', name: '의류 및 보호장비', desc: '갈아입을 옷·신발·장갑' },
  { key: 'tools', name: '생활 비상도구', desc: '멀티툴·테이프·밸브 잠금 공구' },
  { key: 'docs', name: '비상문서 및 현금', desc: '신분증 사본·현금·연락처 카드' },
  { key: 'kids', name: '어린이용 비상 물품', desc: '분유·기저귀·놀이용품' },
  { key: 'seniors', name: '고령자용 비상 물품', desc: '복용약·보조기구·의료정보' },
  { key: 'pets', name: '반려동물용 비상 물품', desc: '사료·물·이동장·서류' },
  { key: 'car', name: '차량용 비상 물품', desc: '점프 케이블·안전삼각대·방한 용품' },
  { key: 'stock', name: '가정용 장기 비축 물품', desc: '7·14·30일 가정 비축' },
];

export type Item = {
  id: string; name: string; category: string; func: string; howTo: string; qty: Qty; weightG: number | null;
  price: number | null; shelfLife: string; storage: string; caution: string; need: Need; disasters: DisasterKey[];
  where: Where; buyUrl: string | null; photo: string | null; meta: Meta;
  /** shown only when the household has such a member */
  when?: 'child' | 'infant' | 'senior' | 'pet' | 'meds' | 'mobility' | 'car';
};

const ALL: DisasterKey[] = ['nuclear', 'war', 'quake', 'fire', 'flood', 'blackout', 'supply', 'weather', 'pandemic', 'vehicle'];
const SHELTER_IN: DisasterKey[] = ['nuclear', 'war', 'quake', 'blackout', 'supply', 'weather', 'pandemic'];
const KIT = meta(['ready_kit', 'safekorea_act'], '가정·개인 비상 준비(일반)', '제품별 사용설명서와 표시 사항을 우선하세요. 중량은 일반 제품 기준 근사치입니다.');
const NUC = meta(['ready', 'fema2022', 'cdc2024', 'mois_video'], '핵·방사능 비상 시 실내 대피와 오염 저감', '방사선을 막아 주는 장비가 아닙니다. 건물 안 대피와 공식 안내가 우선입니다.');

type Row = [id: string, name: string, cat: string, func: string, howTo: string, qty: Qty, weightG: number | null, shelf: string, storage: string,
  caution: string, need: Need, disasters: DisasterKey[], where: Where, when?: Item['when'], m?: Meta];

const q = (per: Per, n: number, unit: string): Qty => ({ per, n, unit });

const ROWS: Row[] = [
  // 식수 및 정수
  ['water-bottle', '생수 (500 mL 병, 개인 휴대용)', 'water', '배낭에 넣어 대피 중 마실 1일분 생존 식수', '1인 1일 생존 음용량 약 3 L(500 mL × 6병)를 넣고, 마시는 양을 나누어 조절합니다.', q('person', 6, '병'), 520, '제품 표시 유통기한', '직사광선을 피해 서늘한 곳', '배낭에는 1일분(약 3 kg)만 넣고 나머지는 가정 비축용수로 둡니다. 72시간분 12 L를 모두 메면 물만 약 12 kg입니다.', 'must', ALL, 'bag'],
  ['water-stock', '생수 (2 L 병, 가정 비축)', 'water', '가정 비축 식수와 간단한 위생용', '1인 1일 4 L(Ready.gov 1갤런 ≈ 3.8 L를 올림) × 일수만큼 준비합니다. 72시간이면 1인 12 L(2 L 병 6개).', q('personDay', 2, '병'), 2050, '제품 표시 유통기한', '바닥에서 띄워 서늘한 곳, 화학제품과 떨어뜨려', '유통기한이 지나기 전에 먹고 새로 채웁니다(선입선출).', 'must', ALL, 'home'],
  ['water-filter', '휴대용 정수 필터', 'water', '물이 부족할 때 맑은 물을 걸러 마시기', '제품 설명서의 처리 용량과 사용법을 그대로 따릅니다.', q('household', 1, '개'), 100, '제품 표시 처리 용량', '건조한 곳', '방사성 물질·화학물질은 일반 정수 필터로 제거된다고 가정하지 마세요. 공식 안내를 따르세요.', 'recommended', ['quake', 'flood', 'supply', 'war'], 'both'],
  ['water-tablet', '정수 알약 (소독용)', 'water', '오염 우려가 있는 물 소독', '제품에 적힌 물 양과 대기 시간을 지킵니다.', q('household', 1, '통'), 30, '제품 표시 유효기간', '서늘하고 건조한 곳, 어린이 손 닿지 않게', '방사성 물질은 제거하지 못합니다.', 'optional', ['quake', 'flood', 'supply'], 'both'],
  ['water-jerrycan', '접이식 물통 (10 L)', 'water', '급수차·대피소에서 물 받아 오기', '쓰기 전에 깨끗이 씻고, 물은 뚜껑을 닫아 보관합니다.', q('household', 1, '개'), 250, '해당 없음', '접어서 보관', '물을 채우면 10 kg이 넘습니다. 들 수 있는 만큼만 채우세요.', 'recommended', ['quake', 'flood', 'supply', 'blackout'], 'home'],
  ['cup', '접이식 컵', 'water', '물 마시기·나누기', '개인별로 하나씩 씁니다.', q('person', 1, '개'), 50, '해당 없음', '배낭 안', '', 'optional', ALL, 'bag'],
  // 비상식량
  ['food-bar', '에너지바·건빵', 'food', '조리·물 없이 먹는 휴대용 열량 보충', '하루 세 번 나누어 먹습니다. 배낭에는 최대 3일분만 넣습니다.', q('personDay', 3, '개'), 60, '제품 표시 유통기한', '서늘하고 건조한 곳', '알레르기 성분 표시를 확인하세요. 짠 제품은 갈증을 늘리므로 피합니다.', 'must', ALL, 'bag'],
  ['food-ready', '즉석밥·즉석국 (데우지 않아도 먹을 수 있는 것)', 'food', '가정 비축 주식', '가능하면 데워 먹고, 불을 쓸 수 없으면 그대로 먹을 수 있는지 표시를 확인합니다.', q('personDay', 2, '개'), 230, '제품 표시 유통기한', '서늘한 곳', '', 'must', SHELTER_IN, 'home'],
  ['food-can', '통조림 (참치·과일·콩 등)', 'food', '단백질·과일 보충', '수동 캔 따개를 함께 준비합니다.', q('personDay', 1, '캔'), 200, '제품 표시 유통기한 (보통 길지만 확인)', '서늘하고 건조한 곳', '부풀거나 녹슨 캔은 먹지 마세요.', 'recommended', SHELTER_IN, 'home'],
  ['food-pouch', '레토르트 파우치 식품', 'food', '가볍게 휴대하는 주식', '뜯어 바로 먹거나 데웁니다.', q('person', 2, '개'), 200, '제품 표시 유통기한', '서늘한 곳', '', 'recommended', ALL, 'bag'],
  ['food-sweet', '사탕·초콜릿', 'food', '빠른 당 보충, 스트레스 완화', '조금씩 나누어 먹습니다.', q('person', 1, '봉'), 100, '제품 표시 유통기한', '더운 곳 피하기', '', 'optional', ALL, 'bag'],
  ['can-opener', '수동 캔 따개', 'food', '전기 없이 통조림 열기', '캔과 함께 보관합니다.', q('household', 1, '개'), 60, '해당 없음', '통조림 옆', '', 'recommended', SHELTER_IN, 'both'],
  ['utensil', '수저·다회용 식기', 'food', '식사 도구', '개인별 한 벌.', q('person', 1, '벌'), 60, '해당 없음', '배낭 안', '', 'recommended', ALL, 'bag'],
  ['stove', '휴대용 버너·부탄가스', 'food', '가정에서 음식 데우기', '환기가 잘 되는 곳에서만 씁니다.', q('household', 1, '세트'), 1500, '가스 용기 표시 사용기한', '직사광선·고온 피해서', '밀폐된 실내 사용 금지(일산화탄소). 실내 대피 중에는 쓰지 마세요.', 'optional', ['quake', 'blackout', 'supply'], 'home'],
  // 응급처치
  ['firstaid', '구급상자 (기본 세트)', 'aid', '상처 소독·지혈·고정', '반창고·거즈·붕대·소독제·가위가 들었는지 확인하고 사용법을 익힙니다.', q('household', 1, '세트'), 400, '구성품별 유효기간', '서늘하고 건조한 곳', '응급처치 교육을 받아 두면 훨씬 쓸모가 있습니다.', 'must', ALL, 'both'],
  ['bandage', '압박붕대·삼각건', 'aid', '지혈·골절 부위 고정', '교육 받은 방법대로 씁니다.', q('household', 2, '개'), 60, '해당 없음', '구급상자 안', '', 'recommended', ALL, 'bag'],
  ['meds-common', '상비약 (해열진통제·소화제 등)', 'aid', '가벼운 증상 대처', '포장과 설명서를 함께 보관하고 복용법을 지킵니다.', q('household', 1, '세트'), 100, '약 포장 표시 유효기간', '서늘하고 건조한 곳', '어린이·임신부·복용약이 있는 사람은 의사·약사와 상의하세요.', 'recommended', ALL, 'both'],
  ['meds-rx', '복용 중인 약 (처방약) · 처방전 사본', 'aid', '지병 관리', '최소 며칠분을 따로 챙기고, 처방전 사본을 방수 봉투에 넣습니다.', q('person', 1, '세트'), 100, '약 포장 표시 유효기간', '배낭 안 방수 봉투', '임의로 끊거나 양을 바꾸지 마세요.', 'must', ALL, 'bag', 'meds'],
  ['gloves-med', '일회용 위생장갑', 'aid', '상처 처치·오염물 만질 때 손 보호', '한 번 쓰고 버립니다.', q('household', 10, '켤레'), 5, '제품 표시', '건조한 곳', '', 'recommended', ALL, 'bag'],
  ['thermometer', '체온계', 'aid', '발열 확인', '배터리를 확인합니다.', q('household', 1, '개'), 50, '배터리 점검', '케이스에', '', 'optional', ['pandemic', 'weather'], 'home'],
  // 개인위생
  ['wipes', '물티슈', 'hygiene', '물이 없을 때 손·몸 닦기', '오염된 손을 닦고 비닐에 버립니다.', q('person', 1, '팩'), 300, '제품 표시', '밀봉', '방사성 오염 제거는 비누와 물 샤워가 우선입니다.', 'must', ALL, 'bag'],
  ['tissue', '휴지·물에 녹는 화장지', 'hygiene', '위생', '', q('person', 1, '롤'), 100, '해당 없음', '방수 봉투', '', 'recommended', ALL, 'bag'],
  ['trash-bag', '비닐봉지·쓰레기봉투·묶는 끈', 'hygiene', '쓰레기·오물·오염된 옷 분리', '오염된 겉옷은 봉투에 넣어 묶고 사람과 떨어진 곳에 둡니다.', q('household', 10, '장'), 20, '해당 없음', '접어서', '', 'must', ALL, 'both'],
  ['toilet', '간이 화장실 (응고제·봉투)', 'hygiene', '단수·실내 대피 중 용변 처리', '변기나 통에 봉투를 씌우고 응고제를 넣은 뒤 묶어 둡니다.', q('personDay', 1, '회분×5'), 50, '제품 표시', '건조한 곳', '', 'recommended', SHELTER_IN, 'home'],
  ['soap', '비누·세정제', 'hygiene', '손 씻기·오염 제거', '방사성 물질은 비누와 물로 씻어 냅니다. 손 소독제로는 지워지지 않습니다.', q('household', 1, '개'), 100, '해당 없음', '비닐 봉투', '', 'must', ALL, 'both'],
  ['toothbrush', '칫솔·치약', 'hygiene', '구강 위생', '', q('person', 1, '세트'), 40, '해당 없음', '파우치', '', 'recommended', ALL, 'bag'],
  ['sanitary', '생리용품', 'hygiene', '위생', '필요한 가족 수만큼.', q('person', 1, '팩'), 150, '해당 없음', '방수 봉투', '', 'recommended', ALL, 'bag'],
  ['towel', '수건 (빨리 마르는 것)', 'hygiene', '몸 닦기·보온', '', q('person', 1, '장'), 150, '해당 없음', '', '', 'optional', ALL, 'bag'],
  // 호흡기 보호
  ['mask-kf94', '보건용 마스크 (KF94 등)', 'breath', '먼지·연기·감염병 비말 줄이기', '코와 입을 완전히 덮고 밀착시킵니다.', q('personDay', 1, '장'), 5, '제품 표시', '밀봉 포장', '방사선(감마선)을 막지 못합니다. 산소가 부족한 곳·유독가스 속에서는 소용이 없습니다.', 'must', ['nuclear', 'war', 'fire', 'quake', 'pandemic'], 'bag'],
  ['mask-kids', '어린이용 보건 마스크', 'breath', '어린이 얼굴 크기에 맞는 마스크', '얼굴에 맞는 크기를 고릅니다.', q('child', 3, '장'), 5, '제품 표시', '밀봉 포장', '영아에게는 마스크를 씌우지 마세요.', 'recommended', ['fire', 'pandemic', 'nuclear'], 'bag', 'child'],
  ['goggles', '보안경', 'breath', '먼지·파편으로부터 눈 보호', '', q('person', 1, '개'), 50, '해당 없음', '케이스', '', 'optional', ['quake', 'fire', 'war'], 'bag'],
  // 방사성 오염 저감
  ['poncho', '일회용 우의 (비닐)', 'decon', '실내로 들어가기 전까지 옷·피부에 먼지가 닿는 것을 줄이기', '건물에 들어가면 바로 벗어서 봉투에 넣어 묶습니다.', q('person', 2, '벌'), 80, '해당 없음', '접어서', '방사선을 막아 주지 않습니다. 이동하지 말고 가장 가까운 건물로 들어가는 것이 우선입니다.', 'recommended', ['nuclear', 'war', 'weather'], 'bag', undefined, NUC],
  ['decon-bag', '오염 의류 밀봉 봉투 (두꺼운 지퍼백·비닐)', 'decon', '벗은 겉옷·신발을 따로 담아 사람과 떨어진 곳에 두기', '겉옷을 조심히 벗어(머리 위로 털지 않기) 넣고 입구를 묶습니다.', q('person', 2, '장'), 30, '해당 없음', '접어서', '', 'recommended', ['nuclear'], 'bag', undefined, NUC],
  ['plastic-sheet', '비닐 시트·덕트 테이프', 'decon', '실내 대피 시 창문·환기구 틈 막기', '창문·문·환기구를 닫고 틈을 테이프로 막습니다.', q('household', 1, '세트'), 600, '해당 없음', '가정', '숨이 막히지 않도록 오래 완전히 밀폐하지 말고 공식 안내를 따르세요.', 'recommended', ['nuclear', 'war', 'fire'], 'home', undefined, NUC],
  ['shower-kit', '세정용 물·비누 (물 없을 때 젖은 천)', 'decon', '실내에 들어온 뒤 몸 씻기', '따뜻한 물과 비누로 샤워합니다(눈·입에 물 들어가지 않게). 컨디셔너는 쓰지 않습니다.', q('household', 1, '세트'), null, '해당 없음', '가정', '피부를 세게 문지르거나 상처를 내지 마세요.', 'recommended', ['nuclear'], 'home', undefined, NUC],
  ['dosimeter', '개인용 방사선 측정기', 'decon', '주변 방사선량 참고', '제품 설명서와 교정 상태를 확인합니다. 측정값보다 공식 발표를 우선합니다.', q('household', 1, '대'), 150, '배터리·교정 주기', '건조한 곳', '저가 제품은 정확하지 않을 수 있습니다. 측정기가 있어도 공식 안내 없이 밖으로 나가지 마세요.', 'optional', ['nuclear'], 'home', undefined, NUC],
  // 조명 및 전력
  ['flashlight', 'LED 손전등', 'power', '어둠 속 이동·작업', '건전지를 빼서 따로 보관하면 누액을 막을 수 있습니다.', q('adult', 1, '개'), 150, '배터리 점검 (6개월마다 권장)', '침대 옆·배낭', '촛불은 화재 위험이 있어 피합니다.', 'must', ALL, 'bag'],
  ['headlamp', '헤드랜턴', 'power', '두 손을 쓰며 이동', '', q('adult', 1, '개'), 90, '배터리 점검', '배낭', '', 'recommended', ALL, 'bag'],
  ['batteries', '예비 건전지 (AA·AAA 등 기기 규격)', 'power', '손전등·라디오 전원', '기기 규격을 확인하고 넉넉히.', q('household', 8, '개'), 25, '포장 표시 사용권장기한', '서늘한 곳', '', 'must', ALL, 'both'],
  ['powerbank', '보조배터리', 'power', '휴대폰 충전', '평소 완전히 충전해 두고 몇 달마다 확인합니다.', q('adult', 1, '개'), 250, '충전 상태 점검 (3개월마다 권장)', '상온', '항공·고온 보관 주의. 부풀면 사용 중지.', 'must', ALL, 'bag'],
  ['cable', '충전 케이블', 'power', '휴대폰·기기 충전', '가족 휴대폰 규격에 맞게.', q('adult', 1, '개'), 40, '해당 없음', '배낭', '', 'must', ALL, 'bag'],
  ['lantern', 'LED 랜턴 (실내용)', 'power', '실내 대피 중 공간 조명', '', q('household', 1, '개'), 300, '배터리 점검', '가정', '', 'recommended', SHELTER_IN, 'home'],
  ['solar', '소형 태양광 충전기', 'power', '장기 정전 시 충전', '창가나 야외에서 충전합니다.', q('household', 1, '개'), 400, '해당 없음', '가정', '핵·방사능 상황에서는 실내 대피가 우선이므로 밖에 나가 쓰지 마세요.', 'optional', ['blackout', 'supply'], 'home'],
  // 통신 및 구조 신호
  ['radio', '휴대용 라디오 (건전지·수동식)', 'comm', '전기·통신이 끊겨도 정부 안내 방송 청취', '평소 지역 방송 주파수를 확인해 둡니다.', q('household', 1, '대'), 300, '배터리 점검', '배낭', '', 'must', ALL, 'both'],
  ['whistle', '호루라기', 'comm', '갇혔을 때 구조 요청', '소리 지르기보다 힘이 덜 듭니다.', q('person', 1, '개'), 15, '해당 없음', '배낭 어깨끈', '', 'must', ALL, 'bag'],
  ['contact-card', '비상연락 카드 (종이)', 'comm', '휴대폰이 꺼져도 가족 연락처 확인', 'MY SAFE72나 가족 대비 계획에서 인쇄합니다.', q('person', 1, '장'), 5, '정보 바뀌면 갱신', '지갑·배낭', '', 'must', ALL, 'bag'],
  ['marker', '유성 매직·메모지', 'comm', '메모 남기기·표시', '', q('household', 1, '세트'), 50, '해당 없음', '', '', 'optional', ALL, 'bag'],
  ['reflect', '반사 띠·야광 스틱', 'comm', '어둠 속 위치 표시', '', q('person', 1, '개'), 20, '야광 스틱 사용기한', '', '', 'optional', ['quake', 'vehicle', 'blackout'], 'bag'],
  // 체온 유지
  ['emergency-blanket', '은박 보온 담요', 'warmth', '체온 저하 방지', '몸을 감싸 체온을 지킵니다.', q('person', 1, '장'), 60, '해당 없음', '접어서', '', 'must', ALL, 'bag'],
  ['blanket', '담요', 'warmth', '보온·잠자리', '', q('person', 1, '장'), 800, '해당 없음', '가정', '', 'recommended', SHELTER_IN, 'home'],
  ['hand-warmer', '핫팩', 'warmth', '추위 대비', '피부에 직접 오래 대지 마세요(저온 화상).', q('personDay', 2, '개'), 50, '제품 표시', '건조한 곳', '', 'recommended', ['weather', 'blackout', 'vehicle'], 'both'],
  ['hat-gloves', '방한 모자·장갑', 'warmth', '체온 유지', '', q('person', 1, '세트'), 150, '해당 없음', '', '', 'recommended', ['weather', 'blackout', 'vehicle'], 'bag'],
  ['cooling', '쿨타월·부채', 'warmth', '폭염 시 체온 낮추기', '그늘에서 물을 자주 마시며 씁니다.', q('person', 1, '개'), 80, '해당 없음', '', '', 'optional', ['weather', 'blackout'], 'bag'],
  // 비상 숙영
  ['sleeping-mat', '접이식 매트', 'camp', '대피소 바닥 냉기·딱딱함 줄이기', '', q('person', 1, '개'), 400, '해당 없음', '', '부피가 큽니다. 가정에 두고 차량 이동 시 가져갑니다.', 'optional', ['quake', 'war', 'flood'], 'home'],
  ['tarp', '방수포·가림막', 'camp', '비 가림·사생활 가림', '', q('household', 1, '장'), 500, '해당 없음', '', '', 'optional', ['quake', 'flood'], 'home'],
  ['earplug', '귀마개·안대', 'camp', '대피소 수면', '', q('person', 1, '세트'), 10, '해당 없음', '', '', 'optional', ['quake', 'war', 'flood'], 'bag'],
  // 의류 및 보호장비
  ['clothes', '갈아입을 옷 (속옷·양말 포함)', 'wear', '젖거나 오염된 옷 갈아입기', '압축 봉투에 넣으면 부피가 줄어듭니다.', q('person', 1, '벌'), 600, '계절마다 교체', '방수 봉투', '', 'must', ALL, 'bag'],
  ['shoes', '튼튼한 신발', 'wear', '깨진 유리·잔해 위 이동', '침대 근처에 두면 지진 후 바로 신을 수 있습니다.', q('person', 1, '켤레'), null, '해당 없음', '현관·침대 옆', '', 'must', ['quake', 'fire', 'war', 'flood'], 'home'],
  ['work-gloves', '작업용 장갑', 'wear', '잔해·유리 만질 때 손 보호', '', q('adult', 1, '켤레'), 100, '해당 없음', '배낭', '', 'recommended', ['quake', 'fire', 'war', 'flood'], 'bag'],
  ['raincoat', '우의 (재사용)', 'wear', '비·바람 막기', '', q('person', 1, '벌'), 300, '해당 없음', '', '', 'recommended', ['flood', 'weather'], 'bag'],
  ['helmet', '안전모·두건', 'wear', '떨어지는 물체로부터 머리 보호', '', q('person', 1, '개'), 400, '해당 없음', '', '', 'optional', ['quake', 'war'], 'home'],
  // 생활 비상도구
  ['multitool', '멀티툴 (칼·가위·드라이버)', 'tools', '여러 작업', '', q('household', 1, '개'), 200, '해당 없음', '', '날붙이는 어린이 손 닿지 않게.', 'recommended', ALL, 'bag'],
  ['wrench', '렌치·플라이어', 'tools', '가스·수도 밸브 잠그기', '평소 밸브 위치를 확인해 둡니다.', q('household', 1, '개'), 300, '해당 없음', '밸브 근처', '가스는 잠그면 공급자가 다시 열어 줘야 할 수 있습니다.', 'recommended', ['quake', 'fire', 'flood'], 'home'],
  ['duct-tape', '덕트 테이프', 'tools', '수리·고정·틈 막기', '', q('household', 1, '개'), 200, '해당 없음', '', '', 'recommended', ALL, 'both'],
  ['rope', '로프·노끈', 'tools', '묶기·고정', '', q('household', 1, '개'), 150, '해당 없음', '', '', 'optional', ALL, 'bag'],
  ['lighter', '라이터·방수 성냥', 'tools', '불 붙이기', '', q('household', 1, '개'), 20, '해당 없음', '방수 봉투', '실내 대피 중·가스 누출 의심 시 쓰지 마세요.', 'optional', ['blackout', 'supply'], 'both'],
  ['fire-ext', '소화기', 'tools', '초기 화재 진압', '사용법(안전핀→노즐→손잡이)을 익히고 압력계를 점검합니다.', q('household', 1, '개'), 3500, '제품 표시 점검·교체 시기', '현관·주방 근처', '불이 커지면 즉시 대피하고 119에 신고하세요.', 'recommended', ['fire', 'quake'], 'home'],
  // 비상문서 및 현금
  ['docs', '신분증·가족관계·보험 서류 사본', 'docs', '신원 확인·보상 청구', '방수 봉투에 넣고, 휴대폰에도 사진을 저장합니다.', q('household', 1, '세트'), 50, '정보 바뀌면 갱신', '방수 봉투', '개인정보 유출에 주의해 보관하세요.', 'must', ALL, 'bag'],
  ['cash', '현금 (소액권)', 'docs', '카드·간편결제가 안 될 때', '', q('household', 1, '봉투'), 20, '해당 없음', '방수 봉투', '', 'must', ALL, 'bag'],
  ['map', '종이 지도 (집결 장소·대피시설 표시)', 'docs', '휴대폰 없이 길 찾기', '가족 집결 장소와 가까운 대피시설을 표시해 둡니다.', q('household', 1, '장'), 50, '대피시설 변경 시 갱신', '배낭', '', 'recommended', ALL, 'bag'],
  ['keys', '여분 열쇠 (집·차)', 'docs', '열쇠 분실 대비', '', q('household', 1, '세트'), 30, '해당 없음', '', '', 'optional', ALL, 'bag'],
  // 어린이
  ['formula', '분유·젖병', 'kids', '영유아 식사', '물과 함께 준비합니다.', q('infant', 3, '일분'), 900, '제품 표시', '서늘한 곳', '', 'must', ALL, 'bag', 'infant'],
  ['diapers', '기저귀', 'kids', '영유아 위생', '', q('infant', 15, '개'), 35, '해당 없음', '', '', 'must', ALL, 'bag', 'infant'],
  ['kid-snack', '어린이 간식·음료', 'kids', '아이가 먹을 수 있는 음식', '아이가 평소 먹는 것으로 준비합니다.', q('child', 3, '개'), 100, '제품 표시', '', '', 'recommended', ALL, 'bag', 'child'],
  ['kid-toy', '작은 장난감·책', 'kids', '불안 완화', '', q('child', 1, '개'), 150, '해당 없음', '', '', 'optional', ALL, 'bag', 'child'],
  ['kid-id', '아이 연락처 카드 (이름·보호자 연락처)', 'kids', '헤어졌을 때 보호자 찾기', '아이 옷·가방에 넣어 둡니다.', q('child', 1, '장'), 5, '정보 바뀌면 갱신', '', '', 'must', ALL, 'bag', 'child'],
  // 고령자
  ['senior-meds', '복용약 목록·의료정보 카드', 'seniors', '의료진에게 복용약·지병 알리기', '약 이름·용량·병원 연락처를 적습니다.', q('senior', 1, '장'), 5, '처방 바뀌면 갱신', '지갑·배낭', '', 'must', ALL, 'bag', 'senior'],
  ['senior-aid', '보청기 배터리·여분 안경', 'seniors', '보조기구 유지', '', q('senior', 1, '세트'), 50, '배터리 점검', '', '', 'recommended', ALL, 'bag', 'senior'],
  ['mobility-aid', '보행 보조기구·예비 부품', 'seniors', '이동 보조', '', q('household', 1, '세트'), null, '해당 없음', '', '', 'recommended', ALL, 'home', 'mobility'],
  ['senior-pad', '성인용 위생 패드', 'seniors', '위생', '', q('senior', 6, '개'), 40, '해당 없음', '', '', 'optional', ALL, 'bag', 'senior'],
  // 반려동물
  ['pet-food', '반려동물 사료', 'pets', '반려동물 식사', '평소 먹는 사료로 며칠분.', q('pet', 3, '일분'), 300, '제품 표시', '밀폐 용기', '', 'must', ALL, 'bag', 'pet'],
  ['pet-water', '반려동물 물·그릇', 'pets', '반려동물 식수', '', q('pet', 1, 'L'), 1050, '해당 없음', '', '', 'must', ALL, 'bag', 'pet'],
  ['pet-carrier', '이동장·목줄', 'pets', '안전한 이동', '대피소마다 반려동물 수용 여부가 다르니 미리 확인하세요.', q('pet', 1, '개'), null, '해당 없음', '', '', 'must', ALL, 'home', 'pet'],
  ['pet-docs', '반려동물 등록·접종 기록 사본·사진', 'pets', '잃어버렸을 때 찾기', '', q('pet', 1, '세트'), 10, '해당 없음', '방수 봉투', '', 'recommended', ALL, 'bag', 'pet'],
  // 차량
  ['car-triangle', '안전삼각대·불꽃 신호기', 'car', '고장·사고 시 후방 경고', '', q('household', 1, '개'), 800, '해당 없음', '트렁크', '고속도로에서는 차량 밖 안전한 곳으로 먼저 대피하세요.', 'recommended', ['vehicle'], 'car', 'car'],
  ['car-jumper', '점프 케이블', 'car', '방전 시 시동', '', q('household', 1, '개'), 1000, '해당 없음', '트렁크', '', 'recommended', ['vehicle'], 'car', 'car'],
  ['car-scraper', '성에 제거기·모래(미끄럼 방지)', 'car', '겨울철 고립 대비', '', q('household', 1, '세트'), 500, '해당 없음', '트렁크', '', 'optional', ['vehicle', 'weather'], 'car', 'car'],
  ['car-charger', '차량용 휴대폰 충전기', 'car', '차 안에서 충전', '', q('household', 1, '개'), 50, '해당 없음', '차량', '', 'recommended', ['vehicle'], 'car', 'car'],
  ['car-blanket', '차량용 담요·물·간식', 'car', '차량 고립 시 체온·열량 유지', '', q('household', 1, '세트'), 2000, '물·간식 유통기한', '트렁크', '고립 시 배기구가 눈에 막히지 않게 하고, 엔진을 켤 때는 환기에 주의하세요.', 'recommended', ['vehicle', 'weather'], 'car', 'car'],
  // 가정 장기 비축
  ['stock-rice', '쌀·곡물', 'stock', '장기 비축 주식', '평소 먹으면서 채워 넣습니다(순환 비축).', q('personDay', 0.3, 'kg'), 1000, '보관 상태 확인', '밀폐·서늘한 곳', '조리에 물과 연료가 필요합니다.', 'optional', ['supply', 'war'], 'home'],
  ['stock-water', '생수 (2 L 박스, 장기 비축)', 'stock', '7·14·30일 가정 비축 식수', '1인 1일 4 L를 기준으로 기간만큼 늘립니다. 단수가 길어지면 생활용수(씻기·화장실)도 따로 필요합니다.', q('personDay', 2, '병'), 2050, '제품 표시 유통기한', '바닥에서 띄워 서늘한 곳', '', 'recommended', ['supply', 'war', 'quake'], 'home'],
  ['stock-fuel', '부탄가스 여분', 'stock', '조리 연료', '', q('household', 4, '개'), 300, '용기 표시 사용기한', '서늘하고 환기되는 곳', '화기·고온 근처 금지.', 'optional', ['supply', 'blackout'], 'home'],
  ['stock-hygiene', '생활용품 여분 (휴지·세제·생리용품)', 'stock', '장기 생활', '', q('household', 1, '세트'), null, '해당 없음', '', '', 'optional', ['supply', 'pandemic'], 'home'],
  ['stock-meds', '상비약·처방약 여분', 'stock', '약국 이용이 어려울 때', '처방약 여분은 의사와 상의합니다.', q('household', 1, '세트'), null, '약 포장 표시 유효기간', '', '', 'recommended', ['supply', 'pandemic', 'war'], 'home'],
];

export const ITEMS: Item[] = ROWS.map(([id, name, category, func, howTo, qty, weightG, shelfLife, storage, caution, need, disasters, where, when, m]) => ({
  id, name, category, func, howTo, qty, weightG, price: null, shelfLife, storage, caution, need, disasters, where, buyUrl: null, photo: null, meta: m ?? KIT, ...(when ? { when } : {}),
}));

export const ITEM_CAPACITY = 300;
export const itemById = (id: string) => ITEMS.find((i) => i.id === id);
export const catName = (k: string) => CATEGORIES.find((c) => c.key === k)?.name ?? k;
export const NEED_LABEL: Record<Need, string> = { must: '필수', recommended: '권장', optional: '선택' };
export const WHERE_LABEL: Record<Where, string> = { bag: '배낭 휴대', home: '가정 비축', both: '배낭·가정', car: '차량 비치' };
