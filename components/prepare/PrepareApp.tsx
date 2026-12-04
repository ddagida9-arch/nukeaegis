'use client';
// 우리 가족 대비 계획 — 72시간 비상용품 체크리스트, 가족 집결 장소, 비상연락 카드.
// Everything stays on this device (localStorage). Nothing is sent to a server. Backup = a JSON file the user keeps.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, Download, MapPin, Phone, Printer, Trash2, Upload, Users } from 'lucide-react';
import SafetyShell from '@/components/safety/SafetyShell';
import ReadAloud from '@/components/safety/ReadAloud';
import s from '@/components/safety/safety.module.css';
import { usePrefs } from '@/lib/prefs/usePrefs';
import { KIT, KIT_SOURCES, people, type Household } from '@/lib/safety/kit';

const KEY = 'nuke-aegis-family-plan';
type Place = { name: string; detail: string };
type Contact = { name: string; relation: string; phone: string };
type Plan = { v: 1; household: Household; checked: Record<string, boolean>; custom: { id: string; name: string; done: boolean }[];
  near: Place; far: Place; contacts: Contact[]; outOfArea: Contact; notes: string; updated_at: string | null };
const EMPTY: Plan = { v: 1, household: { adults: 2, children: 0, seniors: 0, infants: 0, pets: 0, medication: false, mobility: false }, checked: {}, custom: [],
  near: { name: '', detail: '' }, far: { name: '', detail: '' }, contacts: [{ name: '', relation: '', phone: '' }], outOfArea: { name: '', relation: '', phone: '' }, notes: '', updated_at: null };

function load(): Plan {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    return p && p.v === 1 ? { ...EMPTY, ...p, household: { ...EMPTY.household, ...p.household } } : EMPTY;
  } catch { return EMPTY; }
}

