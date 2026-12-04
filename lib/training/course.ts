// 단계별 대피 훈련 과정 "핵·방사능 비상 기본" (nuclear-basic-v1).
// Order follows the requested flow: 경보 → 실내 대피 → 정보 확인 → 대피.
// Content comes from the same references as the action guide (backend/seed/scenario_reference.json) and the
// civil-defence warning signals published by local government (인천광역시 안전누리집, 민방위 경보시설 안내).
// The instructor screen scores answers with this file; the server only stores the raw choices.
import { SOURCES } from '@/lib/safety/guidance';

export type Question = { id: string; q: string; easyQ?: string; choices: string[]; answer: number; why: string };
export type Step = { id: string; title: string; goal: string; points: string[]; easy: string[]; refs: string[]; questions: Question[] };
export type Course = { id: string; title: string; minutes: number; steps: Step[] };

export const EXTRA_SOURCES: Record<string, { org: string; title: string; url: string }> = {
  incheon_signal: { org: '인천광역시 (안전누리집)', title: '민방위 경보시설 — 민방공 경보 신호', url: 'https://www.incheon.go.kr/safe/SAFE050101' },
};

export const COURSE: Course = {
  id: 'nuclear-basic-v1',
  title: '핵·방사능 비상 기본 훈련',
  minutes: 20,
  steps: [
    {
      id: 'alert', title: '1. 경보 받기', goal: '경보의 종류와 신호를 알아듣고 바로 움직인다.',
      points: [
        '공습경보는 사이렌 파상음(1분, 소리가 오르내림)과 음성방송으로 알립니다. 경계경보·화생방경보·경보해제는 음성방송으로 알립니다.',
        '휴대폰 긴급재난문자, TV·라디오 방송도 함께 확인합니다.',
        '경보를 들으면 가장 가까운 지하시설이나, 건물 안에서 유리창이 없는 곳으로 바로 이동합니다.',
      ],
      easy: ['사이렌이 오르락내리락 울리면 공습경보예요.', '경보를 들으면 바로 지하나 창문 없는 곳으로 가세요.'],
      refs: ['incheon_signal', 'mois_video'],
      questions: [
        { id: 'alert-1', q: '공습경보 사이렌은 어떻게 울리나요?', easyQ: '공습경보 사이렌 소리는?', choices: ['1분 동안 일정한 높이로', '1분 동안 오르내리는 파상음', '울리지 않고 문자만 온다'], answer: 1,
          why: '공습경보는 사이렌 파상음(1분)과 음성방송으로 알립니다.' },
        { id: 'alert-2', q: '경보를 들었을 때 가장 먼저 할 일은?', easyQ: '경보를 들으면 먼저?', choices: ['창가에서 밖을 살핀다', '가까운 지하나 창문 없는 실내로 이동한다', 'SNS로 사실인지 확인한 뒤 움직인다'], answer: 1,
          why: '확인보다 대피가 먼저입니다. 이동한 뒤 공식 안내를 확인합니다.' },
      ],
    },
    {
      id: 'shelter', title: '2. 실내 대피', goal: '튼튼한 건물 안, 바깥과 나 사이에 벽이 많은 곳에 머문다.',
      points: [
        '가장 가까운 튼튼한 건물(벽돌·콘크리트)이나 지하로 들어갑니다. 낙진이 오기 전까지 보통 10분 이상 있습니다.',
        '창문과 외벽에서 떨어져 건물 중앙이나 지하에 머물고, 창문과 문을 닫습니다.',
        '공식 안내가 없으면 최소 24시간 머무는 것이 기본입니다. 바깥에 있던 덮지 않은 음식·물은 먹지 않습니다.',
        '밖에 있었다면 겉옷을 벗어 비닐에 밀봉하고 비누와 물로 씻습니다. 손 소독제로는 방사성 물질이 지워지지 않습니다.',
      ],
      easy: ['튼튼한 건물이나 지하로 들어가세요.', '창문에서 멀리, 건물 가운데에 있으세요.', '적어도 하루(24시간)는 안에 있으세요.', '밖에서 입은 옷은 비닐에 넣고, 비누로 씻으세요.'],
      refs: ['ready', 'fema2022', 'mois_video'],
      questions: [
        { id: 'shelter-1', q: '건물 안에서 가장 안전한 곳은?', easyQ: '건물 안 어디에 있을까요?', choices: ['창문 바로 옆', '지하나 건물 중앙, 외벽에서 먼 곳', '옥상'], answer: 1,
          why: '바깥과 나 사이에 벽과 흙이 많을수록 방사선을 더 잘 막습니다.' },
        { id: 'shelter-2', q: '밖에서 묻은 방사성 먼지를 없애는 방법으로 맞지 않는 것은?', easyQ: '몸을 깨끗이 하는 방법이 아닌 것은?', choices: ['겉옷을 벗어 비닐에 넣는다', '비누와 물로 씻는다', '손 소독제를 바른다'], answer: 2,
          why: '손 소독제는 방사성 물질을 제거하지 못합니다.' },
      ],
    },
    {
      id: 'info', title: '3. 정보 확인', goal: '공식 안내를 계속 듣고, 확인되지 않은 소문에 움직이지 않는다.',
      points: [
        '배터리·수동식 라디오와 긴급재난문자, TV 방송으로 정부 안내를 계속 듣습니다.',
        '공식 출처(정부·지자체)와 발송 시각을 확인합니다. 출처를 알 수 없는 SNS 글이나 메신저 소문으로 이동하지 않습니다.',
        '통신이 혼잡할 수 있으니 통화는 짧게, 가족과는 미리 정한 연락 방법을 씁니다.',
      ],
      easy: ['라디오와 재난문자로 정부 안내를 들으세요.', '누가 보냈는지 모르는 소문은 믿지 마세요.'],
      refs: ['ready', 'safekorea'],
      questions: [
        { id: 'info-1', q: '"○○로 대피하래요"라는 출처 없는 메신저 글을 받았다면?', easyQ: '모르는 사람이 보낸 대피 글을 받으면?', choices: ['바로 그곳으로 간다', '재난문자·방송 등 공식 안내를 확인한다', '다른 사람에게 퍼뜨린다'], answer: 1,
          why: '공식 출처와 발송 시각을 확인한 안내만 따릅니다.' },
        { id: 'info-2', q: '정전과 통신 장애가 있을 때 정부 안내를 들을 수 있는 것은?', easyQ: '전기가 끊기면 안내를 어떻게 들을까요?', choices: ['배터리·수동식 라디오', '와이파이 스피커', '데스크톱 컴퓨터'], answer: 0,
          why: '건전지나 손잡이로 돌리는 라디오는 전기가 없어도 방송을 들을 수 있습니다.' },
      ],
    },
    {
      id: 'evacuate', title: '4. 대피', goal: '공식 대피 지시가 있을 때만, 지정된 곳으로 안전하게 이동한다.',
      points: [
        '통제구역이 아니고 정부가 대피를 지시하면, 안내된 방향과 지정 대피소로 신속히 이동합니다.',
        '이동할 때는 비닐·옷 등으로 피부 노출을 줄입니다.',
        '가족과 미리 정한 집결 장소와 비상연락 방법을 따릅니다. 통제·위험 지역 안내와 현장 요원의 지시가 지도 앱보다 우선합니다.',
      ],
      easy: ['정부가 대피하라고 하면 그때 움직이세요.', '비닐이나 옷으로 피부를 가리세요.', '가족과 정한 곳에서 만나세요.'],
      refs: ['fema2022', 'ready', 'mois_video'],
      questions: [
        { id: 'evac-1', q: '실내 대피 중 언제 밖으로 이동하나요?', easyQ: '언제 밖으로 나갈까요?', choices: ['방송이 조용해지면 바로', '공식 대피 지시가 있을 때', '배가 고플 때'], answer: 1,
          why: '낙진은 시간이 지나며 약해지므로, 지시 없이 일찍 나가면 노출이 커질 수 있습니다.' },
        { id: 'evac-2', q: '지도 앱의 길 안내와 현장 통제 요원의 지시가 다를 때는?', easyQ: '앱과 요원의 말이 다르면?', choices: ['지도 앱을 따른다', '현장 요원의 지시를 따른다', '아무 길이나 간다'], answer: 1,
          why: '현장 통제 정보가 가장 최신입니다. 앱 경로는 참고용입니다.' },
      ],
    },
  ],
};

export const allQuestions = (c: Course = COURSE) => c.steps.flatMap((s) => s.questions);

export function refLine(k: string): string {
  const s = SOURCES[k] ?? EXTRA_SOURCES[k];
  return s ? `${s.org}, 「${s.title}」` : k;
}

/** Score answers {qid: choice} → percent correct over answered/total, per step. */
export function score(answers: Record<string, number>, c: Course = COURSE) {
  const steps = c.steps.map((st, i) => {
    const qs = st.questions;
    const answered = qs.filter((q) => q.id in answers).length;
    const correct = qs.filter((q) => answers[q.id] === q.answer).length;
    return { step: i, title: st.title, answered, correct, total: qs.length };
  });
  const total = steps.reduce((a, s) => a + s.total, 0);
  const correct = steps.reduce((a, s) => a + s.correct, 0);
  return { steps, correct, total, percent: total ? Math.round((correct / total) * 1000) / 10 : 0 };
}
