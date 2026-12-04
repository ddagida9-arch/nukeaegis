'use client';
// /terms — 이용약관 초안. The site had no terms page; this draft only states how the service already works (education
// use, official alerts first, newsletter, paid reports in the server edition) and is marked as a draft until the
// operator adds company details and has it reviewed. Nothing here invents a legal entity, address or contact.
import SitePage, { s } from './SitePage';

const ARTICLES: [string, string[]][] = [
  ['제1조 (목적)', ['이 약관은 NUKE AEGIS(이하 "서비스")를 이용하는 조건과 절차, 운영자와 이용자의 권리·의무를 정합니다.']],
  ['제2조 (서비스의 성격)', [
    '서비스는 핵재난·전쟁·기후위기·재난안전에 관한 교육·훈련·정보 제공을 위한 플랫폼입니다.',
    '시뮬레이션의 피해·낙진·수치는 공개 문헌에 근거한 근사 결과이며, 실제 피해 예측·대피시설 인증·비상 의사결정의 근거로 쓸 수 없습니다.',
    '서비스는 공식 재난경보가 아닙니다. 실제 비상 상황에서는 정부·지자체의 재난문자와 방송 안내를 먼저 따르십시오.']],
  ['제3조 (이용)', [
    '대부분의 기능은 가입 없이 이용할 수 있습니다. 시뮬레이션 입력값과 결과는 서버에 저장하지 않습니다.',
    '이용자는 서비스를 다른 사람을 위협하거나 공격을 계획·최적화하는 목적으로 이용해서는 안 됩니다.']],
  ['제4조 (뉴스레터)', [
    '뉴스레터는 이메일 주소와 개인정보 수집·이용 동의로 신청하며, 이메일 인증을 마쳐야 발송됩니다.',
    '뉴스레터 신청에는 개인정보 수집·이용 동의와 광고성 정보 이메일 수신 동의가 모두 필요합니다. 이용자는 메일 아래 링크로 언제든 구독을 해지하거나 광고성 정보 수신을 철회할 수 있으며, 철회 후에는 광고성 정보가 없는 뉴스레터만 받습니다. 뉴스레터 미구독 및 수신 동의 거부에 따른 다른 웹사이트 서비스 이용 제한은 없습니다.',
    '뉴스레터의 각 기사는 출처와 원문 링크를 표시하며, 사실·분석·의견·전망을 구분합니다.']],
  ['제5조 (유료 보고서)', ['서버판에서 제공하는 유료 분석 보고서의 가격, 결제, 환불은 결제 화면과 관련 법령에 따릅니다.']],
  ['제6조 (외부 서비스)', ['지도·기상·SNS 등 외부 서비스로의 연결은 해당 서비스의 약관과 개인정보 처리방침을 따릅니다.']],
  ['제7조 (책임의 한계)', ['운영자는 공개 자료의 지연·오류, 외부 서비스의 장애로 생긴 손해에 대해 관련 법령이 허용하는 범위에서 책임을 지지 않습니다. 다만 운영자의 고의 또는 중대한 과실로 인한 손해는 그렇지 않습니다.']],
  ['제8조 (약관의 변경)', ['약관을 바꿀 때에는 시행일과 변경 내용을 시행 7일 전(이용자에게 불리한 변경은 30일 전)부터 서비스에 공지합니다.']],
];

export default function TermsPage() {
  return (
    <SitePage subtitle="이용약관" width={820}>
      <article className={`${s.panel} ${s.doc}`} data-terms>
        <h1 style={{ margin: 0, fontSize: 24 }}>이용약관</h1>
        <div className={s.unavail} role="note">초안입니다. 운영자는 공개 전에 사업자명·대표자·주소·연락처·시행일을 넣고 법률 검토를 받아야 합니다.</div>
        {ARTICLES.map(([h, ps]) => (<section key={h}><h2>{h}</h2>{ps.map((p) => <p key={p}>{p}</p>)}</section>))}
        <p className={s.muted}>개인정보 처리에 관한 내용은 <a href="/privacy/" style={{ color: 'var(--d-active)' }}>개인정보처리방침</a>을 따릅니다.</p>
      </article>
    </SitePage>
  );
}