export default function PrepareApp() {
  const [prefs] = usePrefs();
  const easy = prefs.easy;
  const [plan, setPlan] = useState<Plan>(EMPTY);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [newItem, setNewItem] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { setPlan(load()); setReady(true); }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { setMsg('이 브라우저는 저장이 막혀 있어 페이지를 닫으면 내용이 사라집니다. "파일로 저장"을 쓰세요.'); }
  }, [plan, ready]);
  const up = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch, updated_at: new Date().toISOString() }));
  const hh = plan.household;
  const items = useMemo(() => KIT.filter((k) => !k.when || k.when(hh)), [hh]);
  const done = items.filter((k) => plan.checked[k.id]).length + plan.custom.filter((c) => c.done).length;
  const total = items.length + plan.custom.length;
  const groups = [...new Set(items.map((k) => k.group))];

  // shelters found on 지금 할 일 (same device) can be used as the meeting place
  const [nowShelters, setNowShelters] = useState<{ name: string; address: string }[]>([]);
  useEffect(() => {
    try { setNowShelters((JSON.parse(localStorage.getItem('nuke-aegis-now-card') || 'null')?.shelters ?? []).slice(0, 3)); } catch { /* */ }
  }, []);

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nuke-aegis-family-plan-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  };
  const importFile = async (f: File) => {
    try {
      if (f.size > 200_000) throw new Error('파일이 너무 큽니다');
      const p = JSON.parse(await f.text());
      if (p?.v !== 1 || typeof p.household !== 'object') throw new Error('NUKE AEGIS 가족 계획 파일이 아닙니다');
      setPlan({ ...EMPTY, ...p, household: { ...EMPTY.household, ...p.household } });
      setMsg('불러왔습니다.');
    } catch (e) { setMsg(`불러오지 못했습니다: ${(e as Error).message}`); }
  };
  const num = (k: keyof Household, label: string, max = 20) => (
    <label className={s.field}>{label}
      <input type="number" min={0} max={max} value={hh[k] as number} onChange={(e) => up({ household: { ...hh, [k]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) } })} data-hh={k} />
    </label>
  );
  const contact = (c: Contact, set: (c: Contact) => void, key: string) => (
    <div className={s.grid2} key={key}>
      <label className={s.field}>이름<input value={c.name} maxLength={30} onChange={(e) => set({ ...c, name: e.target.value })} /></label>
      <label className={s.field}>관계<input value={c.relation} maxLength={20} onChange={(e) => set({ ...c, relation: e.target.value })} placeholder="예: 엄마, 이웃" /></label>
      <label className={s.field}>전화번호<input value={c.phone} maxLength={20} inputMode="tel" onChange={(e) => set({ ...c, phone: e.target.value })} placeholder="010-0000-0000" /></label>
    </div>
  );

  return (
    <SafetyShell page="prepare">
      <div className={s.noPrint}>
        <h1 className={s.h1}>우리 가족 대비 계획</h1>
        <p className={s.lead}>{easy ? '비상용품, 가족이 만날 곳, 연락처를 미리 정해 두세요. 이 기기에만 저장돼요.'
          : '72시간 비상용품을 점검하고, 가족이 흩어졌을 때 만날 곳과 비상연락처를 정해 둡니다. 모든 내용은 이 기기에만 저장되고 서버로 보내지 않습니다.'}</p>
        {msg && <p className={s.note} role="status">{msg}</p>}
      </div>

      <section className={`${s.card} ${s.noPrint}`} aria-label="우리 가족">
        <h2><Users size={20} aria-hidden="true" /> {easy ? '우리 가족은 몇 명인가요?' : '우리 가족'}</h2>
        <div className={s.grid2}>
          {num('adults', '어른')}{num('children', '어린이')}{num('seniors', '어르신')}{num('infants', '영유아')}{num('pets', '반려동물')}
        </div>
        <label className={s.check}><input type="checkbox" checked={hh.medication} onChange={(e) => up({ household: { ...hh, medication: e.target.checked } })} /><span>매일 먹는 약이 있는 가족이 있습니다</span></label>
        <label className={s.check}><input type="checkbox" checked={hh.mobility} onChange={(e) => up({ household: { ...hh, mobility: e.target.checked } })} /><span>휠체어 등 이동 보조가 필요한 가족이 있습니다</span></label>
      </section>

      <section className={`${s.card} ${s.noPrint}`} aria-label="72시간 비상용품">
        <div className={s.row} style={{ justifyContent: 'space-between' }}>
          <h2><CheckSquare size={20} aria-hidden="true" /> 72시간 비상용품 <span className={s.badge} data-kit-progress>{done} / {total}</span></h2>
          <ReadAloud text={() => items.filter((k) => !plan.checked[k.id]).map((k) => `${k.name} ${k.qty(hh) ?? ''}`).join('. ')} label="아직 없는 것 읽어 주기" />
        </div>
        <p className={s.muted}>{people(hh)}명 기준 · 3일분. 준비한 것에 표시하세요.</p>
        {groups.map((g) => (
          <div key={g}>
            <h3>{g}</h3>
            {items.filter((k) => k.group === g).map((k) => (
              <label key={k.id} className={s.check}>
                <input type="checkbox" checked={!!plan.checked[k.id]} onChange={(e) => up({ checked: { ...plan.checked, [k.id]: e.target.checked } })} data-kit={k.id} />
                <span><b>{k.name}</b>{k.qty(hh) ? ` — ${k.qty(hh)}` : ''}{k.note && <><br /><small className={s.muted}>{k.note}</small></>}</span>
              </label>
            ))}
          </div>
        ))}
        <h3>직접 추가한 물품</h3>
        {plan.custom.map((c) => (
          <div key={c.id} className={s.row}>
            <label className={s.check} style={{ flex: 1 }}><input type="checkbox" checked={c.done} onChange={(e) => up({ custom: plan.custom.map((x) => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.name}</span></label>
            <button type="button" className={s.iconBtn} aria-label={`${c.name} 지우기`} onClick={() => up({ custom: plan.custom.filter((x) => x.id !== c.id) })}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
        ))}
        <div className={s.row}>
          <label className={s.field} style={{ flex: '1 1 14rem' }}>물품 이름<input value={newItem} maxLength={40} onChange={(e) => setNewItem(e.target.value)} /></label>
          <button type="button" className={s.btn} style={{ alignSelf: 'end' }} disabled={!newItem.trim() || plan.custom.length >= 40}
            onClick={() => { up({ custom: [...plan.custom, { id: `c${Date.now()}`, name: newItem.trim(), done: false }] }); setNewItem(''); }}>추가</button>
        </div>
        <p className={s.fine}>근거: {KIT_SOURCES.ready.org} 「{KIT_SOURCES.ready.title}」(가정 비축 물 1인 1일 1갤런 ≈ 3.8 L → 4 L로 계획, 배낭 휴대 1인 1일분 3 L는 Sphere 생존 음용량 2.5–3 L 기준), {KIT_SOURCES.safekorea.org} 「{KIT_SOURCES.safekorea.title}」</p>
      </section>

      <section className={s.card} aria-label="가족 집결 장소">
        <h2><MapPin size={20} aria-hidden="true" /> {easy ? '흩어지면 어디서 만날까요?' : '가족 집결 장소'}</h2>
        <p className={`${s.muted} ${s.noPrint}`}>통신이 끊기고 가족이 흩어졌을 때 만날 곳을 두 군데 정하세요: 집 근처 한 곳, 동네 밖 한 곳.</p>
        {([['near', '1. 집 근처'], ['far', '2. 동네 밖 (집 근처에 갈 수 없을 때)']] as const).map(([k, label]) => (
          <div key={k} className={s.grid2}>
            <label className={s.field}>{label}<input value={plan[k].name} maxLength={60} onChange={(e) => up({ [k]: { ...plan[k], name: e.target.value } })} placeholder="예: ○○초등학교 정문" data-meet={k} /></label>
            <label className={s.field}>찾아가는 방법·주소<input value={plan[k].detail} maxLength={120} onChange={(e) => up({ [k]: { ...plan[k], detail: e.target.value } })} /></label>
          </div>
        ))}
        {nowShelters.length > 0 && (
          <div className={`${s.row} ${s.noPrint}`}>
            <span className={s.fine}>&lsquo;지금 할 일&rsquo;에서 찾은 대피시설:</span>
            {nowShelters.map((h) => <button key={h.name} type="button" className={s.btn} onClick={() => up({ far: { name: h.name, detail: h.address } })}>{h.name} → 2번에 넣기</button>)}
          </div>
        )}
      </section>

      <section className={s.card} aria-label="비상연락 카드" data-contact-card>
        <h2><Phone size={20} aria-hidden="true" /> 비상연락 카드</h2>
        {plan.contacts.map((c, i) => contact(c, (n) => up({ contacts: plan.contacts.map((x, j) => (j === i ? n : x)) }), `c${i}`))}
        <div className={`${s.row} ${s.noPrint}`}>
          <button type="button" className={s.btn} disabled={plan.contacts.length >= 8} onClick={() => up({ contacts: [...plan.contacts, { name: '', relation: '', phone: '' }] })}>연락처 추가</button>
          {plan.contacts.length > 1 && <button type="button" className={s.btn} onClick={() => up({ contacts: plan.contacts.slice(0, -1) })}>마지막 연락처 빼기</button>}
        </div>
        <h3>멀리 사는 연락 담당자</h3>
        <p className={`${s.fine} ${s.noPrint}`}>재난 지역 안끼리는 통화가 어려울 수 있어, 다른 지역에 사는 한 사람에게 가족 모두가 소식을 전하기로 정해 두면 좋습니다.</p>
        {contact(plan.outOfArea, (n) => up({ outOfArea: n }), 'far')}
        <label className={s.field}>메모 (복용 약, 알레르기 등 — 이 기기에만 저장)<textarea value={plan.notes} maxLength={500} onChange={(e) => up({ notes: e.target.value })} /></label>
        <p className={s.fine}>긴급 신고 119 (화재·구조·구급) · 112 (경찰) · 110 (정부 민원 안내){plan.updated_at ? ` · 마지막 수정 ${new Date(plan.updated_at).toLocaleString('ko-KR')}` : ''}</p>
      </section>

      <div className={`${s.row} ${s.noPrint}`}>
        <button type="button" className={s.btnPri} onClick={() => window.print()} data-print><Printer size={18} aria-hidden="true" /> 카드 인쇄</button>
        <a className={s.btn} href="/card" data-to-card>대피시설과 함께 한 장으로 — 내 비상 카드</a>
        <button type="button" className={s.btn} onClick={exportFile} data-export><Download size={16} aria-hidden="true" /> 파일로 저장</button>
        <button type="button" className={s.btn} onClick={() => file.current?.click()}><Upload size={16} aria-hidden="true" /> 파일 불러오기</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} data-import />
        {confirmClear ? (
          <>
            <span className={s.note}>정말 모두 지울까요?</span>
            <button type="button" className={s.btnWarn} onClick={() => { setPlan(EMPTY); setConfirmClear(false); try { localStorage.removeItem(KEY); } catch { /* */ } setMsg('모두 지웠습니다.'); }} data-clear-yes>지우기</button>
            <button type="button" className={s.btn} onClick={() => setConfirmClear(false)}>취소</button>
          </>
        ) : <button type="button" className={s.btn} onClick={() => setConfirmClear(true)} data-clear><Trash2 size={16} aria-hidden="true" /> 모두 지우기</button>}
      </div>
    </SafetyShell>
  );
}
