'use client';
// "읽어 주기" — shown when 표시 설정 › 음성 안내 is on. Uses the browser's speech synthesis (nothing leaves the device).
import { useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { canSpeak, speak, stopSpeaking } from '@/lib/prefs/speech';
import s from './safety.module.css';

export default function ReadAloud({ text, label = '읽어 주기', force = false }: { text: () => string; label?: string; force?: boolean }) {
  const [p] = usePrefs();
  const [on, setOn] = useState(false);
  const [ok, setOk] = useState(true);
  useEffect(() => setOk(canSpeak()), []);
  useEffect(() => () => { stopSpeaking(); }, []);
  if (!p.voice && !force) return null;
  if (!ok) return <span className={s.fine}>이 브라우저는 음성 읽기를 지원하지 않습니다.</span>;
  return on ? (
    <button type="button" className={s.btn} onClick={() => { stopSpeaking(); setOn(false); }} data-read-aloud="stop"><Square size={16} aria-hidden="true" /> 읽기 멈춤</button>
  ) : (
    <button type="button" className={s.btn} onClick={() => setOn(speak(text(), 'ko-KR', () => setOn(false)))} data-read-aloud="start"><Volume2 size={18} aria-hidden="true" /> {label}</button>
  );
}
