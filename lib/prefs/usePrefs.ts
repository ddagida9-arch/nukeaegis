'use client';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PREFS, PREFS_EVENT, readPrefs, writePrefs, type Prefs } from './prefs';

/** Current display preferences; updates when any component changes them. */
export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const [p, setP] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => {
    setP(readPrefs());
    const on = (e: Event) => setP((e as CustomEvent<Prefs>).detail);
    window.addEventListener(PREFS_EVENT, on);
    return () => window.removeEventListener(PREFS_EVENT, on);
  }, []);
  const update = useCallback((patch: Partial<Prefs>) => writePrefs({ ...readPrefs(), ...patch }), []);
  return [p, update];
}
