import type { Metadata } from 'next';

export const metadata: Metadata = { title: '페이지를 찾을 수 없습니다', robots: { index: false } };
// Plain server component (works in the static edition's 404.html without any script).
export default function NotFound() {
  return (
    <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <div style={{ maxWidth: 520, textAlign: 'center', display: 'grid', gap: 12 }}>
        <p style={{ margin: 0, fontSize: 64, fontWeight: 800, letterSpacing: '0.04em', color: 'var(--accent-cyan)' }}>404</p>
        <h1 style={{ margin: 0, fontSize: 22 }}>페이지를 찾을 수 없습니다</h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>주소가 바뀌었거나 이 배포판에 없는 화면입니다. 서버가 필요한 화면(통합 상황실·결제·관리자)은 정적판에 들어 있지 않습니다.</p>
        <p style={{ margin: '8px 0 0', display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href="/dashboards" style={{ color: '#ffffff', background: 'var(--accent-cyan)', padding: '9px 16px', borderRadius: 8, fontWeight: 700, textDecoration: 'none' }}>전체 메뉴</a>
          <a href="/" style={{ color: 'var(--text-primary)', border: '1px solid var(--divider)', padding: '9px 16px', borderRadius: 8, textDecoration: 'none' }}>시뮬레이터</a>
        </p>
      </div>
    </main>
  );
}
