'use client';
// One navigation bar for every administration page of the integrated system.
const LINKS: [string, string][] = [
  ['/monitor/admin/site', '사이트 운영 · 방문 · 결제'],
  ['/monitor/admin/newsletter', '뉴스레터 및 SNS 관리'],
  ['/monitor/admin/media', 'AI MEDIA CENTER · 영상 제작'],
  ['/monitor/admin/safe72', 'SAFE72 콘텐츠·상품·문의'],
  ['/monitor/admin', '시스템 · 연결 상태 · 사용자'],
  ['/shelters/admin', '대피시설 DB'],
  ['/radiation/admin', '방사선·확산 자료'],
  ['/scenario/review', '시나리오 모델 검토'],
  ['/monitor/admin/reports', '보고서 자동화 · 훈련 결과'],
  ['/monitor', '← 통합 상황실'],
];
export default function AdminNav({ current }: { current: string }) {
  return (
    <nav aria-label="관리 메뉴" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4em', margin: '0.6em 0 1em' }}>
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={href === current ? 'page' : undefined}
          style={{ padding: '0.35em 0.8em', borderRadius: '0.35em', textDecoration: 'none', fontSize: '0.85em',
            border: `1px solid ${href === current ? '#2563eb' : '#e2e8f0'}`, color: href === current ? '#2563eb' : '#334155', background: '#ffffff' }}>
          {label}
        </a>
      ))}
    </nav>
  );
}
