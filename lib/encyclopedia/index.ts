// 핵무기 백과사전 · 핵폭발 위력 시각화 (v5.9.0) — shared data and helpers.
// Data lives in JSON next to this file (weapons / countries / sources) so it can be updated without touching code.
// Rules (지시서 §02·§14): only facts found in a checked public source; unverified yields stay null ('미확인');
// warheads and delivery vehicles are separate; no damage radius, targeting or attack-optimisation data anywhere.
import weaponsJson from './weapons.json';
import countriesJson from './countries.json';
import sourcesJson from './sources.json';

export type Reliability = 'official' | 'research' | 'estimate' | 'unverified';
export type Lang = 'ko' | 'en';
export type Source = { org: string; title: string; date: string; url: string; kind: string };
export type Weapon = {
  id: string; ko: string; en: string; country: string; countryEn: string;
  category: 'warhead' | 'class' | 'delivery'; kind: string;
  img: string; imgAlt: string; imgSource: string; summary: string;
  history: { date: string; text: string }[];
  yield: { kt: number | null; text: string; status: Reliability | 'na'; note: string };
  facts?: { k: string; v: string }[];
  reliability: Reliability; safety: string[]; sources: string[]; lastVerified: string;
};
export type Country = { code: string; flag: string; ko: string; en: string; firstTest: string; deployed: number | null; stockpile: number; inventory: number; npt: string; note: string };

export const WEAPONS = (weaponsJson as { items: Weapon[] }).items;
export const COUNTRIES = countriesJson as { asOf: string; published: string; lastVerified: string; total: { inventory: number; stockpile: number; deployed: number }; countries: Country[] };
export const SOURCES = Object.fromEntries(Object.entries(sourcesJson).filter(([k]) => !k.startsWith('_'))) as Record<string, Source>;
export const weapon = (id: string) => WEAPONS.find((w) => w.id === id);

export const RELIABILITY: Record<Reliability, { ko: string; en: string; tone: 'safe' | 'info' | 'warn' | 'alert'; desc: string }> = {
  official: { ko: '공식 확인', en: 'Officially confirmed', tone: 'safe', desc: '정부·국제기구·국립연구소의 공식 문서로 확인' },
  research: { ko: '연구기관 공개 평가', en: 'Research-institute assessment', tone: 'info', desc: 'SIPRI·FAS·CSIS 등 연구기관의 공개 평가' },
  estimate: { ko: '추정 정보', en: 'Estimate', tone: 'warn', desc: '사진·열병식 등 제한된 자료에 근거한 추정' },
  unverified: { ko: '미확인 정보', en: 'Unverified', tone: 'alert', desc: '공개적으로 검증되지 않음 — 숫자를 표시하지 않음' },
};
export const CATEGORY: Record<Weapon['category'], { ko: string; en: string }> = {
  warhead: { ko: '핵탄두·핵폭탄', en: 'Warhead / bomb' },
  class: { ko: '핵무기 종류', en: 'Weapon type' },
  delivery: { ko: '미사일 운반체', en: 'Delivery vehicle' },
};

// ── energy units ───────────────────────────────────────────────────────────────────────────────────────────
// 1 ton of TNT (energy equivalent) = 4.184 × 10^9 J by definition (NIST SP 811) → 1 kt = 4.184 TJ, 1 Mt = 4.184 PJ.
export const KT_J = 4.184e12;
export const HIROSHIMA_KT = 15;
export const fmtKt = (kt: number) => (kt >= 1000 ? `${(kt / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} Mt` : `${kt.toLocaleString('ko-KR')} kt`);
export const fmtTnt = (kt: number) => {
  const t = kt * 1000;
  if (t >= 1e8) return `TNT ${(t / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}억 톤`;
  if (t >= 1e4) return `TNT ${(t / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만 톤`;
  return `TNT ${t.toLocaleString('ko-KR')} 톤`;
};
export const fmtJ = (kt: number) => {
  const j = kt * KT_J;
  const exp = Math.floor(Math.log10(j));
  return `${(j / 10 ** exp).toFixed(2)} × 10^${exp} J`;
};

