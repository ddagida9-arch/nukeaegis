// Voice guidance with the browser's built-in speech synthesis (Web Speech API). Nothing is sent to a server.
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

export function speak(text: string, lang = 'ko-KR', onEnd?: () => void): boolean {
  if (!canSpeak()) return false;
  const s = window.speechSynthesis;
  s.cancel();
  // long texts are split into sentences: some engines stop after ~200 characters
  const parts = text.replace(/\s+/g, ' ').split(/(?<=[.!?。])\s+/).filter(Boolean);
  parts.forEach((t, i) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = lang;
    u.rate = 0.95;
    const v = s.getVoices().find((x) => x.lang?.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    if (v) u.voice = v;
    if (i === parts.length - 1 && onEnd) u.onend = onEnd;
    s.speak(u);
  });
  return true;
}

export const stopSpeaking = () => canSpeak() && window.speechSynthesis.cancel();
