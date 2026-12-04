// Local stand-in for Nominatim used only by scripts/test-search.mjs.
import http from 'node:http';
const port = Number(process.env.MOCK_PORT || 4010);
const log = [];
http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__log') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(log));
    }
    // ---- mock Wikipedia (used by scripts/test-place-info.mjs) ----
    const wm = u.pathname.match(/^\/(ko|en)\/(api\/rest_v1\/page\/summary\/(.+)|w\/api\.php)$/);
    if (wm) {
      log.push({ wiki: u.pathname, t: Date.now(), ua: req.headers['user-agent'] });
      res.setHeader('content-type', 'application/json');
      const lang = wm[1];
      if (wm[3]) {
        const title = decodeURIComponent(wm[3]);
        if (title === 'Nowhere' || title === '없는곳') { res.statusCode = 404; return res.end('{}'); }
        return res.end(JSON.stringify({ type: 'standard', title: title.replace(/_/g, ' '), extract: `${title} summary (${lang})`, description: 'landmark', thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' }, content_urls: { desktop: { page: `https://${lang}.wikipedia.org/wiki/${title}` } } }));
      }
      const [la, lo] = (u.searchParams.get('ggscoord') || '0|0').split('|').map(Number);
      if (lang === 'ko' && la < -60) return res.end(JSON.stringify({ batchcomplete: true }));
      return res.end(JSON.stringify({ query: { pages: [
        { title: 'Far thing', coordinates: [{ lat: la + 0.02, lon: lo }] },
        { title: 'Near sight', description: 'tower', thumbnail: { source: 'https://upload.wikimedia.org/n.jpg' }, coordinates: [{ lat: la + 0.001, lon: lo }] },
        { title: 'No coords' },
      ] } }));
    }
    const q = u.searchParams.get('q') || '';
    log.push({ q, t: Date.now(), ua: req.headers['user-agent'], lang: u.searchParams.get('accept-language') });
    if (q === 'slow') return setTimeout(() => res.end('[]'), 20000);
    if (q === 'boom') {
      res.statusCode = 500;
      return res.end('err');
    }
    res.setHeader('content-type', 'application/json');
    if (q === 'nothing') return res.end('[]');
    res.end(
      JSON.stringify([
        { place_id: 1, lat: '37.5666791', lon: '126.9782914', name: '서울특별시', display_name: '서울특별시, 대한민국', addresstype: 'city', boundingbox: ['37.4285424', '37.7014794', '126.7644328', '127.1837702'], namedetails: { name: '서울특별시', 'name:ko': '서울특별시', 'name:en': 'Seoul' } },
        { place_id: 2, lat: 'x', lon: '1' },
      ]),
    );
  })
  .listen(port, () => console.log('mock nominatim on', port));