// NUKE AEGIS 교육용 분류 — NOT an internationally agreed classification (none exists for these 7 bands; terms such as
// "low-yield" are used differently by each government and author). Shown only to read the size of energy numbers.
export const YIELD_CLASSES = [
  { ko: '초저위력', en: 'Very low', range: '1 kt 미만', min: 0, max: 1 },
  { ko: '저위력', en: 'Low', range: '1–10 kt', min: 1, max: 10 },
  { ko: '중저위력', en: 'Lower-medium', range: '10–50 kt', min: 10, max: 50 },
  { ko: '중위력', en: 'Medium', range: '50–300 kt', min: 50, max: 300 },
  { ko: '고위력', en: 'High', range: '300 kt–1 Mt', min: 300, max: 1000 },
  { ko: '초고위력', en: 'Very high', range: '1–10 Mt', min: 1000, max: 10000 },
  { ko: '메가톤급', en: 'Multi-megaton', range: '10–50 Mt', min: 10000, max: 50000 },
] as const;
export const classOf = (kt: number) => YIELD_CLASSES.find((c) => kt >= c.min && kt < c.max) ?? YIELD_CLASSES[YIELD_CLASSES.length - 1];

// Energy levels for the comparison (지시서 2 §04). A historical example is attached ONLY where a checked source
// documents that yield; every other level is a plain energy number.
export const YIELD_LEVELS: { kt: number; example?: { label: string; weapon?: string; src: string; status: Reliability } }[] = [
  { kt: 1 }, { kt: 6 },
  { kt: 15, example: { label: '리틀보이 · 히로시마 1945 (약 15 kt ±20%)', weapon: 'littleboy', src: 'lanl8819', status: 'official' } },
  { kt: 21, example: { label: '팻맨 · 나가사키 1945 (약 21 kt ±10%)', weapon: 'fatman', src: 'lanl8819', status: 'official' } },
  { kt: 50 }, { kt: 100 }, { kt: 300 }, { kt: 500 },
  { kt: 1000 },
  { kt: 10000, example: { label: '아이비 마이크 시험 1952 (약 10 Mt, 첫 수소폭탄 시험 장치)', weapon: 'hbomb', src: 'bulletinTsar', status: 'research' } },
  { kt: 50000, example: { label: '차르봄바 시험 1961 (약 50 Mt, 자료에 따라 50–58 Mt)', weapon: 'tsar', src: 'britannicaTsar', status: 'research' } },
];

// ── hazards (지시서 1 §11) — concept, effects, protective actions. Values are deliberately qualitative. ─────
export const HAZARDS = [
  { id: 'blast', ko: '폭풍 및 충격파', en: 'Blast and shock wave', icon: 'wind',
    concept: '폭발 순간 공기가 급격히 밀려나며 압력이 높은 벽(충격파)이 바깥으로 퍼집니다. 뒤이어 강한 바람이 붑니다. 섬광을 본 뒤 몇 초~수십 초 뒤에 도착할 수 있습니다.',
    effects: ['건물 붕괴, 창문 파손', '깨진 유리와 날아온 물체에 의한 부상이 많음', '고막 손상'],
    actions: ['섬광을 보면 즉시 바닥에 엎드리고 튼튼한 물체 뒤로', '창문·유리문에서 멀리 떨어지기', '충격파가 지나갈 때까지 일어나지 않기'] },
  { id: 'thermal', ko: '열복사', en: 'Thermal radiation', icon: 'flame',
    concept: '화구에서 나오는 강한 빛과 열입니다. 빛의 속도로 오므로 섬광과 거의 동시에 닿습니다.',
    effects: ['노출된 피부 화상', '섬광을 직접 보면 일시적·영구적 시력 손상', '화재 발생'],
    actions: ['섬광 쪽을 보지 말고 눈을 가리기', '그늘·벽 뒤 등 빛을 가리는 곳으로', '긴 소매 등으로 피부 노출 줄이기'] },
  { id: 'initial', ko: '초기 방사선', en: 'Initial nuclear radiation', icon: 'radiation',
    concept: '폭발 후 약 1분 안에 나오는 감마선과 중성자입니다. 눈에 보이지 않으며 두꺼운 물질(흙·콘크리트)이 막아 줍니다.',
    effects: ['많이 쬐면 급성 방사선 증후군', '거리와 차폐물이 피폭량을 크게 줄임'],
    actions: ['지하·건물 중심부 등 두꺼운 벽 뒤로', '폭발 지점과 멀어지는 방향으로'] },
  { id: 'fallout', ko: '방사성 낙진', en: 'Radioactive fallout', icon: 'cloud',
    concept: '방사성 물질이 흙·먼지와 섞여 하늘로 올라갔다가 바람을 타고 떨어지는 것입니다. 지표 가까이에서 터질수록 많아집니다. 시간이 지나면 방사선 세기가 빠르게 줄어듭니다.',
    effects: ['피부·옷·머리카락에 묻으면 방사성 오염', '바람이 부는 쪽으로 멀리까지 퍼질 수 있음'],
    actions: ['곧바로 건물 안으로 들어가 머무르기 (가능하면 지하·건물 중심부)', '문과 창문을 닫고 환기·에어컨 끄기', '밖에 있었다면 겉옷을 벗어 비닐봉지에 넣고 씻기'],
    note: '7:10 법칙(미국 FEMA): 시간이 7배 지나면 방사선 세기가 약 1/10로 줄어듭니다. 이는 대략적인 경험칙이며, 실내 대피를 끝낼 시점은 정부 안내를 따르세요.' },
  { id: 'emp', ko: '전자기펄스(EMP)', en: 'Electromagnetic pulse', icon: 'zap',
    concept: '핵폭발 때 생기는 강한 전자기파입니다. 특히 아주 높은 고도의 폭발은 넓은 지역에 영향을 줄 수 있습니다. 사람 몸에 직접 해를 주지는 않습니다.',
    effects: ['전력망·통신·전자기기 고장 가능', '휴대폰·인터넷이 끊길 수 있음'],
    actions: ['건전지 라디오와 여분 건전지 준비', '가족 연락이 끊길 때 모일 장소를 미리 정하기', '종이 비상 카드(연락처·대피소) 지니기'] },
] as const;

