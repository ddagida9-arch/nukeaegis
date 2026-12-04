'use client';
import { useEffect, useState } from 'react';
import styles from './explosion.module.css';
import { HEIGHT, validateHeight } from '@/lib/explosion/logic';
import type { Dict } from './i18n';

type Props = { value: number; disabled: boolean; onChange: (m: number) => void; t: Dict; lang: string };

/** AIRBURST HEIGHT (m AGL): number field + slider with validation. Disabled for a surface burst. */
export default function AirburstHeightInput({ value, disabled, onChange, t, lang }: Props) {
  const [text, setText] = useState(String(value));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setText(String(value)), [value]);
  const commit = (raw: string) => {
    const v = validateHeight(raw);
    setErr(v.error === 'min' ? t.errMin : v.error === 'max' ? t.errMax : v.error === 'nan' || v.error === 'empty' ? t.errNan : null);
    setText(String(v.value));
    onChange(v.value);
  };
  return (
    <div className={`${styles.field} ${disabled ? styles.disabled : ''}`}>
      <label htmlFor="airburstHeight">{t.height}</label>
      <div className={styles.numRow}>
        <input
          id="airburstHeight"
          inputMode="numeric"
          value={disabled ? '0' : text}
          disabled={disabled}
          aria-invalid={!!err}
          aria-describedby="airburstHeightHelp"
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
        />
        <span className={styles.unit}>m</span>
      </div>
      <input
        type="range"
        id="airburstHeightRange"
        aria-label={t.height}
        min={HEIGHT.min}
        max={HEIGHT.max}
        step={50}
        value={disabled ? 0 : value}
        disabled={disabled}
        onChange={(e) => { setErr(null); onChange(Number(e.target.value)); }}
      />
      <div className={styles.scaleRow}><span>0</span><span>5,000</span><span>10,000</span><span>15,000</span><span>20,000 m</span></div>
      <p id="airburstHeightHelp" className={err ? styles.err : styles.help}>
        {disabled ? t.heightOff : err ?? `${HEIGHT.min.toLocaleString(lang)}–${HEIGHT.max.toLocaleString(lang)} m`}
      </p>
    </div>
  );
}
