// Integration test for /api/earth-search against the mock geocoder.
// Usage: start the app with NOMINATIM_BASE_URL=http://127.0.0.1:4010 SEARCH_UPSTREAM_INTERVAL_MS=1100 (emulates the public 1 req/s policy) SEARCH_PER_IP_PER_MIN=6 SEARCH_TIMEOUT_MS=1500,
// then: node scripts/test-search.mjs http://localhost:3100
const base = process.argv[2] || 'http://localhost:3000';
const mock = 'http://127.0.0.1:4010';
let fail = 0;
const ok = (c, m) => (console.log((c ? 'PASS ' : 'FAIL ') + m), c || fail++);
const get = (q, ip = '1.1.1.1') => fetch(`${base}/api/earth-search?q=${encodeURIComponent(q)}`, { headers: { 'x-forwarded-for': ip } });

let r = await get('a');
ok(r.status === 400, `too short query -> 400 (${r.status})`);
r = await get('x'.repeat(101));
ok(r.status === 400, `too long query -> 400 (${r.status})`);

r = await get('서울', '2.2.2.2');
let j = await r.json();
ok(r.status === 200 && j.results.length === 1, `search returns mapped results, drops invalid rows (${r.status}, ${j.results?.length})`);
ok(j.results[0].nameKo === '서울특별시' && j.results[0].nameEn === 'Seoul' && j.results[0].bbox?.length === 4, 'Korean + English names and bbox mapped');
r = await get('서울', '2.2.2.2');
j = await r.json();
ok(j.cached === true, 'second identical query served from cache');

// concurrent identical queries -> one upstream call; distinct queries spaced >= 1 s
const before = (await (await fetch(mock + '/__log')).json()).length;
await Promise.all([get('Paris', '3.3.3.3'), get('Paris', '3.3.3.4'), get('Berlin', '3.3.3.5'), get('Tokyo', '3.3.3.6')]);
const log = await (await fetch(mock + '/__log')).json();
const fresh = log.slice(before);
ok(fresh.filter((e) => e.q === 'Paris').length === 1, `duplicate in-flight queries deduplicated (${fresh.filter((e) => e.q === 'Paris').length} upstream call)`);
const gaps = fresh.slice(1).map((e, i) => e.t - fresh[i].t);
ok(gaps.every((g) => g >= 1000), `upstream calls spaced >= 1s (gaps ${gaps.join(', ')} ms)`);
ok(fresh.every((e) => /GlobalEarthExplorer\/1\.1 \(.+@.+\)/.test(e.ua)), 'User-Agent identifies app and contact email');

r = await get('nothing', '4.4.4.4');
j = await r.json();
ok(r.status === 200 && j.results.length === 0, 'empty result handled');
r = await get('boom', '4.4.4.5');
ok(r.status === 502, `upstream 500 -> 502 (${r.status})`);
r = await get('slow', '4.4.4.6');
ok(r.status === 504, `upstream timeout -> 504 (${r.status})`);

// per-IP limit (SEARCH_PER_IP_PER_MIN=6): uncached queries from one IP
let last;
for (let i = 0; i < 7; i++) last = await get('limit-test-' + i, '9.9.9.9');
ok(last.status === 429 && last.headers.get('retry-after'), `7th request in a minute from one IP -> 429 with Retry-After (${last.status})`);
const other = await get('서울', '9.9.9.9');
ok(other.status === 200, 'cached answers still served to a limited IP');

console.log(fail ? `\n${fail} test(s) failed` : '\nall search API tests passed');
process.exit(fail ? 1 : 0);
