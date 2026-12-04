// NUKE AEGIS illustration set — original flat vector drawings made for this site (no stock, no AI, no copied artwork).
//   node scripts/art/build-illustrations.mjs   → public/img/illust/*.svg
// One palette (WHITE AEGIS), one set of item drawings composed into heroes, SAFE72 kit pictures, magazine/academy
// thumbnails and disaster icons. Kit pictures are "구성 예시 일러스트", never presented as product photos.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] || 'public/img/illust');
fs.mkdirSync(OUT, { recursive: true });

const C = {
  navy: '#0F1E3D', ink: '#1E293B', slate: '#475569', gray: '#94A3B8', line: '#CBD5E1', light: '#E2E8F0', paper: '#F8FAFC', white: '#FFFFFF',
  blue: '#2563EB', blue2: '#3B82F6', blue3: '#93C5FD', sky: '#DBEAFE', sky2: '#EFF6FF',
  teal: '#0D9488', teal2: '#5EEAD4', teal3: '#CCFBF1', amber: '#F59E0B', amber2: '#FCD34D', amber3: '#FEF3C7',
  red: '#DC2626', red2: '#FCA5A5', red3: '#FEE2E2', violet: '#7C3AED', violet3: '#EDE9FE', orange: '#EA580C', green: '#16A34A',
};
const FONT = "font-family='Inter, Pretendard, Arial, Helvetica, sans-serif'";
const g = (x, y, s, body, r = 0) => `<g transform="translate(${x} ${y}) scale(${s})${r ? ` rotate(${r} 50 50)` : ''}">${body}</g>`;
const shadow = (cx, cy, rx, ry = rx * 0.16) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${C.navy}" opacity="0.08"/>`;

