'use client';
// 물 기준 4단계 (lib/safe72/water.ts): 생존 수분 3 L · 가정 비축 4 L · 대피생활 15 L · 민방위 비상급수 25 L.
// Colour is never the only cue: every tier has its number, title and basis in text.
import { FOOD_LINES, WATER_META, WATER_SPLIT_NOTE, WATER_TIERS } from '@/lib/safe72/water';
import { MetaBox } from './ui';
import s from './safe72.module.css';

export default function WaterTiers({ food = false, compact = false }: { food?: boolean; compact?: boolean }) {
  return (
    <div data-water-tiers>
      <ol className={s.waterTiers}>
        {WATER_TIERS.map((t, k) => (
          <li key={t.key} className={s.waterTier} data-tier={t.key}>
            <span className={s.waterStep}>{k + 1}단계</span>
            <b className={s.waterTitle}>{t.title}</b>
            <span className={s.waterL}><span className="wa-num">{t.litres}</span> L<small> / 1인 1일</small></span>
            <span className={s.waterUse}>{t.use}</span>
            {!compact && <small className={s.dim}>{t.basis}</small>}
          </li>
        ))}
      </ol>
      <p className={s.warn} role="note" data-water-split>{WATER_SPLIT_NOTE}</p>
      {food && (
        <div className={s.grid} style={{ marginTop: 12 }} data-food-split>
          <div className={s.card}><h3 className={s.h3}>배낭 휴대 비상식량</h3><ul>{FOOD_LINES.carry.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div className={s.card}><h3 className={s.h3}>가정 비축 식량</h3><ul>{FOOD_LINES.home.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      )}
      {!compact && <MetaBox m={WATER_META} />}
    </div>
  );
}
