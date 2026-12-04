// 17 시·도 for instant, offline region selection. Coordinates are the seat of each provincial government (시청·도청
// 소재지) — a map centre for zooming, not a boundary. Smaller units (시·군·구, 읍·면·동, 도로명 주소) are found with the
// address search (OpenStreetMap Nominatim, only when the user submits).
export type Region = { code: string; name: string; short: string; lat: number; lon: number; zoom: number };

export const SIDO: Region[] = [
  { code: '11', name: '서울특별시', short: '서울', lat: 37.5665, lon: 126.978, zoom: 10.5 },
  { code: '26', name: '부산광역시', short: '부산', lat: 35.1796, lon: 129.0756, zoom: 10.5 },
  { code: '27', name: '대구광역시', short: '대구', lat: 35.8714, lon: 128.6014, zoom: 10.5 },
  { code: '28', name: '인천광역시', short: '인천', lat: 37.4563, lon: 126.7052, zoom: 10 },
  { code: '29', name: '광주광역시', short: '광주', lat: 35.1595, lon: 126.8526, zoom: 11 },
  { code: '30', name: '대전광역시', short: '대전', lat: 36.3504, lon: 127.3845, zoom: 11 },
  { code: '31', name: '울산광역시', short: '울산', lat: 35.5384, lon: 129.3114, zoom: 10.5 },
  { code: '36', name: '세종특별자치시', short: '세종', lat: 36.48, lon: 127.289, zoom: 11 },
  { code: '41', name: '경기도', short: '경기', lat: 37.2752, lon: 127.0095, zoom: 8.6 },
  { code: '51', name: '강원특별자치도', short: '강원', lat: 37.8813, lon: 127.7298, zoom: 8 },
  { code: '43', name: '충청북도', short: '충북', lat: 36.6357, lon: 127.4917, zoom: 8.6 },
  { code: '44', name: '충청남도', short: '충남', lat: 36.6588, lon: 126.6728, zoom: 8.6 },
  { code: '52', name: '전북특별자치도', short: '전북', lat: 35.8242, lon: 127.148, zoom: 8.6 },
  { code: '46', name: '전라남도', short: '전남', lat: 34.8161, lon: 126.4629, zoom: 8.2 },
  { code: '47', name: '경상북도', short: '경북', lat: 36.576, lon: 128.5056, zoom: 8 },
  { code: '48', name: '경상남도', short: '경남', lat: 35.2383, lon: 128.6925, zoom: 8.4 },
  { code: '50', name: '제주특별자치도', short: '제주', lat: 33.489, lon: 126.4983, zoom: 9.2 },
];

export const KOREA_VIEW = { lat: 36.3, lon: 127.8, zoom: 6.2 };

/** Instant match on 시·도 names ("서울", "경기도", "제주"). */
export function matchSido(q: string): Region[] {
  const t = q.replace(/\s+/g, '');
  if (!t) return [];
  return SIDO.filter((r) => r.name.includes(t) || t.includes(r.short) || r.name.replace(/(특별자치|특별|광역)?(시|도)$/, '') === t);
}

/** Nominatim → Korean administrative level label (for display only). */
export function levelLabel(addresstype?: string): string {
  switch (addresstype) {
    case 'province': case 'state': return '시·도';
    case 'city': case 'county': case 'municipality': case 'borough': case 'city_district': return '시·군·구';
    case 'town': case 'village': case 'suburb': case 'quarter': case 'neighbourhood': return '읍·면·동';
    default: return '주소·장소';
  }
}