// ---------- item drawings (each in a 0..100 box) ----------
const I = {
  backpack: (col = C.blue, dark = C.navy) => `
    <rect x="22" y="14" width="56" height="12" rx="6" fill="none" stroke="${dark}" stroke-width="5"/>
    <rect x="14" y="22" width="72" height="74" rx="18" fill="${col}"/>
    <rect x="24" y="52" width="52" height="34" rx="9" fill="${dark}" opacity="0.18"/>
    <rect x="24" y="52" width="52" height="8" rx="4" fill="${dark}" opacity="0.28"/>
    <rect x="44" y="56" width="12" height="6" rx="2" fill="${C.white}" opacity="0.9"/>
    <path d="M30 32 h40" stroke="${C.white}" stroke-width="3" stroke-linecap="round" opacity="0.5"/>
    <rect x="8" y="46" width="8" height="30" rx="4" fill="${dark}" opacity="0.35"/><rect x="84" y="46" width="8" height="30" rx="4" fill="${dark}" opacity="0.35"/>`,
  bottle: (col = C.blue3) => `
    <rect x="40" y="6" width="20" height="10" rx="3" fill="${C.blue}"/>
    <path d="M36 18 h28 l6 12 v60 a6 6 0 0 1 -6 6 h-28 a6 6 0 0 1 -6 -6 v-60 z" fill="${col}"/>
    <rect x="30" y="46" width="40" height="22" fill="${C.white}" opacity="0.85"/>
    <path d="M44 52 q6 8 0 12" stroke="${C.blue}" stroke-width="3" fill="none"/>
    <path d="M38 30 v50" stroke="${C.white}" stroke-width="4" stroke-linecap="round" opacity="0.6"/>`,
  can: (col = C.amber) => `
    <rect x="20" y="24" width="60" height="62" rx="6" fill="${C.light}"/>
    <ellipse cx="50" cy="24" rx="30" ry="8" fill="${C.gray}"/><ellipse cx="50" cy="24" rx="24" ry="5" fill="${C.light}"/>
    <rect x="20" y="40" width="60" height="30" fill="${col}"/>
    <ellipse cx="50" cy="86" rx="30" ry="8" fill="${C.light}"/>
    <circle cx="50" cy="55" r="8" fill="${C.white}" opacity="0.8"/>`,
  foodbar: (col = C.orange) => `
    <rect x="10" y="34" width="80" height="34" rx="6" fill="${col}"/>
    <path d="M10 40 l-4 -4 M10 62 l-4 4 M90 40 l4 -4 M90 62 l4 4" stroke="${col}" stroke-width="4"/>
    <rect x="26" y="42" width="48" height="18" rx="4" fill="${C.white}" opacity="0.85"/>
    <rect x="32" y="48" width="22" height="6" rx="3" fill="${col}" opacity="0.7"/>`,
  radio: (col = C.navy) => `
    <path d="M70 18 l12 -14" stroke="${C.slate}" stroke-width="4" stroke-linecap="round"/>
    <rect x="8" y="24" width="84" height="60" rx="10" fill="${col}"/>
    <circle cx="34" cy="54" r="18" fill="${C.slate}"/><circle cx="34" cy="54" r="12" fill="${C.ink}"/>
    ${[0, 1, 2].map((k) => `<circle cx="${28 + k * 6}" cy="${54}" r="1.8" fill="${C.gray}"/>`).join('')}
    <rect x="58" y="36" width="26" height="14" rx="3" fill="${C.teal2}"/>
    <path d="M62 43 h18" stroke="${C.teal}" stroke-width="2"/>
    <circle cx="64" cy="66" r="5" fill="${C.amber}"/><circle cx="78" cy="66" r="5" fill="${C.gray}"/>
    <rect x="44" y="84" width="12" height="6" fill="${col}"/>`,
  flashlight: (col = C.amber) => `
    <path d="M58 30 l30 -10 v60 l-30 -10 z" fill="${col}" opacity="0.25"/>
    <rect x="10" y="38" width="44" height="24" rx="6" fill="${C.ink}"/>
    <path d="M54 34 h10 v32 h-10 z" fill="${C.slate}"/>
    <rect x="22" y="44" width="10" height="12" rx="3" fill="${col}"/>`,
  firstaid: () => `
    <rect x="34" y="12" width="32" height="14" rx="5" fill="none" stroke="${C.red}" stroke-width="5"/>
    <rect x="8" y="22" width="84" height="66" rx="12" fill="${C.white}" stroke="${C.red}" stroke-width="4"/>
    <rect x="42" y="36" width="16" height="40" rx="3" fill="${C.red}"/><rect x="30" y="48" width="40" height="16" rx="3" fill="${C.red}"/>`,
  mask: () => `
    <path d="M10 40 q-6 14 6 22 M90 40 q6 14 -6 22" stroke="${C.gray}" stroke-width="4" fill="none"/>
    <path d="M14 34 q36 -18 72 0 v22 q-36 30 -72 0 z" fill="${C.white}" stroke="${C.line}" stroke-width="3"/>
    <path d="M50 26 v52" stroke="${C.line}" stroke-width="3"/>
    <path d="M24 44 h18 M58 44 h18" stroke="${C.sky}" stroke-width="4" stroke-linecap="round"/>`,
  foil: () => `
    <path d="M14 26 l66 -8 l8 60 l-66 10 z" fill="${C.amber2}"/>
    <path d="M14 26 l66 -8 l4 30 l-66 8 z" fill="${C.light}" opacity="0.9"/>
    <path d="M30 30 l40 -6 M24 58 l56 -8" stroke="${C.white}" stroke-width="3" opacity="0.8"/>`,
  powerbank: () => `
    <rect x="24" y="10" width="52" height="80" rx="10" fill="${C.ink}"/>
    <rect x="34" y="22" width="32" height="40" rx="4" fill="${C.slate}"/>
    ${[0, 1, 2].map((k) => `<rect x="38" y="${48 - k * 11}" width="24" height="8" rx="2" fill="${C.teal2}"/>`).join('')}
    <circle cx="50" cy="76" r="5" fill="${C.teal}"/>`,
  whistle: () => `
    <path d="M14 46 h34 a20 20 0 1 1 -2 22 h-32 z" fill="${C.amber}"/>
    <circle cx="64" cy="57" r="9" fill="${C.amber3}"/><rect x="18" y="50" width="20" height="5" fill="${C.white}" opacity="0.7"/>
    <path d="M70 34 a12 12 0 1 1 10 6" stroke="${C.gray}" stroke-width="3" fill="none"/>`,
  docs: () => `
    <rect x="20" y="14" width="56" height="74" rx="6" fill="${C.white}" stroke="${C.line}" stroke-width="3"/>
    <rect x="28" y="24" width="24" height="24" rx="12" fill="${C.sky}"/><circle cx="40" cy="33" r="6" fill="${C.blue}"/>
    <path d="M32 48 q8 -10 16 0" fill="${C.blue}"/>
    <path d="M30 60 h38 M30 68 h38 M30 76 h24" stroke="${C.line}" stroke-width="4" stroke-linecap="round"/>
    <rect x="60" y="20" width="26" height="40" rx="4" fill="${C.teal}" opacity="0.9"/>`,
  pills: () => `
    <rect x="12" y="30" width="76" height="44" rx="8" fill="${C.violet3}" stroke="${C.violet}" stroke-width="3"/>
    ${[0, 1, 2, 3].map((k) => `<rect x="${18 + k * 17}" y="36" width="13" height="32" rx="4" fill="${C.white}"/><circle cx="${24.5 + k * 17}" cy="52" r="4" fill="${[C.violet, C.amber, C.teal, C.red][k]}"/>`).join('')}`,
  bear: () => `
    <circle cx="28" cy="26" r="12" fill="#B45309"/><circle cx="72" cy="26" r="12" fill="#B45309"/>
    <circle cx="50" cy="44" r="26" fill="#D97706"/><ellipse cx="50" cy="80" rx="26" ry="18" fill="#D97706"/>
    <ellipse cx="50" cy="52" rx="10" ry="7" fill="${C.amber3}"/><circle cx="41" cy="40" r="3" fill="${C.ink}"/><circle cx="59" cy="40" r="3" fill="${C.ink}"/>
    <circle cx="50" cy="49" r="3" fill="${C.ink}"/>`,
  glasses: () => `
    <circle cx="30" cy="54" r="16" fill="${C.sky2}" stroke="${C.ink}" stroke-width="5"/><circle cx="70" cy="54" r="16" fill="${C.sky2}" stroke="${C.ink}" stroke-width="5"/>
    <path d="M46 52 q4 -5 8 0 M14 50 l-8 -8 M86 50 l8 -8" stroke="${C.ink}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  car: (col = C.blue) => `
    <path d="M10 62 l10 -24 q4 -8 12 -8 h36 q8 0 12 8 l10 24 z" fill="${col}"/>
    <path d="M26 54 l6 -16 q2 -3 6 -3 h24 q4 0 6 3 l6 16 z" fill="${C.sky}"/>
    <rect x="6" y="58" width="88" height="20" rx="8" fill="${col}"/>
    <circle cx="28" cy="80" r="10" fill="${C.ink}"/><circle cx="72" cy="80" r="10" fill="${C.ink}"/>
    <circle cx="28" cy="80" r="4" fill="${C.gray}"/><circle cx="72" cy="80" r="4" fill="${C.gray}"/>
    <rect x="10" y="62" width="10" height="6" rx="2" fill="${C.amber2}"/><rect x="80" y="62" width="10" height="6" rx="2" fill="${C.amber2}"/>`,
  building: (col = C.navy) => `
    <rect x="18" y="10" width="64" height="86" rx="4" fill="${col}"/>
    ${[0, 1, 2, 3, 4].map((r) => [0, 1, 2].map((c) => `<rect x="${26 + c * 18}" y="${18 + r * 14}" width="12" height="8" rx="1.5" fill="${(r + c) % 3 ? C.sky : C.amber2}"/>`).join('')).join('')}
    <rect x="42" y="82" width="16" height="14" fill="${C.sky}"/>`,
  clock72: () => `
    <circle cx="50" cy="50" r="44" fill="${C.white}" stroke="${C.blue}" stroke-width="7"/>
    <path d="M50 6 a44 44 0 0 1 38 66" stroke="${C.amber}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <text x="50" y="58" text-anchor="middle" ${FONT} font-size="30" font-weight="800" fill="${C.navy}">72</text>
    <text x="50" y="74" text-anchor="middle" ${FONT} font-size="11" font-weight="700" fill="${C.slate}">HOURS</text>`,
  shield: (col = C.blue) => `
    <path d="M50 6 l38 14 v28 c0 24 -16 40 -38 48 c-22 -8 -38 -24 -38 -48 v-28 z" fill="${col}"/>
    <path d="M50 16 l28 10 v22 c0 18 -12 30 -28 36 z" fill="${C.white}" opacity="0.22"/>
    <path d="M34 50 l12 12 l22 -24" stroke="${C.white}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  pin: (col = C.red) => `
    <path d="M50 94 c-20 -26 -32 -42 -32 -58 a32 32 0 0 1 64 0 c0 16 -12 32 -32 58 z" fill="${col}"/>
    <circle cx="50" cy="36" r="12" fill="${C.white}"/>`,
  house: (col = C.teal) => `
    <path d="M10 48 l40 -36 l40 36" fill="none" stroke="${C.navy}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
    <rect x="20" y="44" width="60" height="48" rx="4" fill="${col}"/>
    <rect x="42" y="62" width="16" height="30" rx="2" fill="${C.navy}"/>
    <rect x="26" y="54" width="12" height="12" rx="2" fill="${C.sky}"/><rect x="62" y="54" width="12" height="12" rx="2" fill="${C.sky}"/>`,
  phone: (screen = C.sky) => `
    <rect x="26" y="6" width="48" height="88" rx="10" fill="${C.ink}"/>
    <rect x="31" y="16" width="38" height="66" rx="4" fill="${screen}"/>
    <rect x="44" y="86" width="12" height="3" rx="1.5" fill="${C.gray}"/>`,
  alertMsg: () => `
    <rect x="34" y="24" width="32" height="22" rx="4" fill="${C.red}"/>
    <path d="M50 29 v8" stroke="${C.white}" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="41" r="2.3" fill="${C.white}"/>
    <path d="M36 54 h28 M36 62 h28 M36 70 h18" stroke="${C.white}" stroke-width="4" stroke-linecap="round"/>`,
  tower: () => `
    <path d="M50 26 l-22 70 M50 26 l22 70 M38 62 h24 M33 78 h34" stroke="${C.navy}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <circle cx="50" cy="22" r="7" fill="${C.red}"/>
    <path d="M32 10 a24 24 0 0 0 0 26 M68 10 a24 24 0 0 1 0 26 M22 2 a38 38 0 0 0 0 42 M78 2 a38 38 0 0 1 0 42" stroke="${C.blue2}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  bolt: (col = C.amber) => `<path d="M58 4 l-34 52 h22 l-8 40 l38 -58 h-24 z" fill="${col}" stroke="${C.navy}" stroke-width="3" stroke-linejoin="round"/>`,
  lantern: () => `
    <path d="M36 14 a14 12 0 0 1 28 0" stroke="${C.ink}" stroke-width="5" fill="none"/>
    <rect x="28" y="18" width="44" height="10" rx="3" fill="${C.ink}"/>
    <rect x="32" y="28" width="36" height="52" rx="6" fill="${C.amber3}" stroke="${C.ink}" stroke-width="4"/>
    <ellipse cx="50" cy="54" rx="10" ry="16" fill="${C.amber}"/>
    <rect x="26" y="80" width="48" height="12" rx="3" fill="${C.ink}"/>`,
  checklist: () => `
    <rect x="18" y="8" width="64" height="86" rx="8" fill="${C.white}" stroke="${C.line}" stroke-width="4"/>
    <rect x="36" y="2" width="28" height="12" rx="4" fill="${C.slate}"/>
    ${[0, 1, 2, 3].map((k) => `<rect x="28" y="${26 + k * 17}" width="10" height="10" rx="2" fill="${k < 3 ? C.teal : C.light}"/>${k < 3 ? `<path d="M30 ${31 + k * 17} l3 3 l5 -6" stroke="${C.white}" stroke-width="2.4" fill="none"/>` : ''}<rect x="44" y="${28 + k * 17}" width="${28 - (k % 2) * 8}" height="6" rx="3" fill="${C.light}"/>`).join('')}`,
  calendar: () => `
    <rect x="12" y="16" width="76" height="76" rx="10" fill="${C.white}" stroke="${C.line}" stroke-width="4"/>
    <rect x="12" y="16" width="76" height="20" rx="10" fill="${C.blue}"/><rect x="12" y="28" width="76" height="8" fill="${C.blue}"/>
    <rect x="28" y="8" width="6" height="16" rx="3" fill="${C.navy}"/><rect x="66" y="8" width="6" height="16" rx="3" fill="${C.navy}"/>
    ${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${22 + c * 16}" y="${44 + r * 15}" width="10" height="9" rx="2" fill="${r === 1 && c === 2 ? C.amber : C.light}"/>`).join('')).join('')}`,
  stairs: () => `
    <rect x="6" y="20" width="88" height="74" rx="6" fill="${C.slate}"/>
    <path d="M18 34 h18 v14 h16 v14 h16 v14 h16 v18 h-66 z" fill="${C.light}"/>
    <path d="M18 34 h18 v14 h16 v14 h16 v14 h16" stroke="${C.navy}" stroke-width="3" fill="none"/>
    <rect x="6" y="6" width="88" height="20" rx="4" fill="${C.teal}"/>
    <path d="M40 16 h20 l-6 -5 M60 16 l-6 5" stroke="${C.white}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  person: (col = C.blue) => `<circle cx="50" cy="22" r="16" fill="#F2C9A0"/><path d="M50 6 a16 16 0 0 1 16 14 q-16 -8 -32 0 a16 16 0 0 1 16 -14 z" fill="${C.ink}"/><path d="M20 96 v-30 a30 30 0 0 1 60 0 v30 z" fill="${col}"/>`,
  scale: () => `
    <rect x="10" y="62" width="80" height="30" rx="8" fill="${C.light}" stroke="${C.line}" stroke-width="3"/>
    <rect x="30" y="68" width="40" height="16" rx="3" fill="${C.ink}"/><text x="50" y="81" text-anchor="middle" ${FONT} font-size="12" font-weight="700" fill="${C.teal2}">kg</text>`,
  chat: () => `
    <path d="M10 16 h60 a10 10 0 0 1 10 10 v30 a10 10 0 0 1 -10 10 h-34 l-16 14 v-14 h-10 a10 10 0 0 1 -10 -10 v-30 a10 10 0 0 1 10 -10 z" fill="${C.violet}"/>
    <circle cx="28" cy="41" r="5" fill="${C.white}"/><circle cx="44" cy="41" r="5" fill="${C.white}"/><circle cx="60" cy="41" r="5" fill="${C.white}"/>`,
  siren: () => `
    <path d="M26 74 v-26 a24 24 0 0 1 48 0 v26 z" fill="${C.red}"/>
    <path d="M38 50 a12 12 0 0 1 12 -12" stroke="${C.white}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.7"/>
    <rect x="18" y="74" width="64" height="14" rx="4" fill="${C.navy}"/>
    <path d="M10 30 l-8 -6 M90 30 l8 -6 M50 10 v-8 M22 14 l-6 -6 M78 14 l6 -6" stroke="${C.amber}" stroke-width="5" stroke-linecap="round"/>`,
  wave: () => `<path d="M4 50 q12 -12 24 0 t24 0 t24 0 t24 0 v40 h-96 z" fill="${C.blue2}"/><path d="M4 66 q12 -10 24 0 t24 0 t24 0 t24 0" stroke="${C.white}" stroke-width="4" fill="none" opacity="0.7"/>`,
  flame: () => `<path d="M50 6 c6 22 30 30 30 56 a30 30 0 0 1 -60 0 c0 -14 8 -22 14 -30 c2 10 8 14 12 14 c-6 -16 0 -30 4 -40 z" fill="${C.orange}"/><path d="M50 50 c4 10 14 14 14 26 a14 14 0 0 1 -28 0 c0 -10 10 -14 14 -26 z" fill="${C.amber2}"/>`,
  crack: () => `<rect x="6" y="58" width="88" height="34" rx="4" fill="${C.slate}"/><path d="M52 58 l-8 12 l10 6 l-10 16" stroke="${C.light}" stroke-width="4" fill="none"/><path d="M20 24 q8 -8 16 0 t16 0 t16 0 t16 0 M20 40 q8 -8 16 0 t16 0 t16 0 t16 0" stroke="${C.amber}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  sun: () => `<circle cx="50" cy="50" r="22" fill="${C.amber}"/>${[...Array(8)].map((_, k) => { const a = (k * Math.PI) / 4; return `<path d="M${50 + Math.cos(a) * 32} ${50 + Math.sin(a) * 32} L${50 + Math.cos(a) * 44} ${50 + Math.sin(a) * 44}" stroke="${C.amber}" stroke-width="6" stroke-linecap="round"/>`; }).join('')}`,
  snow: () => [0, 60, 120].map((r) => `<g transform="rotate(${r} 50 50)"><path d="M50 8 v84 M40 18 l10 8 l10 -8 M40 82 l10 -8 l10 8" stroke="${C.blue2}" stroke-width="6" fill="none" stroke-linecap="round"/></g>`).join(''),
  virus: () => `<circle cx="50" cy="50" r="26" fill="${C.teal}"/>${[...Array(8)].map((_, k) => { const a = (k * Math.PI) / 4; return `<path d="M${50 + Math.cos(a) * 26} ${50 + Math.sin(a) * 26} L${50 + Math.cos(a) * 40} ${50 + Math.sin(a) * 40}" stroke="${C.teal}" stroke-width="6" stroke-linecap="round"/><circle cx="${50 + Math.cos(a) * 42}" cy="${50 + Math.sin(a) * 42}" r="6" fill="${C.teal2}"/>`; }).join('')}<circle cx="42" cy="44" r="5" fill="${C.teal3}"/><circle cx="58" cy="58" r="4" fill="${C.teal3}"/>`,
  radiation: () => `<circle cx="50" cy="50" r="46" fill="${C.amber2}" stroke="${C.navy}" stroke-width="4"/>${[0, 120, 240].map((r) => `<path transform="rotate(${r} 50 50)" d="M50 50 L32 18.8 A36 36 0 0 1 68 18.8 Z" fill="${C.navy}"/>`).join('')}<circle cx="50" cy="50" r="12" fill="${C.amber2}"/><circle cx="50" cy="50" r="8" fill="${C.navy}"/>`,
  dropOff: () => `<path d="M50 6 c14 22 30 38 30 56 a30 30 0 0 1 -60 0 c0 -18 16 -34 30 -56 z" fill="${C.blue3}"/><path d="M14 14 l72 72" stroke="${C.red}" stroke-width="8" stroke-linecap="round"/>`,
  tape: () => `<circle cx="50" cy="50" r="34" fill="${C.gray}"/><circle cx="50" cy="50" r="16" fill="${C.white}"/><path d="M50 84 h40 v-8 h-40" fill="${C.gray}"/>`,
  bag: (col = C.violet) => `<path d="M24 24 h52 l8 70 h-68 z" fill="${col}" opacity="0.85"/><path d="M36 24 q14 -20 28 0" stroke="${col}" stroke-width="5" fill="none"/><path d="M26 40 h48" stroke="${C.white}" stroke-width="3" opacity="0.6"/>`,
  dosimeter: () => `<rect x="24" y="10" width="52" height="82" rx="10" fill="${C.amber}"/><rect x="32" y="20" width="36" height="24" rx="4" fill="${C.ink}"/><path d="M36 36 l6 -8 l6 6 l6 -10 l8 6" stroke="${C.teal2}" stroke-width="3" fill="none"/><circle cx="50" cy="66" r="12" fill="${C.navy}"/>`,
  jerrycan: () => `<path d="M18 22 h50 l14 14 v54 a6 6 0 0 1 -6 6 h-58 a6 6 0 0 1 -6 -6 v-62 a6 6 0 0 1 6 -6 z" fill="${C.blue}"/><rect x="70" y="10" width="12" height="16" rx="3" fill="${C.navy}"/><path d="M24 30 h30 v10 h-30 z" fill="${C.navy}" opacity="0.4"/><path d="M30 56 l30 26 M60 56 l-30 26" stroke="${C.white}" stroke-width="4" opacity="0.5"/>`,
  tool: () => `<path d="M20 80 l40 -40" stroke="${C.slate}" stroke-width="12" stroke-linecap="round"/><path d="M58 22 a20 20 0 1 0 20 20 l-12 -2 l-6 -6 z" fill="${C.slate}"/>`,
  megaphone: () => `<path d="M14 40 h16 l44 -24 v68 l-44 -24 h-16 z" fill="${C.red}"/><rect x="22" y="60" width="12" height="24" rx="4" fill="${C.navy}"/><path d="M82 36 q8 14 0 28" stroke="${C.amber}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  card: () => `<rect x="8" y="20" width="84" height="60" rx="8" fill="${C.white}" stroke="${C.line}" stroke-width="3"/><circle cx="28" cy="44" r="10" fill="${C.sky}"/><path d="M46 38 h36 M46 50 h28 M18 66 h64" stroke="${C.line}" stroke-width="5" stroke-linecap="round"/>`,
};