// ── survival (지시서 1 §11 강화 항목) — links point to existing NUKE AEGIS screens. ───────────────────────────
export const SURVIVAL = [
  { ko: '실내 대피', items: ['들어가기 · 머무르기 · 안내 듣기 (CDC: Get inside · Stay inside · Stay tuned)', '지하나 건물 중심부, 창문에서 먼 곳으로', '문·창문을 닫고 환기 장치 끄기'], link: { href: '/now/', label: '지금 할 일' } },
  { ko: '지하 대피시설 이용', items: ['지하철역·지하상가·대형건물 지하층 등 민방위 대피시설로', '대피소 위치를 미리 지도로 확인'], link: { href: '/safe72/shelters/', label: '대피시설 찾기' } },
  { ko: '방사성 오염 예방', items: ['밖에서 들어왔다면 신발·겉옷 벗기', '물과 음식은 밀봉된 것만 먹기', '얼굴·손은 젖은 수건으로 닦기'], link: null },
  { ko: '외부 오염물질 제거', items: ['미지근한 물과 순한 비누로 샤워 — 피부를 문지르지 않기', '샴푸만 쓰고 린스는 쓰지 않기 (방사성 물질이 머리카락에 붙음)', '벗은 옷은 비닐봉지에 넣어 사람·반려동물과 먼 곳에 두고 당국에 문의'], link: null },
  { ko: '비상식량·식수 준비', items: ['약 2주 버틸 물자 준비를 권장 (도봉구청 안내)', '물은 1인 1일 기준을 SAFE72에서 확인'], link: { href: '/safe72/builder/', label: 'SAFE72 생존배낭 만들기' } },
  { ko: '가족 비상연락체계', items: ['통신이 끊길 때 모일 장소 두 곳 정하기', '연락처를 종이에도 적어 두기'], link: { href: '/card/', label: '내 비상 카드' } },
  { ko: '취약계층 보호', items: ['어린이·어르신·장애인·임산부는 먼저, 함께 대피', '복용 약·보조기기 챙기기'], link: { href: '/prepare/', label: '가족 대비 계획' } },
  { ko: '정부 공식 안내', items: ['민방위 경보: 경계경보·공습경보·화생방경보의 뜻 익히기', 'TV·라디오·재난문자·국민재난안전포털 확인'], link: { href: 'https://www.safekorea.go.kr', label: '국민재난안전포털' } },
] as const;

