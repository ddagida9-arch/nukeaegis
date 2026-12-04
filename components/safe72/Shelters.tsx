'use client';
// 09 전국 대피시설 찾기 (명령서 §14). Data: the official 민방위 대피시설 dataset converted by scripts/data/build-shelters
// (/data/shelters/*.json) or an official CSV the visitor opens in the browser. Rules: no invented facilities or numbers;
// capacity only as published; no real-time opening/occupancy (not published → 미확인); a 민방위 대피시설 is never shown as
// a verified nuclear shelter unless the data carries an official verification reference.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Navigation, Star } from 'lucide-react';
import Safe72Shell from './Safe72Shell';
import { Head, MetaBox } from './ui';
import { OFFICIAL_LINKS, decodeKorean, fromRow, nearest, protectionLabel, rowsFromCsv, sidoFor, type Near, type Shelter, type ShelterIndex, type ShelterRow, type ShelterSource } from '@/lib/guide/shelters';
import { fmtDistance, parseLatLon, type LngLat } from '@/lib/guide/geo';
import { KOREA_VIEW, SIDO } from '@/lib/guide/regions';
import { siteFetch } from '@/lib/site/api';
import { policy } from '@/lib/site/config';
import { KEYS, load, save } from '@/lib/safe72/store';
import { meta } from '@/lib/safe72/sources';
import type { SafetyMap } from '@/components/guide/map';
import 'maplibre-gl/dist/maplibre-gl.css';
import s from './safe72.module.css';

type Fav = { id: string; name: string; address: string; lat: number; lon: number };
const M = meta(['safekorea_shelter', 'datagokr_shelter'], '민방위 대피시설 위치 안내', '실시간 개방 여부·수용 현황은 공개되지 않아 미확인으로 표시합니다. 대피시설은 핵방호 성능이 검증된 시설이 아닙니다(공식 검증 자료가 있는 경우만 별도 표시).');

