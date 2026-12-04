'use client';
// Civil-defence education content, written from official public guidance.
// It never judges whether a specific place is safe; it points to official agencies.
import styles from './explosion.module.css';
import type { Lang } from './types';

const CONTENT: Record<Lang, { h: string; p: string[] }[]> = {
  ko: [
    { h: '공중폭발과 지표면폭발의 차이 (개념)', p: [
      '공중폭발은 화구가 땅에 닿지 않는 높이에서 일어나 흙과 잔해가 적게 빨려 올라가므로, 폭발 지점 주변에 떨어지는 국지 낙진이 상대적으로 적습니다. 대신 빛·열·폭풍이 넓은 지역에 영향을 줄 수 있습니다.',
      '지표면폭발은 많은 흙과 잔해가 방사성 물질과 섞여 하늘로 올라갔다가 바람을 따라 떨어지므로, 바람이 부는 쪽으로 낙진 위험이 커집니다.',
    ] },
    { h: '폭발재난 시 실내 대피 원칙', p: [
      '들어가기: 섬광을 보거나 경보가 울리면 즉시 가장 가까운 튼튼한 건물 안으로 들어가세요. 지하나 건물 중심부, 창문에서 먼 곳이 좋습니다.',
      '머무르기: 공식 안내가 있을 때까지 실내에 머무르세요. 이동이 오히려 노출을 늘릴 수 있습니다.',
      '정보 확인: 재난문자, 라디오, TV, 국민재난안전포털의 공식 안내를 따르세요.',
    ] },
    { h: '낙진에 관한 기본 정보', p: [
      '낙진은 방사성 물질이 섞인 먼지와 재로, 바람을 따라 이동해 수십~수백 km 떨어진 곳에도 내려앉을 수 있습니다.',
      '방사선은 처음 몇 시간 동안 가장 강하고 시간이 지나며 빠르게 약해집니다. 그래서 초기에 실내에 머무르는 것이 가장 중요합니다.',
    ] },
    { h: '방사선 노출을 줄이는 원칙', p: [
      '시간: 바깥에 있는 시간을 줄입니다. 거리: 오염된 곳에서 멀어집니다. 차폐: 두꺼운 콘크리트·벽돌·흙이 많을수록 좋습니다.',
      '밖에 있었다면 겉옷을 벗어 밀봉하고, 샤워나 물수건으로 노출된 피부와 머리카락을 씻으세요. 문지르거나 긁지 마세요.',
      '밀봉된 식품과 병에 든 물을 먹고, 공식 지시가 없으면 약(요오드제 등)을 임의로 먹지 마세요.',
    ] },
    { h: '대피시설의 역할', p: [
      '지하철역, 지하주차장, 지하상가, 정부지원 대피시설 같은 지하 공간은 흙과 콘크리트가 방사선을 막아 실외보다 노출을 크게 줄여 줍니다.',
      '평소에 집·직장 근처 민방위 대피시설 위치를 국민재난안전포털이나 안전디딤돌 앱에서 확인해 두세요.',
    ] },
  ],
  en: [
    { h: 'Airburst vs. surface burst (concept)', p: [
      'An airburst happens high enough that the fireball does not touch the ground, so far less soil and debris is drawn up and local fallout is relatively small. Light, heat and blast can still affect a wide area.',
      'A surface burst mixes large amounts of soil and debris with radioactive material, lifts it into the cloud and lets it fall back downwind, so fallout risk grows in the direction the wind blows.',
    ] },
    { h: 'Shelter indoors', p: [
      'Get inside: after a flash or an alert, go into the nearest sturdy building at once. A basement or the middle of the building, away from windows, is best.',
      'Stay inside until officials say otherwise. Moving around can increase your exposure.',
      'Stay tuned: follow official alerts, radio, TV and emergency agency websites.',
    ] },
    { h: 'Fallout basics', p: [
      'Fallout is dust and ash carrying radioactive material. Wind can carry it tens to hundreds of kilometres before it settles.',
      'Radiation is strongest in the first hours and drops quickly over time, which is why staying inside early matters most.',
    ] },
    { h: 'Reduce radiation exposure', p: [
      'Time: spend less time outside. Distance: move away from contamination. Shielding: more concrete, brick or earth between you and the outside is better.',
      'If you were outside, remove and bag outer clothing and wash exposed skin and hair with a shower or wet cloth. Do not scrub or scratch.',
      'Eat sealed food and bottled water. Do not take medicines such as potassium iodide unless officials tell you to.',
    ] },
    { h: 'What shelters do', p: [
      'Underground spaces such as subway stations, parking garages, underground malls and government shelters put soil and concrete between you and radiation, cutting exposure far below outdoor levels.',
      'Look up the civil-defence shelters near your home and work in advance.',
    ] },
  ],
};

const LINKS: { name: Record<Lang, string>; url: string }[] = [
  { name: { ko: '국민재난안전포털 (행정안전부)', en: 'Korea National Disaster Safety Portal' }, url: 'https://www.safekorea.go.kr' },
  { name: { ko: '행정안전부', en: 'Ministry of the Interior and Safety (Korea)' }, url: 'https://www.mois.go.kr' },
  { name: { ko: '원자력안전위원회', en: 'Nuclear Safety and Security Commission (Korea)' }, url: 'https://www.nssc.go.kr' },
  { name: { ko: 'CDC — 방사선 비상시 행동요령 (영문)', en: 'CDC — What to do in radiation emergencies' }, url: 'https://www.cdc.gov/radiation-emergencies/response/' },
  { name: { ko: 'CDC — 방사선 비상 대비 (영문)', en: 'CDC — Preparing for a radiation emergency' }, url: 'https://www.cdc.gov/radiation-emergencies/safety/' },
  { name: { ko: 'Ready.gov — 방사선 비상 (영문)', en: 'Ready.gov — Radiation emergencies' }, url: 'https://www.ready.gov/radiation' },
];

export default function CivilDefenseInfoPanel({ lang }: { lang: Lang }) {
  return (
    <div className={styles.info}>
      <p className={styles.notice}>
        {lang === 'ko'
          ? '이 정보는 공식 기관의 공개 지침을 요약한 교육 자료입니다. 이 시각화는 특정 위치의 실제 안전 여부를 판정하지 않습니다. 실제 상황에서는 반드시 공식 기관의 안내를 따르세요.'
          : 'This summarises public guidance from official agencies for education. The visualization does not judge whether any real place is safe. In a real emergency, always follow official instructions.'}
      </p>
      {CONTENT[lang].map((s) => (
        <section key={s.h}>
          <h4>{s.h}</h4>
          {s.p.map((p) => <p key={p}>{p}</p>)}
        </section>
      ))}
      <section>
        <h4>{lang === 'ko' ? '공식 재난안전기관' : 'Official agencies'}</h4>
        <ul className={styles.links}>
          {LINKS.map((l) => (
            <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.name[lang]} ↗</a><small>{l.url.replace('https://', '')}</small></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
