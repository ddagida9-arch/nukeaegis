// NUKE AEGIS official mark (WHITE AEGIS 3.0, approved 2026-11-30): shield + A + orbit.
// Same geometry as docs/brand/*.svg. Static (no animation), decorative by default — the brand text next to it names it.
type Variant = 'color' | 'onDark' | 'onBrand';
const PALETTE: Record<Variant, { shield: string; letter: string; orbit: string; dot: string }> = {
  color: { shield: '#2563EB', letter: '#FFFFFF', orbit: '#7C3AED', dot: '#0D9488' },
  onDark: { shield: '#3B82F6', letter: '#0F172A', orbit: '#A78BFA', dot: '#2DD4BF' },
  onBrand: { shield: '#FFFFFF', letter: '#2563EB', orbit: '#C4B5FD', dot: '#5EEAD4' },
};

export default function AegisMark({ size = 28, variant = 'color', title }: { size?: number; variant?: Variant; title?: string }) {
  const c = PALETTE[variant];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}
      aria-label={title} focusable="false" style={{ flex: 'none' }} data-aegis-mark>
      <path d="M32 4 55 12v18c0 15-9.6 25.6-23 30C18.6 55.6 9 45 9 30V12z" fill={c.shield} />
      <path fillRule="evenodd" d="M32 17 43.5 46h-6.2l-2.3-6.4h-6.1L26.7 46h-6.2zM30.6 34.6h2.8L32 30.4z" fill={c.letter} />
      <ellipse cx="32" cy="33" rx="28" ry="9.5" fill="none" stroke={c.orbit} strokeWidth="2.2" transform="rotate(-18 32 33)" strokeLinecap="round" strokeDasharray="120 14" />
      <circle cx="56.5" cy="25" r="3.2" fill={c.dot} stroke={c.shield === '#FFFFFF' ? '#2563EB' : '#FFFFFF'} strokeWidth="1.4" />
    </svg>
  );
}
