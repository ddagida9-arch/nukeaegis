'use client';
// /shelters — NUKE AEGIS national shelter digital twin (citizen view).
// Public data and administrator-confirmed values are labelled separately; missing items are shown as '미확인'.
// The A/B/C/U grade is an internal data-management grade — not an official certification, and C (general civil-defence
// shelter) is never presented as nuclear-blast protection. Remaining capacity appears only with fresh real-time data.
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sc from '../scenario/scenario.module.css';
import styles from './shelters.module.css';
import Icon from '@/components/earth/Icon';
import { shelterApi } from '@/lib/shelters/client';
import { bboxStr, fmtDist, fmtNum, fmtTime, GRADE_COLOR, GRADE_SHORT, ORIGIN_KO, TYPE_KO, viewMode } from '@/lib/shelters/logic';
import type { FC, Filters, GradeCode, Region, ShelterDetail, ShelterItem } from '@/lib/shelters/types';
import { ShelterLayer } from './ShelterLayer';
import { ModuleFrame, useModuleEngine } from '@/components/ops/ModuleFrame';
import type { Embed } from '@/lib/ops/embed';

type Loc = { lat: number; lon: number; acc: number | null };
const OPS: [string, string][] = [['open', '개방'], ['full', '만원'], ['closed', '운영 중단'], ['unknown', '미확인']];
const GRADES: GradeCode[] = ['A', 'B', 'C', 'U'];
const GRADE_TEXT: Record<GradeCode, string> = { A: '방호성능 검증 자료 확보', B: '일부 방호성능 자료 확보', C: '일반 민방위 대피시설', U: '방호성능 미확인' };
const DISCLAIMER = '내부 데이터 관리 구분이며 국가 공식 인증등급이 아닙니다. 핵폭발·방사선 방호 성능을 보장하지 않습니다.';

function Tri({ label, v, set }: { label: string; v: boolean | undefined; set: (x: boolean | undefined) => void }) {
  return (
    <label className={styles.tri}>{label}
      <select value={v === undefined ? '' : String(v)} onChange={(e) => set(e.target.value === '' ? undefined : e.target.value === 'true')}>
        <option value="">전체</option><option value="true">예</option><option value="false">아니오</option>
      </select>
    </label>
  );
}

