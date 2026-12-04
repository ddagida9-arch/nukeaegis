// 재난 유형별 생존 준비 (명령서 §6 SECTION 02) and 생존 기간별 준비 체계 (SECTION 03).
// Actions paraphrase official guidance (행정안전부 국민행동요령, Ready.gov, FEMA, CDC, 질병관리청); each card lists them.
import type { DisasterKey } from './items';
import { meta, type Meta } from './sources';

export type Disaster = { key: DisasterKey; name: string; short: string; actions: string[]; kit: string[]; cautions: string[]; meta: Meta };

export const DISASTERS: Disaster[] = [
  { key: 'nuclear', name: '핵·방사능 재난', short: '건물 안으로 들어가 머물고, 공식 안내를 듣습니다.',
    actions: ['경보가 울리면 가장 가까운 지하시설이나 튼튼한 건물의 창문 없는 곳으로 들어갑니다.', '섬광을 보면 바로 엎드려 눈·귀를 막습니다.', '건물 안에서 최소 24시간 머무는 것이 기본이며, 공식 안내가 있으면 그에 따릅니다.', '실내에 들어오면 겉옷을 벗어 봉투에 묶고, 비누와 물로 씻습니다.', '배터리·수동 라디오로 정부 안내를 계속 듣습니다.'],
    kit: ['radio', 'water-stock', 'food-ready', 'decon-bag', 'soap', 'plastic-sheet', 'mask-kf94', 'toilet', 'flashlight'],
    cautions: ['무조건 밖으로 멀리 이동하지 마세요. 이동 중에 낙진에 노출될 수 있습니다.', '마스크·우의는 방사선(감마선)을 막지 못합니다. 건물 안 대피가 우선입니다.', '손 소독제로는 방사성 물질이 지워지지 않습니다.'],
    meta: meta(['mois_video', 'ready', 'fema2022', 'cdc2024'], '핵폭발·방사능 사고 시 개인·가족의 초기 행동', '일반 교육 정보입니다. 실제 대피 범위·기간은 정부 발표를 따르세요.') },
  { key: 'war', name: '전쟁 및 공습', short: '경보를 들으면 가까운 대피시설·지하로 이동합니다.',
    actions: ['공습경보가 울리면 가까운 민방위 대피시설이나 지하 공간으로 대피합니다.', '라디오·TV·재난문자로 정부 안내를 확인합니다.', '가족 집결 장소와 비상연락 방법을 미리 정해 둡니다.', '대피소에는 비상배낭·복용약·신분증을 가져갑니다.'],
    kit: ['radio', 'flashlight', 'docs', 'cash', 'meds-rx', 'water-bottle', 'food-bar', 'contact-card'],
    cautions: ['확인되지 않은 소문(SNS)보다 공식 발표를 믿으세요.', '대피시설 위치는 평소에 확인해 두세요(전국 대피시설 찾기).'],
    meta: meta(['safekorea_act', 'safekorea_shelter'], '민방위 경보 시 행동', '경보 종류와 대피 지시는 정부 발표에 따라 달라집니다.') },
  { key: 'quake', name: '지진', short: '흔들리면 몸을 보호하고, 멈추면 넓은 곳으로 대피합니다.',
    actions: ['흔들리는 동안 탁자 아래로 들어가 머리를 보호합니다.', '흔들림이 멈추면 전기·가스를 차단하고 문을 열어 출구를 확보합니다.', '계단으로 이동하며 엘리베이터는 쓰지 않습니다.', '건물 밖에서는 건물·담장에서 떨어진 넓은 곳으로 대피합니다.'],
    kit: ['shoes', 'work-gloves', 'flashlight', 'whistle', 'firstaid', 'water-bottle', 'helmet'],
    cautions: ['깨진 유리에 대비해 침대 옆에 신발을 두세요.', '여진에 대비하세요.'],
    meta: meta(['safekorea_act', 'ready_quake'], '지진 발생 시 개인 행동', '건물 구조와 상황에 따라 행동이 달라질 수 있습니다.') },
  { key: 'fire', name: '화재 및 산불', short: '불이야 외치고 낮은 자세로 대피, 119에 신고합니다.',
    actions: ['불을 발견하면 "불이야" 외치고 비상벨을 누릅니다.', '연기가 있으면 젖은 수건으로 코·입을 막고 낮은 자세로 대피합니다.', '대피 후 119에 신고합니다.', '산불은 바람 방향을 고려해 불길에서 멀리, 지자체 대피 안내를 따릅니다.'],
    kit: ['mask-kf94', 'fire-ext', 'flashlight', 'goggles', 'docs'],
    cautions: ['엘리베이터를 타지 마세요.', '문손잡이가 뜨거우면 열지 마세요.'],
    meta: meta(['safekorea_act', 'ready_fire'], '주택·건물 화재 및 산불 시 대피', '대피 경로는 건물마다 다릅니다. 평소 비상구를 확인하세요.') },
  { key: 'flood', name: '홍수 및 침수', short: '높은 곳으로 이동하고, 물에 잠긴 길로 걷거나 운전하지 않습니다.',
    actions: ['기상특보와 지자체 대피 안내를 확인합니다.', '지하·반지하·저지대에서 높은 곳으로 미리 이동합니다.', '물에 잠긴 도로·지하차도에 들어가지 않습니다.', '전기 시설에서 떨어지고, 감전에 주의합니다.'],
    kit: ['raincoat', 'flashlight', 'radio', 'water-bottle', 'docs', 'whistle'],
    cautions: ['무릎 높이의 물도 걷기 위험할 수 있습니다.', '침수된 차량에서는 문이 열리지 않기 전에 빨리 나오세요.'],
    meta: meta(['safekorea_act', 'ready_flood', 'kma'], '호우·홍수·침수 대비', '지역별 침수 위험은 지자체 안내를 확인하세요.') },
  { key: 'blackout', name: '대규모 정전', short: '손전등·라디오로 버티고, 냉장 식품과 전기 기기를 관리합니다.',
    actions: ['손전등을 쓰고 촛불은 피합니다.', '냉장고·냉동고 문을 자주 열지 않습니다.', '전기가 돌아올 때를 대비해 전자제품 플러그를 뽑습니다.', '의료기기를 쓰는 가족이 있으면 대체 전원 계획을 세웁니다.'],
    kit: ['flashlight', 'lantern', 'batteries', 'powerbank', 'radio', 'food-can', 'can-opener'],
    cautions: ['발전기·버너를 실내에서 쓰지 마세요(일산화탄소).'],
    meta: meta(['ready_power'], '장시간 정전 대비', '의료기기 전원은 담당 의료진과 상의하세요.') },
  { key: 'supply', name: '단수 및 식량 공급 중단', short: '물과 식량을 가정에 순환 비축합니다.',
    actions: ['마실 물은 1인 1일 4 L를 기준으로 가정에 비축합니다(72시간이면 1인 12 L).', '단수가 길어지면 씻기·화장실 등 생활용수가 더 필요합니다. 대피생활 기본용수는 1인 1일 15 L(Sphere), 민방위 비상급수 기준은 25 L입니다.', '평소 먹는 음식을 조금 더 사서 먹고 채우는 순환 비축을 합니다.', '급수 안내(지자체)를 확인하고 물통을 준비합니다.'],
    kit: ['water-stock', 'water-jerrycan', 'food-ready', 'food-can', 'stock-rice', 'toilet', 'wipes'],
    cautions: ['사재기보다 미리 조금씩 준비하세요.', '유통기한을 관리하세요(MY SAFE72).'],
    meta: meta(['ready_kit', 'safekorea_act'], '가정 비축', '가족 구성·건강 상태에 따라 필요량이 달라집니다.') },
  { key: 'weather', name: '폭염 및 한파', short: '폭염엔 물·그늘, 한파엔 보온과 동파 대비.',
    actions: ['폭염 때는 한낮 외출을 줄이고 물을 자주 마십니다.', '한파 때는 겹쳐 입고, 수도 동파를 막습니다.', '홀로 사는 어르신·이웃의 안부를 확인합니다.'],
    kit: ['cooling', 'water-bottle', 'emergency-blanket', 'hand-warmer', 'hat-gloves'],
    cautions: ['열사병 증상(어지러움·의식 저하)은 응급상황입니다. 119에 신고하세요.'],
    meta: meta(['ready_heat', 'kma', 'safekorea_act'], '폭염·한파 대비', '기상특보는 기상청 날씨누리를 확인하세요.') },
  { key: 'pandemic', name: '감염병', short: '손 씻기·마스크·증상 시 외출 자제.',
    actions: ['비누로 손을 자주 씻습니다.', '증상이 있으면 마스크를 쓰고 외출을 줄이며 보건소 안내를 따릅니다.', '복용약과 생활용품을 여유 있게 준비합니다.'],
    kit: ['mask-kf94', 'soap', 'thermometer', 'meds-common', 'stock-hygiene'],
    cautions: ['감염병 정보는 질병관리청 공식 발표를 확인하세요.'],
    meta: meta(['kdca', 'ready_pandemic'], '감염병 유행 시 개인 위생', '질병마다 예방법이 다릅니다.') },
  { key: 'vehicle', name: '차량 고립', short: '차 안에서 체온·환기를 관리하고 구조를 요청합니다.',
    actions: ['폭설·사고로 고립되면 112·119에 위치를 알립니다.', '엔진을 켤 때는 배기구가 막히지 않았는지 확인하고 창문을 조금 엽니다.', '담요·핫팩으로 체온을 유지합니다.'],
    kit: ['car-blanket', 'car-triangle', 'car-charger', 'car-jumper', 'hand-warmer', 'flashlight'],
    cautions: ['고속도로 사고 시 차 밖 안전한 곳으로 먼저 피하세요.'],
    meta: meta(['ready_car'], '차량 이동 중 비상', '도로·기상 상황에 따라 다릅니다.') },
];

