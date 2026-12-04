'use client';
// Sound settings for the 3.0 page: nuclear-danger siren first, then the explosion sound.
import styles from './explosion.module.css';
import Icon from '@/components/earth/Icon';
import { ALERT_LENGTHS, EXPLOSION_LABELS, type ExplosionSoundId, type SoundSettings as S } from '@/lib/sound/bank';
import type { Lang } from './types';
import type { Dict } from './i18n';

type Props = { snd: S; t: Dict; lang: Lang; onChange: (p: Partial<S>) => void; onTest: (k: 'siren' | ExplosionSoundId) => void };

export default function SoundSettings({ snd, t, lang, onChange, onTest }: Props) {
  return (
    <fieldset className={styles.fieldset}>
      <legend>{t.sndSet}</legend>
      <label className={styles.switch}>
        <input type="checkbox" id="sndEnabled" checked={snd.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
        <span>{t.sound}: {snd.enabled ? t.soundOn : t.soundOff}</span>
      </label>
      {!snd.enabled && <p className={styles.help}>{t.sndOffHint}</p>}
      <label className={styles.switch}>
        <input type="checkbox" id="sndAlert" checked={snd.alert} onChange={(e) => onChange({ alert: e.target.checked })} />
        <span>{t.sndAlert}</span>
      </label>
      <div className={styles.typeGrid} style={{ gridTemplateColumns: 'repeat(4,1fr)' }} role="radiogroup" aria-label={t.sndAlertLen}>
        {ALERT_LENGTHS.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={snd.alertSec === n} disabled={!snd.alert} className={`${styles.btn} ${snd.alertSec === n ? styles.on : ''}`} onClick={() => onChange({ alertSec: n })}>{n === 0 ? t.sndFull : `${n} ${t.sec}`}</button>
        ))}
      </div>
      <div className={styles.field}>
        <label htmlFor="sndExp">{t.sndExp}</label>
        <select id="sndExp" value={snd.explosion} onChange={(e) => onChange({ explosion: e.target.value as ExplosionSoundId })}>
          {(Object.keys(EXPLOSION_LABELS) as ExplosionSoundId[]).map((k) => <option key={k} value={k}>{EXPLOSION_LABELS[k][lang]} · {EXPLOSION_LABELS[k].sec} {t.sec}</option>)}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor="sndVol">{t.sndVol} · {Math.round(snd.volume * 100)}%</label>
        <input type="range" id="sndVol" min={0} max={100} value={Math.round(snd.volume * 100)} onChange={(e) => onChange({ volume: +e.target.value / 100 })} />
      </div>
      <div className={styles.typeGrid}>
        <button type="button" className={styles.btn} disabled={!snd.enabled} onClick={() => onTest('siren')}><Icon name="warn" size={14} /> {t.sndTestA}</button>
        <button type="button" className={styles.btn} disabled={!snd.enabled} onClick={() => onTest(snd.explosion)}><Icon name="blast" size={14} /> {t.sndTestE}</button>
      </div>
    </fieldset>
  );
}
