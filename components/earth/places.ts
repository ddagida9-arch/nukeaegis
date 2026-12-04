// Built-in bilingual gazetteer for instant suggestions while typing.
// Typing never hits the external geocoder (Nominatim forbids search-as-you-type);
// the server search runs only when the user submits.
export type Place = {
  id: string;
  nameKo: string;
  nameEn: string;
  country?: string;
  lat: number;
  lon: number;
  kind: 'city' | 'country' | 'place';
  bbox?: [number, number, number, number]; // south, north, west, east
  source: 'local' | 'osm' | 'google';
  /** Wikipedia title hint for the place card */
  wiki?: string;
};

type Row = [string, string, string, number, number];
// [ko, en, country(ko/en), lat, lon]
const CITY_ROWS: Row[] = [
  ['서울', 'Seoul', '대한민국 / South Korea', 37.5665, 126.978],
  ['부산', 'Busan', '대한민국 / South Korea', 35.1796, 129.0756],
  ['인천', 'Incheon', '대한민국 / South Korea', 37.4563, 126.7052],
  ['대구', 'Daegu', '대한민국 / South Korea', 35.8714, 128.6014],
  ['대전', 'Daejeon', '대한민국 / South Korea', 36.3504, 127.3845],
  ['광주', 'Gwangju', '대한민국 / South Korea', 35.1595, 126.8526],
  ['울산', 'Ulsan', '대한민국 / South Korea', 35.5384, 129.3114],
  ['세종', 'Sejong', '대한민국 / South Korea', 36.48, 127.289],
  ['수원', 'Suwon', '대한민국 / South Korea', 37.2636, 127.0286],
  ['제주', 'Jeju', '대한민국 / South Korea', 33.4996, 126.5312],
  ['평양', 'Pyongyang', '북한 / North Korea', 39.0392, 125.7625],
  ['도쿄', 'Tokyo', '일본 / Japan', 35.6762, 139.6503],
  ['오사카', 'Osaka', '일본 / Japan', 34.6937, 135.5023],
  ['교토', 'Kyoto', '일본 / Japan', 35.0116, 135.7681],
  ['베이징', 'Beijing', '중국 / China', 39.9042, 116.4074],
  ['상하이', 'Shanghai', '중국 / China', 31.2304, 121.4737],
  ['홍콩', 'Hong Kong', '중국 / China', 22.3193, 114.1694],
  ['타이베이', 'Taipei', '대만 / Taiwan', 25.033, 121.5654],
  ['울란바토르', 'Ulaanbaatar', '몽골 / Mongolia', 47.8864, 106.9057],
  ['하노이', 'Hanoi', '베트남 / Vietnam', 21.0278, 105.8342],
  ['호찌민', 'Ho Chi Minh City', '베트남 / Vietnam', 10.8231, 106.6297],
  ['방콕', 'Bangkok', '태국 / Thailand', 13.7563, 100.5018],
  ['싱가포르', 'Singapore', '싱가포르 / Singapore', 1.3521, 103.8198],
  ['쿠알라룸푸르', 'Kuala Lumpur', '말레이시아 / Malaysia', 3.139, 101.6869],
  ['자카르타', 'Jakarta', '인도네시아 / Indonesia', -6.2088, 106.8456],
  ['마닐라', 'Manila', '필리핀 / Philippines', 14.5995, 120.9842],
  ['뉴델리', 'New Delhi', '인도 / India', 28.6139, 77.209],
  ['뭄바이', 'Mumbai', '인도 / India', 19.076, 72.8777],
  ['두바이', 'Dubai', '아랍에미리트 / UAE', 25.2048, 55.2708],
  ['리야드', 'Riyadh', '사우디아라비아 / Saudi Arabia', 24.7136, 46.6753],
  ['테헤란', 'Tehran', '이란 / Iran', 35.6892, 51.389],
  ['이스탄불', 'Istanbul', '튀르키예 / Türkiye', 41.0082, 28.9784],
  ['모스크바', 'Moscow', '러시아 / Russia', 55.7558, 37.6173],
  ['블라디보스토크', 'Vladivostok', '러시아 / Russia', 43.1155, 131.8855],
  ['런던', 'London', '영국 / United Kingdom', 51.5074, -0.1278],
  ['파리', 'Paris', '프랑스 / France', 48.8566, 2.3522],
  ['베를린', 'Berlin', '독일 / Germany', 52.52, 13.405],
  ['뮌헨', 'Munich', '독일 / Germany', 48.1351, 11.582],
  ['로마', 'Rome', '이탈리아 / Italy', 41.9028, 12.4964],
  ['마드리드', 'Madrid', '스페인 / Spain', 40.4168, -3.7038],
  ['바르셀로나', 'Barcelona', '스페인 / Spain', 41.3851, 2.1734],
  ['암스테르담', 'Amsterdam', '네덜란드 / Netherlands', 52.3676, 4.9041],
  ['빈', 'Vienna', '오스트리아 / Austria', 48.2082, 16.3738],
  ['취리히', 'Zurich', '스위스 / Switzerland', 47.3769, 8.5417],
  ['스톡홀름', 'Stockholm', '스웨덴 / Sweden', 59.3293, 18.0686],
  ['바르샤바', 'Warsaw', '폴란드 / Poland', 52.2297, 21.0122],
  ['카이로', 'Cairo', '이집트 / Egypt', 30.0444, 31.2357],
  ['나이로비', 'Nairobi', '케냐 / Kenya', -1.2921, 36.8219],
  ['라고스', 'Lagos', '나이지리아 / Nigeria', 6.5244, 3.3792],
  ['케이프타운', 'Cape Town', '남아프리카공화국 / South Africa', -33.9249, 18.4241],
  ['뉴욕', 'New York', '미국 / United States', 40.7128, -74.006],
  ['워싱턴 D.C.', 'Washington, D.C.', '미국 / United States', 38.9072, -77.0369],
  ['로스앤젤레스', 'Los Angeles', '미국 / United States', 34.0522, -118.2437],
  ['샌프란시스코', 'San Francisco', '미국 / United States', 37.7749, -122.4194],
  ['시카고', 'Chicago', '미국 / United States', 41.8781, -87.6298],
  ['시애틀', 'Seattle', '미국 / United States', 47.6062, -122.3321],
  ['라스베이거스', 'Las Vegas', '미국 / United States', 36.1699, -115.1398],
  ['호놀룰루', 'Honolulu', '미국 / United States', 21.3069, -157.8583],
  ['토론토', 'Toronto', '캐나다 / Canada', 43.6532, -79.3832],
  ['밴쿠버', 'Vancouver', '캐나다 / Canada', 49.2827, -123.1207],
  ['멕시코시티', 'Mexico City', '멕시코 / Mexico', 19.4326, -99.1332],
  ['상파울루', 'São Paulo', '브라질 / Brazil', -23.5505, -46.6333],
  ['리우데자네이루', 'Rio de Janeiro', '브라질 / Brazil', -22.9068, -43.1729],
  ['부에노스아이레스', 'Buenos Aires', '아르헨티나 / Argentina', -34.6037, -58.3816],
  ['리마', 'Lima', '페루 / Peru', -12.0464, -77.0428],
  ['시드니', 'Sydney', '호주 / Australia', -33.8688, 151.2093],
  ['멜버른', 'Melbourne', '호주 / Australia', -37.8136, 144.9631],
  ['오클랜드', 'Auckland', '뉴질랜드 / New Zealand', -36.8485, 174.7633],
];

