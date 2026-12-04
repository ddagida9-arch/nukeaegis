// SAFE72 제품 라인업 (명령서 §9). The nine names are a planned line-up (기획안). No real product data (photo, size, weight,
// contents, price, stock, seller) was supplied for this build, so every such field is null and shown as "정보 등록 필요".
// Operators fill them in the admin (server edition) or in public/aegis-config.js → safe72Products (static edition).
// status: 'on-sale' only when an operator has entered a real, official seller.
export type ProductStatus = 'on-sale' | 'planned' | 'discontinued';
export type Product = {
  id: string; code: string; name: string; tagline: string; audience: string; status: ProductStatus;
  /** planning intent written for this site — not a performance claim */
  intent: string; recommendedItems: string[];
  photo: string | null; size: string | null; volumeL: number | null; weightKg: number | null; contents: { name: string; howTo: string }[] | null;
  price: number | null; stock: 'in' | 'out' | null; officialUrl: string | null; inquiry: string | null; certifications: string[] | null;
  note?: string;
};

const P = (id: string, code: string, name: string, tagline: string, audience: string, intent: string, recommendedItems: string[], note?: string): Product => ({
  id, code, name, tagline, audience, status: 'planned', intent, recommendedItems,
  photo: null, size: null, volumeL: null, weightKg: null, contents: null, price: null, stock: null, officialUrl: null, inquiry: null, certifications: null, ...(note ? { note } : {}),
});

export const PRODUCTS: Product[] = [
  P('basic', 'BASIC', 'SAFE72 BASIC', '기본형', '1인 · 처음 준비하는 분', '72시간 비상배낭의 필수 품목만 담은 가벼운 구성을 목표로 합니다.', ['water-bottle', 'food-bar', 'firstaid', 'flashlight', 'radio', 'whistle', 'emergency-blanket', 'mask-kf94']),
  P('standard', 'STANDARD', 'SAFE72 STANDARD', '표준형', '1~2인 · 일반 가정', '필수 품목에 위생·보온·통신 보강 품목을 더한 표준 구성을 목표로 합니다.', ['water-bottle', 'food-bar', 'food-pouch', 'firstaid', 'flashlight', 'headlamp', 'radio', 'powerbank', 'wipes', 'trash-bag', 'emergency-blanket', 'poncho', 'whistle']),
  P('premium', 'PREMIUM', 'SAFE72 PREMIUM', '프리미엄형', '장기 대피까지 고려하는 분', '표준 구성에 정수·조명·도구를 보강한 구성을 목표로 합니다.', ['water-filter', 'lantern', 'multitool', 'work-gloves', 'goggles', 'earplug']),
  P('nuclear', 'NUCLEAR', 'SAFE72 NUCLEAR', '핵재난 대비형', '핵·방사능 실내 대피를 준비하는 가정',
    '실내 대피 중 생활과 방사성 오염 저감(겉옷 분리·밀봉, 씻기, 창문 틈 막기)을 돕는 물품 구성을 목표로 합니다.',
    ['radio', 'decon-bag', 'poncho', 'plastic-sheet', 'soap', 'wipes', 'mask-kf94', 'toilet', 'water-stock', 'dosimeter'],
    '이 구성은 방사성 먼지가 옷·피부에 묻는 것을 줄이고 실내 대피 생활을 돕기 위한 것입니다. 보호복·마스크·우의는 핵폭발의 열·충격파나 외부 감마선으로부터 사용자를 보호하지 못합니다. 가장 중요한 보호는 튼튼한 건물 안(지하·중앙)으로 들어가 머무는 것입니다.'),
  P('family', 'FAMILY', 'SAFE72 FAMILY', '가족형', '3~4인 가족', '가족 공용 물품(라디오·구급상자·위생)과 개인 물품을 나눈 구성을 목표로 합니다.', ['radio', 'firstaid', 'lantern', 'toilet', 'trash-bag', 'can-opener', 'contact-card']),
  P('kids', 'KIDS', 'SAFE72 KIDS', '어린이용', '어린이 (보호자와 함께)', '어린이가 직접 멜 수 있는 가벼운 개인 물품 구성을 목표로 합니다.', ['kid-id', 'kid-snack', 'kid-toy', 'mask-kids', 'whistle', 'emergency-blanket']),
  P('senior', 'SENIOR', 'SAFE72 SENIOR', '고령자용', '어르신', '복용약·의료정보·보조기구를 중심으로 한 가벼운 구성을 목표로 합니다.', ['senior-meds', 'senior-aid', 'meds-rx', 'emergency-blanket', 'whistle', 'flashlight']),
  P('vehicle', 'VEHICLE', 'SAFE72 VEHICLE', '차량 비상용', '자동차 이용 가정', '차량 고장·고립에 대비한 트렁크 비치용 구성을 목표로 합니다.', ['car-triangle', 'car-jumper', 'car-blanket', 'car-charger', 'hand-warmer', 'flashlight']),
  P('corporate', 'CORPORATE', 'SAFE72 CORPORATE', '기업·기관용', '사무실·학교·기관', '사업장 인원수에 맞춘 공용 비축과 개인 배낭 구성을 목표로 합니다(구매 문의 기반).', ['firstaid', 'radio', 'flashlight', 'water-stock', 'food-bar', 'emergency-blanket']),
];

export const STATUS_LABEL: Record<ProductStatus, string> = { 'on-sale': '판매 중', planned: '출시 예정 (기획안)', discontinued: '판매 종료' };
export const UNREGISTERED = '정보 등록 필요';
/** Merge operator data (server CMS or aegis-config.js) over the planned line-up, by id. Unknown keys are ignored. */
export function mergeProducts(base: Product[], over: Partial<Product>[] | null | undefined): Product[] {
  if (!Array.isArray(over)) return base;
  const out = base.map((b) => ({ ...b }));
  for (const o of over) {
    if (!o || typeof o.id !== 'string') continue;
    const i = out.findIndex((x) => x.id === o.id);
    const clean: Partial<Product> = {};
    for (const k of Object.keys(o) as (keyof Product)[]) if (k in (base[0] as object)) (clean as Record<string, unknown>)[k] = o[k];
    // a product can only be marked on sale with an official seller URL
    if (clean.status === 'on-sale' && !(clean.officialUrl ?? out[i]?.officialUrl)) clean.status = 'planned';
    if (i >= 0) out[i] = { ...out[i], ...clean }; else if (o.name) out.push({ ...P(o.id, o.code ?? o.id.toUpperCase(), o.name, o.tagline ?? '', o.audience ?? '', o.intent ?? '', o.recommendedItems ?? []), ...clean });
  }
  return out;
}