export default function ShelterApp({ embed }: { embed?: Embed } = {}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const lay = useRef<ShelterLayer | null>(null);
  const viewT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqSeq = useRef(0);
  const [height, setHeight] = useState(1_200_000);
  const [f, setF] = useState<Filters>({});
  const [qIn, setQIn] = useState('');
  const [regions, setRegions] = useState<Region[]>([]);
  const [loc, setLoc] = useState<Loc | null>(null);
  const [useNear, setUseNear] = useState(false);
  const [radius, setRadius] = useState(2);
  const [askConsent, setAskConsent] = useState(false);
  const [locErr, setLocErr] = useState('');
  const [list, setList] = useState<{ total: number; items: ShelterItem[]; offset: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [fc, setFc] = useState<FC | null>(null);
  const [selId, setSelId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ShelterDetail | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [buildings, setBuildings] = useState(true);
  const [ug, setUg] = useState(false);
  const [models, setModels] = useState(true);
  const [panel, setPanel] = useState<'list' | 'detail'>('list');

  const near = useNear && loc ? { lat: loc.lat, lon: loc.lon, radius_km: radius } : {};
  const qf: Filters = useMemo(() => ({ ...f, ...near }), [f, useNear, loc, radius]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- engine (own viewer, or the integrated screen's shared one) ---------------- */
  const onViewRef = useRef<(h: number) => void>(() => {});
  const onClickRef = useRef<(p: { lat: number; lon: number; id?: unknown }) => void>(() => {});
  const { eng, ready } = useModuleEngine({
    embed, mapRef, view: { lat: 35.9, lon: 127.8, height: 1_200_000, heading: 0, pitch: -90 },
    handlers: { onView: (v) => onViewRef.current(v.height), onClick: (p) => onClickRef.current(p) },
    init: (e) => {
      lay.current = new ShelterLayer(e);
      onViewRef.current(e.v.camera.positionCartographic.height);
    },
    dispose: () => {
      lay.current?.destroy();
      lay.current = null;
    },
    onError: setErr,
  });
  useEffect(() => {
    shelterApi.regions().then((r) => setRegions(r.items)).catch(() => {});
  }, []);
  const layerOn = !embed || embed.layers.shelters !== false;
  const active = !embed || embed.active;
  onViewRef.current = (h) => {
    if (viewT.current) clearTimeout(viewT.current);
    viewT.current = setTimeout(() => setHeight(Math.round(h)), 350);
  };

  /* ---------------- map data (clusters / points for the current view) ---------------- */
  const [viewTick, setViewTick] = useState(0);
  useEffect(() => setViewTick((t) => t + 1), [height]);
  useEffect(() => {
    if (!ready || !lay.current) return;
    const m = viewMode(height);
    const rect = lay.current.viewRect();
    const mf: Filters = { ...qf };
    if (m.cluster !== 'sido' && rect) mf.bbox = bboxStr(rect);
    const seq = ++reqSeq.current;
    shelterApi.geojson(mf, m.cluster, m.cell_deg).then((r) => {
      if (seq === reqSeq.current) setFc(r);
    }).catch((x) => setErr((x as Error).message));
  }, [ready, viewTick, qf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    lay.current?.setData(layerOn ? fc : null, selId);
  }, [fc, selId, ready, layerOn]);

  /* ---------------- list ---------------- */
  const loadList = useCallback((offset = 0) => {
    setBusy(true);
    shelterApi.list(qf, { limit: 30, offset, sort: 'auto' })
      .then((r) => {
        setList((prev) => ({ total: r.total, offset, items: offset && prev ? [...prev.items, ...r.items] : r.items }));
        setNotice(r.notice);
        setErr('');
      })
      .catch((x) => setErr((x as Error).message))
      .finally(() => setBusy(false));
  }, [qf]);
  useEffect(() => loadList(0), [loadList]);

  /* ---------------- selection ---------------- */
  const select = useCallback((id: number, fly = true) => {
    setSelId(id);
    setPanel('detail');
    shelterApi.detail(id).then((d) => {
      setDetail(d);
      if (fly && d.lat != null && d.lon != null) eng.current?.flyTo({ lat: d.lat, lon: d.lon, kind: 'place' }, { range: 900, pitch: -40 });
    }).catch((x) => setErr((x as Error).message));
  }, []);
  onClickRef.current = ({ id }) => {
    const p = lay.current?.pick(id);
    if (!p) return;
    if (p.kind === 'shelter') {
      if (!active) embed?.activate();
      select(p.id);
    } else if (active) eng.current?.flyTo({ lat: p.lat, lon: p.lon, kind: 'city' }, { range: p.level === 'sido' ? 90_000 : Math.max(4000, height / 4), pitch: -70 });
  };
  useEffect(() => {
    lay.current?.setDetail(layerOn ? detail : null, { schematic: ug && active, models });
  }, [detail, ug, models, ready, layerOn, active]);
  useEffect(() => {
    lay.current?.setUnderground(ug && active);   // see-through ground only while this module is shown
  }, [ug, ready, active]);
  useEffect(() => {
    if (!embed) eng.current?.setBuildings(buildings);   // in the integrated screen the shell owns the 3D-buildings switch
  }, [buildings, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    lay.current?.setRadius(layerOn && useNear && loc ? { lat: loc.lat, lon: loc.lon, km: radius } : null);
  }, [useNear, loc, radius, ready, layerOn]);
  // cross-module command from the integrated screen (unified search → facility)
  const cmd = embed?.command;
  useEffect(() => {
    if (cmd?.type === 'selectShelter' && ready) select(cmd.id);
  }, [cmd, ready, select]);

  /* ---------------- location (consent first; never sent anywhere except the search request) ---------------- */
  const locate = () => {
    setAskConsent(false);
    if (!('geolocation' in navigator)) return setLocErr('이 기기에서는 위치 확인을 지원하지 않습니다.');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLoc({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy });
        setUseNear(true);
        setLocErr('');
        eng.current?.flyTo({ lat: p.coords.latitude, lon: p.coords.longitude, kind: 'city' }, { range: radius * 3500, pitch: -60 });
      },
      () => setLocErr('현재 위치를 확인하지 못했습니다. 지역별 검색을 이용하세요.'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((o) => ({ ...o, [k]: v }));
  const toggleArr = (k: 'operating' | 'grade', v: string) =>
    setF((o) => {
      const cur = (o[k] as string[] | undefined) ?? [];
      return { ...o, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] };
    });
  const sido = regions.find((r) => r.sido === f.sido);
  const mode = viewMode(height);
  const d = detail;

  return (
    <ModuleFrame
      embed={embed} rootClass={sc.root} mapRef={mapRef} mapClass={sc.map}
      leftClass={`${sc.panel} ${sc.left}`} leftLabel="대피시설 검색과 필터" rightClass={`${sc.panel} ${sc.right}`} rightLabel="대피시설 결과와 상세"
      bottomClass={`${sc.panel} ${styles.foot}`} bottomEmbedClass={styles.foot}
      header={(
      <header className={sc.top}>
        <div className={sc.brand}>
          <span className={sc.logo}><Icon name="shield" size={18} /></span>
          <div><b>NUKE AEGIS</b><small>전국 대피시설 3D 디지털 트윈</small></div>
        </div>
        <p className={sc.banner} role="note"><Icon name="warn" size={14} /> 시설 등급(A·B·C·U)은 <b>내부 관리 구분</b>이며 국가 공식 인증이 아닙니다. 일반 민방위 대피시설은 핵폭발 방호시설이 아닙니다.</p>
        <nav className={sc.nav}>
          <a href="/monitor?m=evacuation"><Icon name="pin" size={14} /> 대피 경로</a>
          <a href="/monitor"><Icon name="explore" size={14} /> 통합 상황실</a>
          <a href="/shelters/admin"><Icon name="gear" size={14} /> 관리</a>
        </nav>
      </header>
      )}
      left={(<>
        <section>
          <form className={sc.search} onSubmit={(e) => { e.preventDefault(); set('q', qIn.trim() || undefined); }}>
            <Icon name="search" size={14} /><input value={qIn} onChange={(e) => setQIn(e.target.value)} placeholder="시설명·주소 검색" aria-label="시설명 또는 주소 검색" />
          </form>
          <div className={sc.row}>
            <button type="button" className={`${sc.btn} ${useNear ? sc.on : ''}`} onClick={() => (loc ? setUseNear((v) => !v) : setAskConsent(true))}><Icon name="locate" size={13} /> 현재 위치 주변</button>
            {loc && <button type="button" className={sc.btn} onClick={() => { setLoc(null); setUseNear(false); }}>위치 지우기</button>}
          </div>
          {useNear && loc && (
            <label className={sc.field}>반경 {radius} km
              <input type="range" min={0.5} max={20} step={0.5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
            </label>
          )}
          {locErr && <p className={styles.warn} role="alert">{locErr}</p>}
        </section>
        <section>
          <h3>지역별 검색</h3>
          <div className={styles.two}>
            <select aria-label="시도" value={f.sido ?? ''} onChange={(e) => setF((o) => ({ ...o, sido: e.target.value || undefined, sigungu: undefined }))}>
              <option value="">전국</option>{regions.map((r) => <option key={r.sido} value={r.sido}>{r.sido} ({r.count.toLocaleString('ko-KR')})</option>)}
            </select>
            <select aria-label="시군구" value={f.sigungu ?? ''} disabled={!sido} onChange={(e) => set('sigungu', e.target.value || undefined)}>
              <option value="">전체</option>{sido?.sigungu.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.count})</option>)}
            </select>
          </div>
        </section>
        <section>
          <h3>필터</h3>
          <div className={styles.grid2}>
            <Tri label="지하시설" v={f.underground} set={(x) => set('underground', x)} />
            <Tri label="장애인 접근 가능" v={f.accessible} set={(x) => set('accessible', x)} />
            <Tri label="비상전원" v={f.emergency_power} set={(x) => set('emergency_power', x)} />
            <Tri label="급수설비" v={f.water_supply} set={(x) => set('water_supply', x)} />
            <label className={styles.tri}>대피 면적 ≥ ㎡<input type="number" min={0} value={f.area_min ?? ''} onChange={(e) => set('area_min', e.target.value ? Number(e.target.value) : undefined)} /></label>
            <label className={styles.tri}>공시 수용인원 ≥<input type="number" min={0} value={f.capacity_min ?? ''} onChange={(e) => set('capacity_min', e.target.value ? Number(e.target.value) : undefined)} /></label>
          </div>
          <h4>운영 상태</h4>
          <div className={styles.chips}>{OPS.map(([k, n]) => <button key={k} type="button" aria-pressed={f.operating?.includes(k) ?? false} className={f.operating?.includes(k) ? styles.on : ''} onClick={() => toggleArr('operating', k)}>{n}</button>)}</div>
          <h4>방호성능 확인 여부 (내부 관리등급)</h4>
          <div className={styles.chips}>
            {GRADES.map((g) => (
              <button key={g} type="button" aria-pressed={f.grade?.includes(g) ?? false} className={f.grade?.includes(g) ? styles.on : ''} onClick={() => toggleArr('grade', g)}>
                <i style={{ background: GRADE_COLOR[g] }} />{g} {GRADE_SHORT[g]}
              </button>
            ))}
          </div>
          <label className={sc.check}><input type="checkbox" checked={f.protection_checked === true} onChange={(e) => set('protection_checked', e.target.checked || undefined)} /> 방호성능 자료가 승인된 시설만 (A·B)</label>
          <p className={sc.fine}>미확인 항목은 필터 조건(예)에 포함되지 않습니다. 확인되지 않은 시설을 "없음"으로 보지 마세요.</p>
          <button type="button" className={sc.btn} onClick={() => { setF({}); setQIn(''); }}>필터 초기화</button>
        </section>
        <section>
          <h3>3D 보기</h3>
          {!embed && <label className={sc.check}><input type="checkbox" checked={buildings} onChange={(e) => setBuildings(e.target.checked)} /> 실제 3D 건물 (OSM Buildings)</label>}
          <label className={sc.check}><input type="checkbox" checked={ug} onChange={(e) => setUg(e.target.checked)} /> 지하 공간 보기 (지표 반투명 · 개략 도식)</label>
          <label className={sc.check}><input type="checkbox" checked={models} onChange={(e) => setModels(e.target.checked)} /> 검증된 BIM·3D 모델 (승인된 외부·공개 모델만)</label>
          <p className={sc.fine}>공개되지 않은 내부 방호시설 도면이나 보안정보는 지도에 표시하지 않습니다.</p>
        </section>
      </>)}
      right={(<>
        <nav className={sc.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={panel === 'list'} className={panel === 'list' ? sc.on : ''} onClick={() => setPanel('list')}>목록 {list ? `(${list.total.toLocaleString('ko-KR')})` : ''}</button>
          <button type="button" role="tab" aria-selected={panel === 'detail'} className={panel === 'detail' ? sc.on : ''} onClick={() => setPanel('detail')} disabled={!d}>상세</button>
        </nav>
        <div className={sc.body} aria-live="polite">
          {err && <p className={styles.warn} role="alert">{err}</p>}
          {panel === 'list' && (
            <section>
              {notice && <p className={sc.disc}>{notice}</p>}
              {list && !list.items.length && <p className={sc.empty}>조건에 맞는 시설이 없습니다. 공공데이터 동기화 전이라면 관리자 화면에서 동기화하세요.</p>}
              <ul className={styles.list}>
                {list?.items.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => select(s.id)} className={s.id === selId ? styles.sel : ''}>
                      <span className={styles.gr} style={{ background: GRADE_COLOR[s.grade.code] }} title={s.grade.label}>{s.grade.code}</span>
                      <span className={styles.li}>
                        <b>{s.name}</b>
                        <small>{s.address_road ?? s.address_jibun ?? '주소 미확인'}</small>
                        <small>{TYPE_KO[s.type_group] ?? '기타'} · {s.is_underground == null ? '지상·지하 미확인' : s.is_underground ? '지하' : '지상'} · 공시 {fmtNum(s.capacity, '명')} · {s.operating.label}</small>
                      </span>
                      {s.distance_m !== undefined && <em>{fmtDist(s.distance_m)}</em>}
                    </button>
                  </li>
                ))}
              </ul>
              {list && list.items.length < list.total && <button type="button" className={sc.btn} disabled={busy} onClick={() => loadList(list.items.length)}>더 보기</button>}
            </section>
          )}
          {panel === 'detail' && d && (
            <section className={styles.detail}>
              <h2>{d.name}</h2>
              <p className={sc.muted}>{d.address_road ?? d.address_jibun ?? '주소 미확인'}</p>
              <div className={styles.badge} style={{ borderColor: GRADE_COLOR[d.grade.code] }}>
                <b style={{ background: GRADE_COLOR[d.grade.code] }}>{d.grade.code}</b>
                <div><strong>{d.grade.label}</strong><small>방호성능 검증 여부: {d.grade.protection_status}</small><small>근거: {d.grade.basis ?? '—'}</small></div>
              </div>
              <p className={sc.disc}>{d.grade.disclaimer}</p>

              <h3>수용인원</h3>
              <dl className={styles.cap}>
                <dt>{d.capacity_info.published.label}</dt><dd>{d.capacity_info.published.display}<small>{d.capacity_info.published.source} · 기준일 {d.capacity_info.published.data_date ?? '—'}</small></dd>
                <dt>{d.capacity_info.field_verified.label}</dt><dd>{d.capacity_info.field_verified.display}{d.capacity_info.field_verified.observed_on && <small>조사일 {d.capacity_info.field_verified.observed_on} · {d.capacity_info.field_verified.evidence}</small>}</dd>
                <dt>{d.capacity_info.available_now.label}</dt><dd>{d.capacity_info.available_now.display}{d.capacity_info.available_now.updated_at && <small>갱신 {fmtTime(d.capacity_info.available_now.updated_at)}</small>}</dd>
                <dt>{d.capacity_info.realtime_occupancy.label}</dt><dd className={d.capacity_info.realtime_occupancy.stale ? styles.stale : ''}>{d.capacity_info.realtime_occupancy.display}{d.capacity_info.realtime_occupancy.measured_at && <small>측정 {fmtTime(d.capacity_info.realtime_occupancy.measured_at)}</small>}</dd>
                <dt>잔여 인원</dt><dd>{d.capacity_info.remaining.value != null ? `${d.capacity_info.remaining.value.toLocaleString('ko-KR')}명` : '계산하지 않음'}<small>{d.capacity_info.remaining.basis ?? d.capacity_info.remaining.reason}</small></dd>
              </dl>

              <h3>운영 상태</h3>
              <p className={sc.kv}><span>현재</span><b>{d.operating.label}</b></p>
              <p className={sc.kv}><span>갱신 시각</span><b>{fmtTime(d.operating.updated_at)}</b></p>
              <p className={sc.kv}><span>공시 상태</span><b>{d.operating.published_status}</b></p>

              <h3>시설 정보</h3>
              <table className={styles.fields}>
                <tbody>
                  {d.fields.map((x) => (
                    <tr key={x.key}>
                      <th>{x.label}</th>
                      <td className={x.origin === 'unknown' ? styles.unk : ''}>
                        {x.display}
                        {x.public_display !== undefined && <small>공공데이터: {x.public_display}</small>}
                      </td>
                      <td><span className={`${styles.org} ${styles['o_' + x.origin]}`}>{ORIGIN_KO[x.origin]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3>지하 공간</h3>
              <p className={sc.kv}><span>지상·지하</span><b>{d.underground.display}</b></p>
              <p className={sc.kv}><span>지하 층수</span><b>{d.underground.floors_display}</b></p>
              {d.underground.schematic ? <p className={sc.fine}>{d.underground.schematic.note} [지하 공간 보기]를 켜면 지도에 표시됩니다.</p> : <p className={sc.fine}>층수·면적이 확인되지 않아 지하 도식을 그리지 않습니다.</p>}
              {d.entrances.length > 0 && (<><h4>출입구 (승인됨)</h4><ul className={styles.small}>{d.entrances.map((e) => <li key={e.id}>{e.label} · 단차 {e.step_free == null ? '미확인' : e.step_free ? '없음' : '있음'}</li>)}</ul></>)}
              {d.models.length > 0 && <p className={sc.fine}>검증된 3D 모델 {d.models.length}개: {d.models.map((m) => `${m.provenance.producer} v${m.provenance.version} (${m.provenance.verified_by} 검증)`).join(', ')}</p>}

              {d.photos.length > 0 && (<><h3>사진</h3><div className={styles.photos}>{d.photos.map((p) => <figure key={p.id}><img src={shelterApi.photoUrl(p.id)} alt={p.caption || d.name} loading="lazy" width={p.width} height={p.height} /><figcaption>{p.caption}</figcaption></figure>)}</div></>)}

              <h3>방호성능 자료</h3>
              {'approved_count' in d.documents && (
                <>
                  <p className={sc.kv}><span>승인된 자료</span><b>{d.documents.approved_count}건</b></p>
                  {d.documents.public.map((x) => <p key={x.title} className={sc.fine}>{x.title} · {x.issuer} · {x.issued_on ?? ''}</p>)}
                  <p className={sc.fine}>{d.documents.note}</p>
                </>
              )}

              <h3>출처</h3>
              <p className={sc.kv}><span>자료</span><b>{d.provenance.source}</b></p>
              <p className={sc.kv}><span>구분</span><b>{d.provenance.origin === 'public' ? '공공데이터' : '관리자 등록 (공공데이터 아님)'}</b></p>
              <p className={sc.kv}><span>기준일 / 수집</span><b>{d.provenance.data_date ?? '—'} / {fmtTime(d.provenance.collected_at)}</b></p>
              <p className={sc.kv}><span>좌표</span><b>{d.provenance.coord_source}</b></p>
              <p className={sc.kv}><span>이용허락</span><b>{d.provenance.license}</b></p>
              {d.provenance.terms_url && <a className={sc.link} href={d.provenance.terms_url} target="_blank" rel="noreferrer"><Icon name="external" size={12} /> 원자료 안내</a>}

              {d.lat != null && (
                <div className={sc.row}>
                  <a className={sc.btn} href={`https://map.kakao.com/link/to/${encodeURIComponent(d.name)},${d.lat},${d.lon}`} target="_blank" rel="noreferrer">카카오맵 길찾기</a>
                  <a className={sc.btn} href={`https://map.naver.com/p/directions/-/${d.lon},${d.lat},${encodeURIComponent(d.name)}/-/walk`} target="_blank" rel="noreferrer">네이버 길찾기</a>
                  {embed ? <button type="button" className={sc.btn} onClick={() => embed.goto('evacuation')}>대피 경로 안내</button> : <a className={sc.btn} href="/monitor?m=evacuation">대피 경로 안내</a>}
                </div>
              )}
            </section>
          )}
        </div>
      </>)}
      bottom={(<>
        <div className={styles.legend}>
          {GRADES.map((g) => <span key={g}><i style={{ background: GRADE_COLOR[g] }} />{g} {GRADE_TEXT[g]}</span>)}
        </div>
        <small className={sc.muted}>{mode.cluster === 'sido' ? '전국 · 시도별 묶음' : mode.cluster === 'grid' ? '지역 묶음' : '개별 시설'} · {fc?.features.length ?? 0}개 표시 · {DISCLAIMER}</small>
      </>)}
      overlay={askConsent && (
        <div className={styles.modalBg} role="dialog" aria-modal="true" aria-labelledby="consent-t">
          <div className={styles.modal}>
            <h2 id="consent-t">위치정보 이용 동의</h2>
            <ul>
              <li>현재 위치는 주변 대피시설 검색에만 사용합니다.</li>
              <li>서버는 위치를 저장하지 않으며, 이 화면을 닫으면 사라집니다.</li>
              <li>동의하지 않아도 지역별 검색으로 시설을 찾을 수 있습니다.</li>
            </ul>
            <div className={sc.row}>
              <button type="button" className={styles.go} onClick={locate}>동의하고 위치 확인</button>
              <button type="button" className={sc.btn} onClick={() => setAskConsent(false)}>동의하지 않음</button>
            </div>
          </div>
        </div>
      )}
    />
  );
}