const COUNTRY_ROWS: [string, string, number, number, [number, number, number, number]][] = [
  ['대한민국', 'South Korea', 36.5, 127.9, [33.0, 38.7, 124.5, 131.0]],
  ['북한', 'North Korea', 40.3, 127.4, [37.6, 43.0, 124.2, 130.7]],
  ['일본', 'Japan', 36.2, 138.3, [24.0, 45.6, 122.9, 146.0]],
  ['중국', 'China', 35.9, 104.2, [18.2, 53.6, 73.5, 134.8]],
  ['미국', 'United States', 39.8, -98.6, [24.5, 49.4, -125.0, -66.9]],
  ['캐나다', 'Canada', 56.1, -106.3, [41.7, 83.1, -141.0, -52.6]],
  ['영국', 'United Kingdom', 54.0, -2.5, [49.9, 58.7, -8.2, 1.8]],
  ['프랑스', 'France', 46.6, 2.2, [41.3, 51.1, -5.1, 9.6]],
  ['독일', 'Germany', 51.2, 10.4, [47.3, 55.1, 5.9, 15.0]],
  ['러시아', 'Russia', 61.5, 105.3, [41.2, 77.7, 27.0, 180.0]],
  ['인도', 'India', 21.1, 78.9, [6.7, 35.5, 68.1, 97.4]],
  ['호주', 'Australia', -25.3, 133.8, [-43.6, -10.7, 113.3, 153.6]],
  ['브라질', 'Brazil', -14.2, -51.9, [-33.8, 5.3, -73.99, -34.8]],
  ['베트남', 'Vietnam', 14.1, 108.3, [8.6, 23.4, 102.1, 109.5]],
  ['몽골', 'Mongolia', 46.9, 103.8, [41.6, 52.2, 87.7, 119.9]],
  ['인도네시아', 'Indonesia', -2.5, 118.0, [-11.0, 6.1, 95.0, 141.0]],
  ['이집트', 'Egypt', 26.8, 30.8, [22.0, 31.7, 24.7, 36.9]],
  ['멕시코', 'Mexico', 23.6, -102.6, [14.5, 32.7, -118.4, -86.7]],
];

export const LOCAL_PLACES: Place[] = [
  ...CITY_ROWS.map(([ko, en, country, lat, lon]) => ({
    id: `local-city-${en}`,
    nameKo: ko,
    nameEn: en,
    country,
    lat,
    lon,
    kind: 'city' as const,
    source: 'local' as const,
  })),
  ...COUNTRY_ROWS.map(([ko, en, lat, lon, bbox]) => ({
    id: `local-country-${en}`,
    nameKo: ko,
    nameEn: en,
    lat,
    lon,
    kind: 'country' as const,
    bbox,
    source: 'local' as const,
  })),
];

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s.,'’-]/g, '');

export function suggestLocal(query: string, limit = 6): Place[] {
  const q = norm(query);
  if (!q) return [];
  const scored: [number, Place][] = [];
  for (const p of LOCAL_PLACES) {
    const ko = norm(p.nameKo);
    const en = norm(p.nameEn);
    let score = -1;
    if (ko === q || en === q) score = 0;
    else if (ko.startsWith(q) || en.startsWith(q)) score = 1;
    else if (ko.includes(q) || en.includes(q)) score = 2;
    if (score >= 0) scored.push([score + (p.kind === 'country' ? 0.5 : 0), p]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map((s) => s[1]);
}
