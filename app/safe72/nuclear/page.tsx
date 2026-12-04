import Nuclear from '@/components/safe72/Nuclear';
import JsonLd from '@/components/safe72/JsonLd';
import { NUCLEAR_TOPICS } from '@/lib/safe72/nuclear';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('핵·방사능 재난 대비', '핵 경보 시 초기 행동, 실내 대피, 방사성 오염 저감, 대피시설과 핵방호시설의 차이 — 공식 출처 기반.', '/safe72/nuclear/');
export default function Page() {
  const faq = NUCLEAR_TOPICS.find((t) => t.id === 'faq')!;
  return (<>
    <JsonLd data={{ '@type': 'FAQPage', mainEntity: faq.body.map((l) => { const [q, a] = l.split(' — '); return { '@type': 'Question', name: q.replace(/^Q\. /, ''), acceptedAnswer: { '@type': 'Answer', text: a } }; }) }} />
    <Nuclear />
  </>);
}
