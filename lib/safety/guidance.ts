// Action guidance shared by 지금 할 일 · 훈련 · 정적판. Single source: backend/seed/scenario_reference.json
// (행정안전부 비상시 국민행동요령, Ready.gov, FEMA, CDC — each item keeps its references).
// EASY = 쉬운 한국어 versions of the same steps (shorter sentences, everyday words), shown when 표시 설정 › 쉬운 한국어 is on.
import ref from '../../backend/seed/scenario_reference.json';

export type Action = { phase: string; title_ko: string; items_ko: string[]; refs: string[] };
export type Source = { title: string; org: string; year?: number; url: string };

export const ACTIONS = (ref as { actions: Action[] }).actions;
export const SOURCES = (ref as unknown as { sources: Record<string, Source> }).sources;

export const EASY: Record<string, { title: string; items: string[] }> = {
  warning: { title: '경보가 울리면', items: ['바로 건물 안이나 지하로 가세요.', '창문이 없는 곳이 좋아요.'] },
  flash: { title: '번쩍이는 빛을 보면', items: ['바로 바닥에 엎드리세요.', '눈과 귀를 막고, 입은 벌리세요.'] },
  after_blast: { title: '충격이 지나가면', items: ['빨리 건물 안으로 들어가세요.', '창문과 바깥 벽에서 멀리 떨어지세요.', '창문과 문을 닫으세요.'] },
  fallout: { title: '낙진(방사성 먼지)을 피하려면', items: ['10분 안에 튼튼한 건물이나 지하로 들어가세요.', '정부 안내 방송을 들으세요.'] },
  shelter: { title: '건물 안에서 기다릴 때', items: ['적어도 24시간은 안에 있으세요. 정부가 다르게 말하면 그 말을 따르세요.', '밖에 있던 음식과 물은 먹지 마세요.', '라디오로 안내를 계속 들으세요.'] },
  decon: { title: '몸 씻기', items: ['밖에서 입은 옷을 벗어서 비닐에 넣고 묶으세요.', '비누와 물로 씻으세요. 손 소독제로는 안 지워져요.'] },
};

export const INDOOR_PHASES = ['after_blast', 'fallout', 'shelter', 'decon'];
export const indoorActions = () => ACTIONS.filter((a) => INDOOR_PHASES.includes(a.phase));
export const sourceLine = (k: string) => {
  const s = SOURCES[k];
  return s ? `${s.org}, 「${s.title}」` : k;
};
