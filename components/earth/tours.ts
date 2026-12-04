// Curated landmark tour (like Google Earth Voyager). Camera values are hand-tuned close-ups.
export type Stop = { ko: string; en: string; country: { ko: string; en: string }; lat: number; lon: number; range: number; pitch: number; heading: number; wiki: { ko: string; en: string } };
export type Tour = { id: string; ko: string; en: string; stops: Stop[] };

const s = (ko: string, en: string, cko: string, cen: string, lat: number, lon: number, range: number, pitch: number, heading: number, wko: string, wen: string): Stop => ({
  ko, en, country: { ko: cko, en: cen }, lat, lon, range, pitch, heading, wiki: { ko: wko, en: wen },
});

export const TOURS: Tour[] = [
  {
    id: 'wonders',
    ko: '세계의 랜드마크',
    en: 'World landmarks',
    stops: [
      s('경복궁', 'Gyeongbokgung', '대한민국', 'South Korea', 37.5796, 126.977, 1100, -35, 180, '경복궁', 'Gyeongbokgung'),
      s('에펠탑', 'Eiffel Tower', '프랑스', 'France', 48.8584, 2.2945, 900, -25, 300, '에펠탑', 'Eiffel Tower'),
      s('콜로세움', 'Colosseum', '이탈리아', 'Italy', 41.8902, 12.4922, 700, -35, 30, '콜로세움', 'Colosseum'),
      s('기자 피라미드', 'Pyramids of Giza', '이집트', 'Egypt', 29.9792, 31.1342, 2200, -25, 220, '기자의 대피라미드', 'Great Pyramid of Giza'),
      s('부르즈 할리파', 'Burj Khalifa', '아랍에미리트', 'UAE', 25.1972, 55.2744, 1800, -15, 330, '부르즈 할리파', 'Burj Khalifa'),
      s('시드니 오페라 하우스', 'Sydney Opera House', '호주', 'Australia', -33.8568, 151.2153, 900, -28, 150, '시드니 오페라 하우스', 'Sydney Opera House'),
      s('자유의 여신상', 'Statue of Liberty', '미국', 'United States', 40.6892, -74.0445, 600, -20, 320, '자유의 여신상', 'Statue of Liberty'),
      s('마추픽추', 'Machu Picchu', '페루', 'Peru', -13.1631, -72.545, 1500, -25, 300, '마추픽추', 'Machu Picchu'),
    ],
  },
  {
    id: 'nature',
    ko: '대자연',
    en: 'Natural wonders',
    stops: [
      s('한라산 백록담', 'Hallasan', '대한민국', 'South Korea', 33.3617, 126.5292, 4500, -30, 0, '한라산', 'Hallasan'),
      s('에베레스트산', 'Mount Everest', '네팔·중국', 'Nepal / China', 27.9881, 86.925, 9000, -22, 200, '에베레스트산', 'Mount Everest'),
      s('그랜드캐니언', 'Grand Canyon', '미국', 'United States', 36.1069, -112.1129, 9000, -20, 20, '그랜드캐니언', 'Grand Canyon'),
      s('후지산', 'Mount Fuji', '일본', 'Japan', 35.3606, 138.7274, 14000, -18, 30, '후지산', 'Mount Fuji'),
      s('이과수 폭포', 'Iguazu Falls', '아르헨티나·브라질', 'Argentina / Brazil', -25.6953, -54.4367, 3000, -30, 90, '이구아수 폭포', 'Iguazu Falls'),
      s('마테호른', 'Matterhorn', '스위스·이탈리아', 'Switzerland / Italy', 45.9763, 7.6586, 7000, -18, 250, '마터호른', 'Matterhorn'),
    ],
  },
  {
    id: 'korea',
    ko: '대한민국 명소',
    en: 'Korea highlights',
    stops: [
      s('N서울타워', 'N Seoul Tower', '서울', 'Seoul', 37.5512, 126.9882, 1200, -25, 160, 'N서울타워', 'N Seoul Tower'),
      s('롯데월드타워', 'Lotte World Tower', '서울', 'Seoul', 37.5126, 127.1025, 1500, -18, 300, '롯데월드타워', 'Lotte World Tower'),
      s('불국사', 'Bulguksa', '경주', 'Gyeongju', 35.7901, 129.3321, 800, -35, 0, '불국사', 'Bulguksa'),
      s('해운대', 'Haeundae Beach', '부산', 'Busan', 35.1587, 129.1604, 2200, -25, 330, '해운대 해수욕장', 'Haeundae Beach'),
      s('성산일출봉', 'Seongsan Ilchulbong', '제주', 'Jeju', 33.4581, 126.9425, 1800, -28, 250, '성산 일출봉', 'Seongsan Ilchulbong'),
    ],
  },
];
