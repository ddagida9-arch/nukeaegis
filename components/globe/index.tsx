'use client';
import dynamic from 'next/dynamic';

// 지도 라이브러리(MapLibre·Cesium)는 브라우저에서만 불러옵니다.
const Globe = dynamic(() => import('./GlobeApp'), { ssr: false, loading: () => <div style={{ position: 'fixed', inset: 0, display: 'grid', placeContent: 'center', background: '#060d19', color: '#c7d4e6' }}>지구본을 준비하는 중…</div> });
export default Globe;