export default function Shelters() {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<SafetyMap | null>(null);
  const loaded = useRef(new Map<string, Shelter[]>());
  const [status, setStatus] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [idx, setIdx] = useState<ShelterIndex | null>(null);
  const [src, setSrc] = useState<ShelterSource | null>(null);
  const [all, setAll] = useState<Shelter[]>([]);
  const [at, setAt] = useState<(LngLat & { label: string }) | null>(null);
  const [q, setQ] = useState('');
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fav, setFav] = useState<Fav[]>([]);
  const [fallback, setFallback] = useState<string | null>(null);

  useEffect(() => {
    setFav(load(KEYS.shelters, []));
    fetch('/data/shelters/index.json', { cache: 'no-cache' })
      .then(async (r) => { if (r.status === 404) { setStatus('missing'); return; } if (!r.ok) throw new Error(); const j = (await r.json()) as ShelterIndex; if (j?.version !== 1) throw new Error(); setIdx(j); setSrc(j.source); setStatus('ok'); })
      .catch(() => setStatus('missing'));
    let dead = false;
    import('@/components/guide/map').then(({ SafetyMap: SM }) => SM.create(mapEl.current as HTMLElement, {
      theme: 'dark', center: { lat: KOREA_VIEW.lat, lon: KOREA_VIEW.lon }, zoom: KOREA_VIEW.zoom, layers: ['shelters'], allowFallback: policy().enableStaticFallback,
      onClick: (p) => setAt({ ...p, label: `지도에서 선택 (${p.lat.toFixed(3)}, ${p.lon.toFixed(3)})` }), onFallback: (w) => setFallback(w),
    })).then((m) => { if (dead) m.destroy(); else mapRef.current = m; }).catch(() => setFallback('지도를 불러오지 못했습니다'));
    return () => { dead = true; mapRef.current?.destroy(); mapRef.current = null; };
  }, []);
  useEffect(() => {
    if (!idx || !at) return;
    const codes = sidoFor(at).filter((c) => idx.files[c] && !loaded.current.has(c));
    Promise.all(codes.map(async (c) => { const r = await fetch(`/data/shelters/${idx.files[c]}`); if (!r.ok) return; const j = (await r.json()) as { items: ShelterRow[] }; loaded.current.set(c, (j.items ?? []).map((row, i) => fromRow(row, c, i))); }))
      .then(() => setAll([...loaded.current.values()].flat())).catch(() => setStatus('error'));
  }, [idx, at]);
  useEffect(() => { mapRef.current?.setShelters(all); }, [all]);
  useEffect(() => { if (at) mapRef.current?.select(at, 13); }, [at]);
  const near: Near[] = useMemo(() => (at ? nearest(all, at, 15) : []), [all, at]);

  const search = async () => {
    const t = q.trim();
    const ll = parseLatLon(t);
    if (ll) { setAt({ ...ll, label: `좌표 ${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}` }); return; }
    const sido = SIDO.find((r) => r.name === t || r.short === t);
    if (sido) { setAt({ lat: sido.lat, lon: sido.lon, label: sido.name }); return; }
    if (t.length < 2) { setMsg('주소를 2자 이상 입력하세요.'); return; }
    setMsg('주소 검색 중… (OpenStreetMap Nominatim, 검색을 누를 때만 전송)');
    try {
      const r = await siteFetch(`/api/earth-search?q=${encodeURIComponent(t)}&lang=ko`);
      const j = (await r.json()) as { results?: { lat: number; lon: number; nameKo: string }[]; message?: string };
      const p = j.results?.[0];
      if (!p) { setMsg(j.message ?? '검색 결과가 없습니다. 시·군·구나 도로명으로 다시 입력하세요.'); return; }
      setAt({ lat: p.lat, lon: p.lon, label: p.nameKo }); setMsg(null);
    } catch { setMsg('주소 검색에 실패했습니다. 인터넷 연결을 확인하세요.'); }
  };
  const locate = () => {
    if (!consent) { setMsg('위치 사용 동의에 먼저 체크하세요.'); return; }
    if (!navigator.geolocation) { setMsg('이 브라우저는 위치 확인을 지원하지 않습니다.'); return; }
    setMsg('현재 위치를 확인하는 중…');
    navigator.geolocation.getCurrentPosition((p) => { setAt({ lat: p.coords.latitude, lon: p.coords.longitude, label: '현재 위치 (저장하지 않음)' }); setMsg(null); },
      () => setMsg('위치를 가져오지 못했습니다. 주소로 검색하세요.'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  };
  const importCsv = async (f: File) => {
    try {
      const { rows, skipped, excluded } = rowsFromCsv(decodeKorean(await f.arrayBuffer()));
      if (!rows.length) { setMsg('공식 대피시설 CSV 형식이 아닙니다(위도·경도 또는 EPSG:5174 좌표 열이 필요).'); return; }
      const list = rows.map((r, i) => fromRow(r, 'csv', i));
      loaded.current.set('csv', list); setAll([...loaded.current.values()].flat());
      setSrc({ org: '사용자가 연 파일', title: f.name, url: '', license: '원 자료의 이용 조건', published_at: null, fetched_at: new Date().toISOString().slice(0, 10), note: '이 브라우저에서만 읽었습니다(서버 전송 없음).' });
      setMsg(`${rows.length}개 시설을 불러왔습니다${excluded ? ` (폐업·해제 ${excluded}건 제외)` : ''}${skipped ? ` (좌표 없는 ${skipped}행 제외)` : ''}. 위치를 고르면 가까운 순으로 보여 줍니다.`);
      if (!at) setAt({ lat: list[0].lat, lon: list[0].lon, label: list[0].name });
    } catch { setMsg('파일을 읽지 못했습니다.'); }
  };
  const toggleFav = (x: Shelter) => { const n = fav.some((f) => f.id === x.id) ? fav.filter((f) => f.id !== x.id) : [...fav, { id: x.id, name: x.name, address: x.address, lat: x.lat, lon: x.lon }]; setFav(n); save(KEYS.shelters, n); };
  const kakao = (x: { name: string; lat: number; lon: number }) => `https://map.kakao.com/link/to/${encodeURIComponent(x.name)},${x.lat},${x.lon}`;
  const osm = (x: { lat: number; lon: number }) => `https://www.openstreetmap.org/directions?to=${x.lat}%2C${x.lon}`;

  return (
    <Safe72Shell page="shelters">
      <Head eyebrow="09 · 전국 대피시설 찾기" title="전국 민방위 대피시설 찾기" lead="정부 공식 공공데이터(행정안전부 민방위 대피시설)를 기반으로 가까운 대피시설을 찾습니다. 위치는 동의할 때만 쓰고 저장하지 않습니다." />
      <p className={s.warn} role="note" data-shelter-rule>민방위 대피시설(지하주차장·지하철역 등)은 핵폭발 방호 성능이 검증된 핵벙커가 아닙니다. 공식 검증 자료가 있는 시설만 ‘방호성능 확인’으로 따로 표시합니다. 실시간 개방 여부·수용 가능 인원은 공개되지 않아 ‘미확인’입니다.</p>
      <div className={s.card} data-shelter-search>
        <form className={s.row} onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input className={s.input} style={{ flex: '1 1 240px' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="시·군·구, 도로명 주소, 또는 위도,경도" aria-label="주소 검색" data-addr />
          <button type="submit" className={s.btn}>주소 검색</button>
        </form>
        <div className={s.row} style={{ marginTop: 10 }}>
          <label className={s.chk}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-consent />위치를 이번 검색에만 쓰는 데 동의합니다 (저장·전송 안 함)</label>
          <button type="button" className={s.btn2} onClick={locate} data-locate><LocateFixed size={16} aria-hidden="true" />현재 위치로 찾기</button>
          <label className={s.btn2} style={{ cursor: 'pointer' }}>공식 CSV 열기<input type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && void importCsv(e.target.files[0])} data-csv /></label>
        </div>
        {msg && <p className={s.dim} role="status" style={{ marginTop: 8 }}>{msg}</p>}
      </div>
      <div ref={mapEl} style={{ height: 'min(60vh, 460px)', borderRadius: 12, overflow: 'hidden', margin: '14px 0', border: '1px solid var(--s-line)', position: 'relative' }} aria-label="대피시설 지도" role="region" data-shelter-map />
      {fallback && <p className={s.dim}>대체 지도로 표시 중 ({fallback}). 지명·도로가 없는 저해상도 지도입니다.</p>}

      {status !== 'ok' && !all.length && (
        <div className={s.card} data-shelter-missing>
          <b>이 사이트에는 아직 공식 대피시설 데이터가 구축되지 않았습니다.</b>
          <p className={s.dim}>운영자가 공공데이터포털의 공식 자료로 데이터를 만들면 지도와 목록에 표시됩니다. 지금은 아래 공식 서비스에서 확인하거나, 공식 CSV 파일을 직접 열어 이 브라우저에서 볼 수 있습니다.</p>
          <ul className={s.ul}>{OFFICIAL_LINKS.map((l) => <li key={l.url + l.name}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a></li>)}</ul>
        </div>
      )}
      {at && (
        <section className={s.section} aria-labelledby="near-t">
          <h2 id="near-t" className={s.h2}>가까운 대피시설 — {at.label}</h2>
          {!near.length ? <p className={s.empty}>{all.length ? '반경 내 표시할 시설이 없습니다.' : '불러온 대피시설 데이터가 없습니다.'}</p> : (
            <div className={s.grid3} data-near-list>
              {near.map((x) => { const pl = protectionLabel(x); return (
                <article key={x.id} className={s.card} data-shelter={x.id}>
                  <div className={s.row} style={{ justifyContent: 'space-between' }}><b>{x.name}</b><span className={s.tag}>{fmtDistance(x.distance)}</span></div>
                  <p className={s.dim} style={{ margin: '4px 0' }}>{x.address}</p>
                  <p style={{ fontSize: 14, margin: '4px 0' }}>{x.type} · 공개 수용인원 {x.capacity != null ? `${x.capacity.toLocaleString('ko-KR')}명` : '미확인'} · 실시간 개방 미확인</p>
                  <p className={`${s.tag} ${pl.level === 'info' ? s.tagOk : ''}`} style={{ whiteSpace: 'normal' }}>{x.verified ? '방호성능 확인' : '민방위 대피시설'} — {pl.text}</p>
                  <p className={s.dim}>자료 기준 {x.updated || '미상'}{x.manager ? ` · 관리 ${x.manager}` : ''}</p>
                  <div className={s.row}>
                    <a className={`${s.btn2} ${s.btnSm}`} href={kakao(x)} target="_blank" rel="noopener noreferrer"><Navigation size={14} aria-hidden="true" />카카오맵 길찾기</a>
                    <a className={`${s.btn2} ${s.btnSm}`} href={osm(x)} target="_blank" rel="noopener noreferrer">OSM 길찾기</a>
                    <button type="button" className={`${s.btn2} ${s.btnSm}`} aria-pressed={fav.some((f) => f.id === x.id)} onClick={() => toggleFav(x)} data-fav-shelter={x.id}><Star size={14} aria-hidden="true" />즐겨찾기</button>
                  </div>
                </article>
              ); })}
            </div>
          )}
        </section>
      )}
      <section className={s.section} aria-labelledby="fav-t">
        <h2 id="fav-t" className={s.h2}>즐겨찾기한 대피시설 ({fav.length})</h2>
        {fav.length ? <ul className={s.ul}>{fav.map((f) => <li key={f.id}>{f.name} — {f.address} · <a href={kakao(f)} target="_blank" rel="noopener noreferrer">길찾기</a></li>)}</ul> : <p className={s.dim}>집·직장 근처 대피시설을 2곳 이상 즐겨찾기해 두세요.</p>}
      </section>
      <div className={s.card}>
        <b>데이터 출처 및 갱신일</b>
        <p className={s.dim} data-shelter-source>{src ? `${src.org} 「${src.title}」 · ${src.license} · 기준 ${src.published_at ?? '미상'} · 수집 ${src.fetched_at}${src.note ? ` · ${src.note}` : ''}` : '등록된 대피시설 데이터 없음'}</p>
        <p className={s.dim}>지도 © OpenStreetMap contributors · OpenFreeMap. 길찾기는 외부 지도 서비스로 이동합니다.</p>
        <MetaBox m={M} />
      </div>
    </Safe72Shell>
  );
}
