'use client';
// /earth/embed reads ?lang in the browser so the page can be exported as a static file.
import { useEffect, useState } from 'react';
import GlobalEarthExplorer from '@/components/global-earth';

export default function EmbedClient() {
  const [lang, setLang] = useState<'ko' | 'en' | null>(null);
  useEffect(() => setLang(new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'ko'), []);
  return lang ? <GlobalEarthExplorer height="100dvh" lang={lang} /> : null;
}