export type Period = { key: string; name: string; full: string; kind: '휴대' | '가정 비축'; days: number | null; desc: string; examples: string[] };
export const PERIODS: Period[] = [
  { key: 'edc', name: 'EDC', full: '일상 휴대 비상용품', kind: '휴대', days: null, desc: '매일 가지고 다니는 작은 물품. 출근·등교 중 비상에 대비합니다.', examples: ['보조배터리', '호루라기', '소형 손전등', '비상연락 카드', '마스크'] },
  { key: 'ghb', name: 'GHB', full: '귀가용 비상배낭', kind: '휴대', days: 1, desc: '직장·학교에서 집까지 돌아가는 동안(대중교통이 멈춘 경우) 쓰는 가벼운 가방.', examples: ['물 500 mL 1~2병', '에너지바', '편한 신발', '우의', '종이 지도'] },
  { key: 'bob', name: 'BOB', full: '72시간 비상대피 배낭', kind: '휴대', days: 3, desc: '집을 떠나 대피할 때 들고 나가는 배낭. 무게를 들 수 있는 만큼으로 제한합니다.', examples: ['1일분 생존 식수 약 3 L', '조리 없이 먹는 3일분 식량', '구급용품', '라디오', '서류 사본·현금'] },
  { key: 'd7', name: '7DAY', full: '7일 가정 비상 대비', kind: '가정 비축', days: 7, desc: '집에 머물며(실내 대피 포함) 일주일을 버티는 비축.', examples: ['1인 1일 4 L × 7일 = 28 L 물', '순환 비축 식량 7일분', '간이 화장실', '랜턴·건전지'] },
  { key: 'd14', name: '14DAY', full: '14일 가정 비축', kind: '가정 비축', days: 14, desc: '유통·급수가 길게 멈출 때를 대비한 순환 비축.', examples: ['생수 박스', '쌀·통조림', '상비약 여분', '생활용품 여분'] },
  { key: 'd30', name: '30DAY', full: '30일 장기 비상 대비', kind: '가정 비축', days: 30, desc: '장기 공급 중단 대비. 평소 먹으며 채우는 방식으로 부담을 줄입니다.', examples: ['곡물', '연료', '처방약 여분(의사 상의)', '정수 수단'] },
];
