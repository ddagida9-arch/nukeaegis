// SAFE72 — sources and content metadata. Every safety text in SAFE72 names its sources, when it was written,
// when it was last reviewed, what it applies to and its limits (명령서 §11).
// The nuclear / radiation references are the same ones NUKE AEGIS already uses (backend/seed/scenario_reference.json).
import { SOURCES as BASE, type Source } from '../safety/guidance';

export type { Source };

export const SRC: Record<string, Source> = {
  ...BASE,
  ready_kit: { title: 'Build A Kit', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/kit' },
  ready_plan: { title: 'Make A Plan', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/plan' },
  ready_power: { title: 'Power Outages', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/power-outages' },
  ready_quake: { title: 'Earthquakes', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/earthquakes' },
  ready_flood: { title: 'Floods', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/floods' },
  ready_fire: { title: 'Home Fires / Wildfires', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/home-fires' },
  ready_heat: { title: 'Extreme Heat / Winter Weather', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/heat' },
  ready_pets: { title: 'Prepare Your Pets for Disasters', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/pets' },
  ready_car: { title: 'Car Safety / Winter Driving', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/car' },
  ready_seniors: { title: 'Older Adults', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/older-adults' },
  ready_kids: { title: 'Kids / Youth Preparedness', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/kids' },
  ready_pandemic: { title: 'Pandemic', org: 'Ready.gov (U.S. DHS)', year: 2026, url: 'https://www.ready.gov/pandemic' },
  safekorea_act: { title: '국민재난안전포털 — 국민행동요령(자연·사회재난·비상대비)', org: '행정안전부', year: 2026, url: 'https://www.safekorea.go.kr/' },
  safekorea_shelter: { title: '국민재난안전포털 — 대피소 찾기', org: '행정안전부', year: 2026, url: 'https://www.safekorea.go.kr/' },
  datagokr_shelter: { title: '공공데이터포털 — 민방위 대피시설', org: '행정안전부 · 공공데이터포털', year: 2026, url: 'https://www.data.go.kr/' },
  kdca: { title: '감염병 예방수칙', org: '질병관리청', year: 2026, url: 'https://www.kdca.go.kr/' },
  kma: { title: '날씨누리 — 기상특보', org: '기상청', year: 2026, url: 'https://www.weather.go.kr/' },
  nssc: { title: '원자력안전위원회 — 방사능 방재', org: '원자력안전위원회', year: 2026, url: 'https://www.nssc.go.kr/' },
  iaea_epr: { title: 'Emergency Preparedness and Response', org: 'IAEA', year: 2026, url: 'https://www.iaea.org/topics/emergency-preparedness-and-response-epr' },
  sphere: { title: 'The Sphere Handbook — Water supply standard 1: access and water quantity', org: 'Sphere Association', year: 2018, url: 'https://spherestandards.org/handbook/' },
  civil_water: { title: '민방위 비상급수시설 확보기준 (1인 1일 25 L: 음용수 9 L, 생활용수 16 L)', org: '행정안전부 민방위 · 지자체 민방위 시설 안내', year: 2026, url: 'https://www.yeonsu.go.kr/safety/headquarters/defense/facility.asp' },
  redcross_aid: { title: '응급처치 교육', org: '대한적십자사', year: 2026, url: 'https://www.redcross.or.kr/' },
};

/** Written / reviewed dates for the SAFE72 content shipped with this release. Operators update them in the admin. */
export const WRITTEN = '2026-11-30';
export const REVIEWED = '2026-11-30';

export type Meta = { sources: string[]; written: string; reviewed: string; scope: string; limits: string };
export const meta = (sources: string[], scope: string, limits: string): Meta => ({ sources, written: WRITTEN, reviewed: REVIEWED, scope, limits });

export const srcLine = (k: string) => { const s = SRC[k]; return s ? `${s.org}, 「${s.title}」` : k; };

export const DISCLAIMER = 'SAFE72는 재난 대비 교육·준비 지원 플랫폼입니다. 실제 비상 상황에서는 정부·지자체의 재난문자와 방송 안내를 먼저 따르세요. 긴급 신고 119 · 112.';
export const SCORE_NOTE = 'SAFE72 준비도 점수는 SAFE72 자체 점검 지표입니다. 실제 재난에서의 생존 확률이나 정부 인증 등급이 아닙니다.';
export const H72_NOTE = '72시간은 비상 준비의 기준 중 하나일 뿐이며, 모든 재난에서 72시간 동안 안전이 보장된다는 뜻이 아닙니다. 구조·지원이 더 늦어질 수 있으니 가정 비축으로 기간을 늘리세요.';
