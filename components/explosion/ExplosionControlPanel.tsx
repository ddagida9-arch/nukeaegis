'use client';
// Right-hand "EXPLOSION VISUALIZATION CONTROL" panel: inputs, model info and civil-defence tabs.
// On phones it becomes a bottom sheet and also hosts the location tab.
import { useState, type ReactNode } from 'react';
import styles from './explosion.module.css';
import ExplosionTypeSelector from './ExplosionTypeSelector';
import AirburstHeightInput from './AirburstHeightInput';
import BombMassInput from './BombMassInput';
import CivilDefenseInfoPanel from './CivilDefenseInfoPanel';
import SoundSettings from './SoundSettings';
import type { ExplosionSoundId, SoundSettings as Snd } from '@/lib/sound/bank';
import { effectiveAgl, fmtInt, relativeScale } from '@/lib/explosion/logic';
import type { ExplosionState, ExplosionType, Lang, ModelView } from './types';
import type { Dict } from './i18n';

type Tab = 'location' | 'control' | 'model' | 'info';
type Props = {
  state: ExplosionState;
  t: Dict;
  lang: Lang;
  view: ModelView;
  terrainHeight: number | null;
  locationSlot: ReactNode;
  onType: (t: ExplosionType) => void;
  onHeight: (m: number) => void;
  onMass: (kg: number) => void;
  onToggle: (k: 'showBombModel' | 'showHeightLine', v: boolean) => void;
  onView: (v: Partial<ModelView>) => void;
  snd: Snd;
  onSnd: (p: Partial<Snd>) => void;
  onSndTest: (k: 'siren' | ExplosionSoundId) => void;
};

export default function ExplosionControlPanel({ state, t, lang, view, terrainHeight, locationSlot, onType, onHeight, onMass, onToggle, onView, snd, onSnd, onSndTest }: Props) {
  const [tab, setTab] = useState<Tab>('control');
  const tabs: [Tab, string][] = [['location', t.location], ['control', t.tabControl], ['model', t.tabModel], ['info', t.tabInfo]];
  return (
    <aside className={`${styles.right} fx-hud`} aria-label={t.panel}>
      <div className={styles.panelTitle}>{t.panel}</div>
      <nav className={styles.tabs} role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`${tab === k ? styles.act : ''} ${k === 'location' ? styles.mobileOnly : ''}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>
      <div className={styles.body}>
        {tab === 'location' && <div>{locationSlot}</div>}
        {tab === 'control' && (
          <>
            <ExplosionTypeSelector value={state.explosionType} onChange={onType} t={t} />
            <AirburstHeightInput value={state.airburstHeight} disabled={state.explosionType === 'surface'} onChange={onHeight} t={t} lang={lang} />
            <BombMassInput value={state.bombMass} onChange={onMass} t={t} lang={lang} />
            <dl className={styles.kv}>
              <dt>{t.lat}</dt><dd>{state.latitude.toFixed(5)}°</dd>
              <dt>{t.lon}</dt><dd>{state.longitude.toFixed(5)}°</dd>
              <dt>{t.terrain}</dt><dd>{terrainHeight === null ? t.terrainNa : `${fmtInt(terrainHeight, lang)} m`}</dd>
              <dt>{t.agl}</dt><dd>{fmtInt(effectiveAgl(state), lang)} m</dd>
            </dl>
            <label className={styles.switch}><input type="checkbox" id="showBombModel" checked={state.showBombModel} onChange={(e) => onToggle('showBombModel', e.target.checked)} /><span>{t.showModel}</span></label>
            <label className={`${styles.switch} ${state.explosionType === 'surface' ? styles.disabled : ''}`}><input type="checkbox" id="showHeightLine" checked={state.showHeightLine} disabled={state.explosionType === 'surface'} onChange={(e) => onToggle('showHeightLine', e.target.checked)} /><span>{t.showLine}</span></label>
            <SoundSettings snd={snd} t={t} lang={lang} onChange={onSnd} onTest={onSndTest} />
          </>
        )}
        {tab === 'model' && (
          <>
            <div className={styles.modelCard}>
              <svg viewBox="0 0 120 40" aria-hidden="true"><defs><linearGradient id="mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6b7480" /><stop offset=".5" stopColor="#2a2f36" /><stop offset="1" stopColor="#15181d" /></linearGradient></defs><path d="M14 14h70a14 6 0 0 1 0 12H14z" fill="url(#mg)" /><path d="M14 14 4 4h8l8 10zM14 26 4 36h8l8-10z" fill="#3a4049" /></svg>
              <div>
                <b>{t.modelName}</b>
                <p>{t.modelDesc}</p>
              </div>
            </div>
            <dl className={styles.kv}>
              <dt>{t.mass}</dt><dd>{fmtInt(state.bombMass, lang)} kg</dd>
              <dt>{t.rel}</dt><dd>{relativeScale(state.bombMass).toFixed(2)}×</dd>
              <dt>{t.agl}</dt><dd>{fmtInt(effectiveAgl(state), lang)} m</dd>
            </dl>
            <div className={styles.field}>
              <label htmlFor="modelHeading">{t.rotate}: {Math.round(view.heading)}°</label>
              <input type="range" id="modelHeading" min={0} max={359} value={view.heading} onChange={(e) => onView({ heading: Number(e.target.value) })} />
            </div>
            <label className={styles.switch}><input type="checkbox" id="autoRotate" checked={view.autoRotate} onChange={(e) => onView({ autoRotate: e.target.checked })} /><span>{t.autoRotate}</span></label>
            <label className={styles.switch}><input type="checkbox" id="trackModel" checked={view.track} onChange={(e) => onView({ track: e.target.checked })} /><span>{t.track}</span></label>
            <p className={styles.help}>{t.zoomHint}</p>
            <p className={styles.help}>{t.legendNote}</p>
          </>
        )}
        {tab === 'info' && <CivilDefenseInfoPanel lang={lang} />}
      </div>
    </aside>
  );
}
