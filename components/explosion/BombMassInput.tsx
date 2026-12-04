'use client';
import { useEffect, useState } from 'react';
import styles from './explosion.module.css';
import { MASS, SCALE_LEGEND, relativeScale, validateMass } from '@/lib/explosion/logic';
import type { Dict } from './i18n';

type Props = { value: number; onChange: (kg: number) => void; t: Dict; lang: string };

// slider works on a log scale so 1 kg … 100,000 kg are all reachable
const toSlider = (kg: number) => Math.round((Math.log10(kg) / Math.log10(MASS.max)) * 1000);
const fromSlider = (s: number) => {
  const kg = Math.pow(10, (s / 1000) * Math.log10(MASS.max));
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(kg)) - 1));
  return Math.max(MASS.min, Math.min(MASS.max, Math.round(kg / p) * p));
};

/** BOMB MASS (kg). Mass only changes the virtual display size of the generic model. */
export default function BombMassInput({ value, onChange, t, lang }: Props) {
  const [text, setText] = useState(String(value));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setText(String(value)), [value]);
  const commit = (raw: string) => {
    const v = validateMass(raw);
    setErr(v.error === 'min' ? t.errMin : v.error === 'max' ? t.errMax : v.error === 'nan' || v.error === 'empty' ? t.errNan : null);
    setText(String(v.value));
    onChange(v.value);
  };
  const rel = relativeScale(value);
  return (
    <div className={styles.field}>
      <label htmlFor="bombMass">{t.mass}</label>
      <div className={styles.numRow}>
        <input id="bombMass" inputMode="numeric" value={text} aria-invalid={!!err} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)} />
        <span className={styles.unit}>kg</span>
      </div>
      <input type="range" id="bombMassRange" aria-label={t.mass} min={0} max={1000} value={toSlider(value)} onChange={(e) => { setErr(null); onChange(fromSlider(Number(e.target.value))); }} />
      <p className={err ? styles.err : styles.help}>{err ?? `${MASS.min.toLocaleString(lang)}–${MASS.max.toLocaleString(lang)} kg`}</p>
      <div className={styles.relRow}>
        <span>{t.rel}</span>
        <b>{rel.toFixed(2)}×</b>
      </div>
      <figure className={styles.legend}>
        <figcaption>{t.legend}</figcaption>
        <div className={styles.legendBars}>
          {SCALE_LEGEND.map(({ kg, rel: r }) => (
            <div key={kg} className={`${styles.legendItem} ${Math.abs(r - rel) < 1e-9 || (value >= kg && value < kg * 10) ? styles.on : ''}`}>
              <i style={{ height: `${(r / 3) * 44 + 4}px` }} />
              <small>{kg >= 1000 ? `${kg / 1000}t` : `${kg}kg`}</small>
              <small>{r.toFixed(1)}×</small>
            </div>
          ))}
        </div>
        <p className={styles.help}>{t.legendNote}</p>
      </figure>
    </div>
  );
}
