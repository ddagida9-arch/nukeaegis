// Integration test for /api/place-info against the mock Wikipedia in scripts/mock-nominatim.mjs.
// Start the app with WIKI_BASE_URL=http://127.0.0.1:4010 PLACEINFO_PER_IP_PER_MIN=5, then:
//   node scripts/test-place-info.mjs http://localhost:3100
const base = process.argv[2] || 'http://localhost:3000';
let fail = 0;
const ok = (c, m) => (console.log((c ? 'PASS ' : 'FAIL ') + m), c || fail++);
const get = (qs, ip = '5.5.5.5') => fetch(`${base}/api/place-info?${qs}`, { headers: { 'x-forwarded-for': ip } });

let r = await get('lat=999&lon=0');
ok(r.status === 400, `bad coordinates -> 400 (${r.status})`);
r = await get('lat=48.8584&lon=2.2945&lang=ko&title=' + encodeURIComponent('에펠탑'));
let j = await r.json();
ok(r.status === 200 && j.summary?.title === '에펠탑' && j.summary.thumb, 'summary with photo for the titled place');
ok(j.nearby.length === 2 && j.nearby[0].title === 'Near sight' && j.nearby[0].thumb && j.nearby[0].dist > 100 && j.nearby[0].dist < 130, `nearby sorted photo-first with distance (${j.nearby.map((n) => n.title + ':' + n.dist).join(', ')})`);
r = await get('lat=48.8584&lon=2.2945&lang=ko&title=' + encodeURIComponent('에펠탑'));
j = await r.json();
ok(j.cached === true, 'second request served from cache');
r = await get('lat=37.55&lon=126.98&lang=ko');
j = await r.json();
ok(j.summary?.title === 'Near sight', 'no title: nearest landmark within 1.5 km becomes the summary');
r = await get('lat=-70&lon=10&lang=ko&title=' + encodeURIComponent('없는곳'));
j = await r.json();
ok(r.status === 200 && j.lang === 'en' && j.nearby.length === 2, 'empty Korean result falls back to English Wikipedia');
let last;
for (let i = 0; i < 6; i++) last = await get(`lat=1.${i}&lon=1`, '6.6.6.6');
ok(last.status === 429, `per-IP limit -> 429 (${last.status})`);
console.log(fail ? `\n${fail} test(s) failed` : '\nall place-info API tests passed');
process.exit(fail ? 1 : 0);
