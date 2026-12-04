import type { Metadata } from 'next';
import EmbedClient from '@/components/global-earth/EmbedClient';

// Minimal full-frame view for <iframe> embedding in non-Next.js homepages (?lang=en for English).
// Allowed parent origins are set by EARTH_EMBED_ALLOWED_ORIGINS (see next.config.ts; server edition).
export const metadata: Metadata = { title: '지구 탐색', robots: { index: false } };

export default function EarthEmbed() {
  return <EmbedClient />;
}
