// Brand mark used by the full-screen 3D apps (simulator, explosion, earth). Since WHITE AEGIS 3.0 (approved
// 2026-11-30) it renders the official shield + A + orbit mark; the export name and props are kept so callers stay unchanged.
import AegisMark from '@/components/brand/AegisMark';

export default function FxLogo({ size = 30 }: { size?: number }) {
  return <AegisMark size={size} />;
}
