'use client';
import styles from './explosion.module.css';
import type { ExplosionType } from './types';
import type { Dict } from './i18n';

type Props = { value: ExplosionType; onChange: (t: ExplosionType) => void; t: Dict };

/** AIRBURST / SURFACE BURST toggle. */
export default function ExplosionTypeSelector({ value, onChange, t }: Props) {
  return (
    <fieldset className={styles.fieldset}>
      <legend>{t.type}</legend>
      <div className={styles.typeGrid} role="radiogroup">
        {(['airburst', 'surface'] as ExplosionType[]).map((k) => (
          <label key={k} className={`${styles.typeCard} ${value === k ? styles.on : ''}`}>
            <input type="radio" name="explosionType" value={k} checked={value === k} onChange={() => onChange(k)} />
            <svg viewBox="0 0 64 40" aria-hidden="true">
              <rect x="0" y="34" width="64" height="6" fill="currentColor" opacity="0.35" />
              {k === 'airburst' ? (
                <>
                  <line x1="32" y1="12" x2="32" y2="34" stroke="currentColor" strokeDasharray="3 3" />
                  <circle cx="32" cy="10" r="7" fill="#2ee6ff" />
                </>
              ) : (
                <path d="M18 34a14 14 0 0 1 28 0z" fill="#2ee6ff" />
              )}
            </svg>
            <span>{k === 'airburst' ? t.airburst : t.surface}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
