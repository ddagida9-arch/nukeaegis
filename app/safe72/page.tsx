import Home from '@/components/safe72/Home';
import JsonLd from '@/components/safe72/JsonLd';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('SAFE72 생존배낭 · 생존 준비 플랫폼', '당신의 가족은 지금 당장 72시간을 버틸 준비가 되어 있는가? 생존 준비도 진단, 맞춤 생존배낭, 핵·방사능 재난 대비, 대피시설 찾기, 무료 자료.', '/safe72/');
export default function Page() {
  return (<>
    <JsonLd data={{ '@type': 'WebPage', name: 'SAFE72 생존 준비 플랫폼', inLanguage: 'ko', description: '핵·전쟁·재난 대비 생존 준비 진단과 맞춤 생존배낭 계획', isPartOf: { '@type': 'WebSite', name: 'NUKE AEGIS' } }} />
    <Home />
  </>);
}