// ---------- layout helpers ----------
const svg = (w, h, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img"><title>${title}</title>${body}</svg>\n`;
const bgSoft = (w, h, tint = C.sky2, accent = C.sky) => `<rect width="${w}" height="${h}" fill="${tint}"/><circle cx="${w * 0.82}" cy="${h * 0.2}" r="${h * 0.42}" fill="${accent}" opacity="0.55"/><circle cx="${w * 0.12}" cy="${h * 0.95}" r="${h * 0.38}" fill="${accent}" opacity="0.45"/>`;
const write = (name, s) => fs.writeFileSync(path.join(OUT, name), s);
const items = (list, y, size, w) => {   // evenly spaced row of items, each with a floor shadow
  const gap = w / list.length;
  return list.map(([k, ...a], i) => { const x = gap * i + (gap - size) / 2; return shadow(x + size / 2, y + size * 0.97, size * 0.34) + g(x, y, size / 100, I[k](...a)); }).join('');
};

// ---------- heroes ----------
{
  const W = 1200, H = 800;
  const city = [[120, 360, 120, 300], [250, 300, 100, 360], [360, 400, 120, 260], [490, 260, 110, 400], [610, 340, 130, 320], [750, 280, 100, 380], [860, 380, 120, 280], [990, 320, 100, 340]]
    .map(([x, y, w, h], i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${i % 2 ? C.navy : C.blue}" opacity="${i % 2 ? 0.92 : 0.85}"/>` +
      [...Array(Math.floor(h / 46))].map((_, r) => [...Array(Math.floor(w / 34))].map((__, c) => `<rect x="${x + 12 + c * 34}" y="${y + 18 + r * 46}" width="18" height="22" rx="2" fill="${(r * 3 + c + i) % 5 ? C.sky : C.amber2}" opacity="0.85"/>`).join('')).join('')).join('');
  const body = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.sky2}"/><stop offset="1" stop-color="${C.white}"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <circle cx="980" cy="150" r="70" fill="${C.amber3}"/>
    <path d="M70 660 A530 530 0 0 1 1130 660" fill="${C.blue}" opacity="0.07" stroke="${C.blue}" stroke-width="6" stroke-dasharray="2 16" stroke-linecap="round"/>
    <path d="M140 660 A460 460 0 0 1 1060 660" fill="none" stroke="${C.blue}" stroke-width="3" opacity="0.35"/>
    ${city}
    <rect x="0" y="656" width="${W}" height="144" fill="${C.light}"/><rect x="0" y="656" width="${W}" height="8" fill="${C.line}"/>
    ${g(520, 140, 1.6, I.shield())}
    ${g(260, 210, 0.8, I.pin(C.teal))}${g(820, 200, 0.8, I.pin(C.teal))}${g(660, 250, 0.6, I.pin(C.red))}
    ${g(60, 380, 1.4, I.tower())}
    ${shadow(600, 700, 150, 14)}${g(470, 600, 0.95, I.person(C.teal))}${g(560, 620, 0.75, I.person(C.amber))}${g(640, 600, 0.95, I.person(C.blue))}
    ${g(1010, 560, 1.4, I.radio())}`;
  write('hero-home.svg', svg(W, H, body, '보호막 아래의 도시와 가족 — NUKE AEGIS 일러스트'));
}
{
  const W = 1000, H = 800;
  const body = `${bgSoft(W, H, C.sky2, C.sky)}
    <ellipse cx="500" cy="700" rx="420" ry="54" fill="${C.light}"/>
    ${shadow(500, 690, 190, 28)}${g(320, 250, 3.6, I.backpack(C.teal, C.navy))}
    ${g(120, 470, 1.9, I.bottle())}${g(230, 520, 1.5, I.can())}${g(700, 480, 1.9, I.radio())}${g(690, 330, 1.3, I.firstaid())}
    ${g(120, 330, 1.4, I.flashlight())}${g(820, 600, 1.2, I.mask())}${g(60, 620, 1.2, I.foodbar())}${g(860, 430, 1.0, I.powerbank())}
    ${g(720, 70, 2.0, I.clock72())}`;
  void body;   // SAFE72 hero is the campaign photo now (public/safe72/media/hero.webp)
}

// ---------- SAFE72 kit pictures (구성 예시 일러스트) ----------
const KITS = {
  basic: { tint: C.sky2, acc: C.sky, pack: [C.blue, C.navy], row: [['bottle'], ['foodbar'], ['flashlight'], ['firstaid']] },
  standard: { tint: C.sky2, acc: C.sky, pack: [C.blue2, C.navy], row: [['bottle'], ['radio'], ['mask'], ['foil'], ['firstaid']] },
  premium: { tint: C.amber3, acc: '#FDE68A', pack: [C.navy, C.ink], row: [['jerrycan'], ['lantern'], ['powerbank'], ['radio'], ['firstaid']] },
  nuclear: { tint: C.amber3, acc: '#FDE68A', pack: [C.amber, C.navy], row: [['radio'], ['bottle'], ['bag'], ['mask'], ['tape'], ['dosimeter']] },
  family: { tint: C.teal3, acc: '#99F6E4', pack: [C.teal, C.navy], second: true, row: [['radio'], ['firstaid'], ['bottle'], ['can'], ['docs']] },
  kids: { tint: '#FCE7F3', acc: '#FBCFE8', pack: ['#EC4899', C.navy], small: true, row: [['bear'], ['whistle'], ['foodbar'], ['mask'], ['bottle']] },
  senior: { tint: C.violet3, acc: '#DDD6FE', pack: [C.violet, C.navy], row: [['pills'], ['glasses'], ['docs'], ['radio'], ['whistle']] },
  vehicle: { tint: C.sky2, acc: C.sky, pack: null, car: true, row: [['foil'], ['flashlight'], ['bottle'], ['tool'], ['firstaid']] },
  corporate: { tint: C.light, acc: C.line, pack: null, building: true, row: [['firstaid'], ['radio'], ['megaphone'], ['bottle'], ['checklist']] },
};
for (const [id, k] of Object.entries(KITS)) {
  const W = 800, H = 600;
  let hero = '';
  if (k.pack) {
    const s = k.small ? 2.2 : 2.8, x = 400 - 50 * s;
    hero += shadow(400, 70 + 100 * s, 50 * s, 14) + g(x, 70, s, I.backpack(...k.pack));
    if (k.second) hero += shadow(600, 300, 60, 10) + g(540, 170, 1.4, I.backpack(C.amber, C.navy));
  }
  if (k.car) hero += shadow(400, 360, 170, 14) + g(230, 60, 3.4, I.car(C.blue));
  if (k.building) hero += g(130, 60, 2.4, I.building(C.navy)) + [0, 1, 2].map((i) => shadow(490 + i * 110, 350, 50, 9) + g(430 + i * 110, 230, 1.25, I.backpack([C.blue, C.teal, C.amber][i], C.navy))).join('');
  const body = `${bgSoft(W, H, k.tint, k.acc)}<rect x="0" y="420" width="${W}" height="180" fill="${C.white}" opacity="0.65"/>${hero}${items(k.row, 420, 110, W)}`;
  write(`kit-${id}.svg`, svg(W, H, body, `SAFE72 ${id.toUpperCase()} 구성 예시 일러스트 — 실제 제품 사진 아님`));
}

// ---------- magazine & academy thumbnails ----------
const scene = (name, title, tint, acc, parts) => {
  const W = 800, H = 450;
  write(name, svg(W, H, `${bgSoft(W, H, tint, acc)}<rect x="0" y="372" width="${W}" height="78" fill="${C.white}" opacity="0.55"/>${parts.map(([k, x, y, s, ...a]) => (y + s * 100 > 360 ? shadow(x + s * 50, Math.min(y + s * 98, 400), s * 34) : '') + g(x, y, s, I[k](...a))).join('')}`, title));
};
const MAG = {
  'why-72-hours': ['‘72시간’의 의미', C.sky2, C.sky, [['clock72', 300, 90, 2.4], ['calendar', 90, 170, 1.6], ['backpack', 560, 150, 1.9, C.teal, C.navy]]],
  'shelter-is-not-bunker': ['대피시설과 핵벙커의 차이', C.light, C.line, [['stairs', 120, 110, 2.4], ['shield', 470, 90, 2.2, C.amber], ['pin', 660, 170, 1.3, C.teal]]],
  'get-inside-stay-inside': ['들어가고, 머물고, 듣기', C.teal3, '#99F6E4', [['house', 260, 90, 2.6], ['radio', 560, 200, 1.6], ['radiation', 80, 160, 1.4]]],
  'family-contact-plan': ['가족 비상연락망', C.sky2, C.sky, [['phone', 330, 70, 2.8], ['person', 80, 170, 1.9, C.teal], ['person', 200, 230, 1.3, C.amber], ['pin', 560, 120, 1.5, C.red], ['card', 600, 270, 1.5]]],
  'backpack-weight': ['생존배낭 무게', C.amber3, '#FDE68A', [['scale', 260, 110, 2.8], ['backpack', 305, 128, 1.9, C.blue, C.navy], ['bottle', 620, 230, 1.3], ['can', 110, 250, 1.1]]],
  'official-channels': ['공식 재난 정보', C.sky2, C.sky, [['tower', 90, 110, 2.4], ['phone', 360, 70, 2.8, C.red3], ['alertMsg', 360, 70, 2.8], ['radio', 600, 210, 1.6]]],
  'blackout-checklist': ['긴 정전 대비', C.light, C.line, [['bolt', 90, 100, 2.4], ['lantern', 330, 110, 2.4], ['checklist', 560, 110, 2.3]]],
  'ai-in-preparedness': ['AI 상담의 범위', C.violet3, '#DDD6FE', [['chat', 110, 90, 2.6], ['checklist', 420, 100, 2.4], ['shield', 620, 190, 1.6, C.teal]]],
};
// the other magazine/course pictures are SAFE72 campaign photos now (public/safe72/media); only the AI article keeps a drawing
for (const [slug, [t, a, b, p]] of Object.entries(MAG)) if (slug === 'ai-in-preparedness') scene(`mag-${slug}.svg`, `${t} — 일러스트`, a, b, p);
const COURSE = {
  intro: ['생존 준비 입문', C.sky2, C.sky, [['checklist', 150, 90, 2.5], ['shield', 470, 100, 2.4, C.blue]]],
  kit: ['72시간 생존배낭 구성', C.teal3, '#99F6E4', [['backpack', 300, 60, 2.6, C.teal, C.navy], ['bottle', 120, 220, 1.4], ['radio', 590, 220, 1.4], ['firstaid', 600, 90, 1.2]]],
  family: ['가족 비상계획', C.amber3, '#FDE68A', [['person', 220, 150, 2.0, C.blue], ['person', 360, 200, 1.5, C.teal], ['person', 470, 150, 2.0, C.amber], ['pin', 640, 80, 1.4, C.red]]],
  war: ['전쟁 및 공습 대비', C.red3, '#FECACA', [['siren', 140, 110, 2.4], ['stairs', 450, 110, 2.4]]],
  nuclear: ['핵·방사능 재난 대비', C.amber3, '#FDE68A', [['radiation', 100, 120, 2.0], ['house', 330, 90, 2.6], ['radio', 600, 220, 1.5]]],
  shelter: ['민방위 대피시설', C.light, C.line, [['stairs', 260, 90, 2.6], ['pin', 580, 120, 1.6, C.teal]]],
  natural: ['지진·화재·침수', C.sky2, C.sky, [['crack', 80, 150, 2.0], ['flame', 320, 120, 2.2], ['wave', 560, 160, 2.0]]],
  firstaid: ['응급처치 기초', C.red3, '#FECACA', [['firstaid', 200, 80, 2.6], ['person', 520, 150, 2.1, C.teal]]],
  longterm: ['정전·단수·장기 비상', C.light, C.line, [['calendar', 120, 110, 2.2], ['can', 380, 170, 1.7], ['jerrycan', 560, 150, 1.9]]],
  corporate: ['기업·기관 재난안전', C.sky2, C.sky, [['building', 140, 60, 3.0], ['megaphone', 450, 150, 1.8], ['checklist', 620, 150, 1.6]]],
};
void COURSE;   // course thumbnails are campaign photos; kept for regeneration if a photo is removed: scene(`course-${k}.svg`, …)

// ---------- disaster icons (square, for the SAFE72 disaster tabs) ----------
const DIS = { nuclear: ['radiation', C.amber3], war: ['siren', C.red3], quake: ['crack', C.light], fire: ['flame', '#FFEDD5'], flood: ['wave', C.sky],
  blackout: ['bolt', C.amber3], supply: ['dropOff', C.sky2], weather: ['sun', C.amber3], pandemic: ['virus', C.teal3], vehicle: ['car', C.sky2] };
for (const [k, [ic, bg]] of Object.entries(DIS)) write(`dis-${k}.svg`, svg(120, 120, `<rect width="120" height="120" rx="28" fill="${bg}"/>${g(20, 20, 0.8, I[ic]())}`, k));

console.log(`[illust] ${fs.readdirSync(OUT).length} SVG files → ${OUT}`);