// ── science (지시서 1 §10) — concepts only, no device design. ─────────────────────────────────────────────────
export const SCIENCE = [
  { id: 'fission', ko: '핵분열', text: '무거운 원자핵(우라늄·플루토늄)이 중성자를 맞고 둘로 쪼개지며 에너지와 새 중성자를 냅니다. 이 중성자가 다른 원자핵을 쪼개는 일이 이어지는 것을 연쇄반응이라 합니다.' },
  { id: 'fusion', ko: '핵융합', text: '가벼운 원자핵(수소의 동위원소 등)이 아주 높은 온도에서 합쳐지며 에너지를 냅니다. 태양이 빛나는 원리와 같습니다. 수소폭탄은 핵분열의 에너지로 핵융합을 일으킵니다.' },
  { id: 'energy', ko: '핵에너지의 개념', text: '원자핵이 쪼개지거나 합쳐질 때 아주 작은 질량이 사라지고 그만큼 큰 에너지(E = mc²)가 나옵니다. 같은 무게의 화약보다 수백만 배 큰 에너지입니다.' },
  { id: 'vs', ko: '핵폭발과 일반 폭발의 차이', text: '일반 폭발은 화학 반응이라 폭풍이 주된 영향입니다. 핵폭발은 폭풍에 더해 강한 열복사·초기 방사선·방사성 낙진·전자기펄스가 함께 생깁니다.' },
  { id: 'rays', ko: '방사선의 종류', text: '알파선(종이 한 장에 막힘), 베타선(얇은 금속판에 막힘), 감마선·중성자(두꺼운 콘크리트·흙·물이 필요). 그래서 지하와 두꺼운 벽이 효과적입니다.' },
  { id: 'fallout', ko: '방사성 낙진의 발생', text: '폭발로 생긴 방사성 물질이 흙·먼지에 붙어 버섯구름을 따라 올라갔다가 바람을 타고 떨어집니다. 무거운 알갱이는 가까이, 가벼운 알갱이는 멀리 떨어집니다.' },
  { id: 'exposure', ko: '피폭과 오염의 차이', text: '피폭은 몸이 방사선을 쬐는 것이고(엑스레이 촬영처럼), 오염은 방사성 물질이 몸·옷에 묻는 것입니다. 오염은 옷 벗기와 씻기로 크게 줄일 수 있습니다.' },
] as const;

export const ENC_SECTIONS = [
  { slug: 'weapons', ko: '주요 핵무기', en: 'Major nuclear weapons' },
  { slug: 'yield', ko: '핵탄두 위력 분류', en: 'Yield classes' },
  { slug: 'world', ko: '세계 핵무기 현황', en: 'World nuclear forces' },
  { slug: 'north-korea', ko: '북한 핵·미사일 정보', en: 'North Korea' },
  { slug: 'compare', ko: '핵폭발 규모 비교', en: 'Size comparison' },
  { slug: 'science', ko: '핵폭발 과학 원리', en: 'Science' },
  { slug: 'hazards', ko: '핵재난 피해 특성', en: 'Hazards' },
  { slug: 'survival', ko: '핵재난 생존 및 대피', en: 'Survival' },
  { slug: 'sources', ko: '데이터 출처 및 검증', en: 'Sources and verification' },
] as const;
export type EncSlug = (typeof ENC_SECTIONS)[number]['slug'];

export const VIS_SECTIONS = [
  { slug: 'compare', ko: '핵무기 위력 비교', en: 'Yield comparison' },
  { slug: 'airburst', ko: '공중폭발 이미지', en: 'Air burst' },
  { slug: 'surface', ko: '지표면 폭발 교육', en: 'Surface burst' },
  { slug: 'mushroom', ko: '버섯구름 형성', en: 'Mushroom cloud' },
  { slug: '3d', ko: '3D 핵폭발 시각화', en: '3D visualization' },
  { slug: 'hazards', ko: '핵재난 피해 특성', en: 'Hazards' },
  { slug: 'survival', ko: '생존 및 대피 행동요령', en: 'Survival actions' },
] as const;

// UI labels: Korean + English base, structure open to more languages (other pages use the site translator button).
export const UI: Record<Lang, Record<string, string>> = {
  ko: { enc: '핵무기 백과사전', vis: '핵폭발 위력 시각화', country: '국가', kind: '구분', yield: '공개된 위력', history: '개발·공개 역사', reliability: '데이터 신뢰도', sources: '정보 출처', updated: '최종 검증일', safety: '관련 핵재난 안전교육', image: '이미지', detail: '자세히 보기', close: '닫기', warheads: '핵탄두·핵폭탄', delivery: '미사일 운반체', facts: '공개 정보', lang: 'English' },
  en: { enc: 'Nuclear Encyclopedia', vis: 'Nuclear Explosion Visualization', country: 'Country', kind: 'Type', yield: 'Public yield', history: 'History', reliability: 'Data reliability', sources: 'Sources', updated: 'Last verified', safety: 'Safety education', image: 'Image', detail: 'Details', close: 'Close', warheads: 'Warheads and bombs', delivery: 'Delivery vehicles', facts: 'Public facts', lang: '한국어' },
};
