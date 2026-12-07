// NUKE AEGIS — runtime settings. Edit this file on the server / in Cloudflare Pages; no rebuild needed.
// All values here are PUBLIC (sent to every browser). Never put a secret key in this file.
//   cesiumIonToken   : https://ion.cesium.com/tokens  (without it a low-resolution fallback map is shown)
//   googleMapsApiKey : optional, Google Photorealistic 3D Tiles — PAID API, only used when policy allows it (below)
//   populationBase   : optional, address of the population grid tiles (default: /api/pop on the server edition,
//                      /pop on the static edition). See docs/POPULATION_KO.md.
//   apiBase          : optional, Oracle helper API (e.g. 'https://api.example.com'). Empty → static data only.
//   mapStyle         : optional 2D map styles (MapLibre style URLs). Defaults: OpenFreeMap dark / liberty.
//   vworldApiKey     : optional, 국토교통부 브이월드 인증키 (https://www.vworld.kr → 회원가입 → 오픈API → 인증키 발급).
//                      /globe 의 "한국 정밀 3D"(지형·3D 건물)와 브이월드 위성·기본지도에 씁니다. 무료. 브이월드에 등록한
//                      서비스 URL(이 사이트 도메인)에서만 동작하므로 브라우저에 공개돼도 다른 사이트는 쓸 수 없습니다.
//   globe.layers     : optional, /globe 에 더할 GeoJSON 레이어. 같은 사이트 경로(/data/geo/파일.geojson) 또는 https 주소.
//                      kind: shelter(대피시설) | radiation(방사선 측정소) | nuclear(원자력시설) | ring | custom
//
// policy — ZERO COST MODE (docs/ZERO-COST-OPERATIONS.md). While zeroCostMode is true every paid feature stays off,
// whatever its own flag says. Turning a paid feature on is an admin decision that can create charges.
window.AEGIS_CONFIG = {
  cesiumIonToken: '',
  googleMapsApiKey: '',
  populationBase: '',
  apiBase: '',
  // GLOBAL WATCH 글로벌 재난·안보 종합관제 (/globalwatch 메뉴가 품는 화면). https 주소만 받습니다.
  globalWatchUrl: 'https://global-watch-rho.vercel.app/',
  // 지구본·지도 (/globe) — docs/GLOBE_KO.md
  // 브이월드 인증키 (2026-12-07 발급). 브이월드에 등록한 서비스 URL에서만 동작합니다 — 새 도메인을 쓰면 브이월드에서 URL을 추가하세요.
  vworldApiKey: '53C80E6A-978F-45FA-9322-6411E465BF3E',
  globe: {
    layers: [
      // { id: 'my-stations', name: '우리 시 방사선 측정소', kind: 'radiation', url: '/data/geo/my-stations.geojson', color: '#facc15' },
    ],
  },
  mapStyle: { dark: '', light: '' },
  policy: {
    zeroCostMode: true,        // ZERO_COST_MODE
    enablePaidApi: false,      // ENABLE_PAID_API
    enableGoogle3d: false,     // ENABLE_GOOGLE_3D  (needs zeroCostMode:false + enablePaidApi:true)
    enableExternalAi: false,   // ENABLE_EXTERNAL_AI
    enable3dDefault: false,    // ENABLE_3D_DEFAULT (2D map first; the 3D globe loads only on request)
    enableServerReport: false, // ENABLE_SERVER_REPORT (paid report sales)
    enableStaticFallback: true,// ENABLE_STATIC_FALLBACK (built-in map when the tile service is down)
    enableLocalReport: true,   // ENABLE_LOCAL_REPORT (PDF / Word made in the browser)
    enableOfflineGuide: true,  // ENABLE_OFFLINE_GUIDE
    enableUsageMonitoring: true, // ENABLE_USAGE_MONITORING
    enableCesiumIon: true,     // Cesium ion Community (free, non-commercial, quota) — false = free fallback imagery only
  },
  // Official SNS channels for the static edition (the server edition uses the admin screen instead). Leave a value
  // empty until the official account exists: the icon then shows "준비 중". Only the platform's own https address is
  // accepted (pf.kakao.com · youtube.com · instagram.com · tiktok.com). Set enabled:false to hide an icon.
  sns: {
    kakao: { url: '', enabled: true },      // e.g. https://pf.kakao.com/_xxxxxx
    youtube: { url: '', enabled: true },    // e.g. https://www.youtube.com/@channel
    instagram: { url: '', enabled: true },  // e.g. https://www.instagram.com/account
    tiktok: { url: '', enabled: true },     // e.g. https://www.tiktok.com/@account
    newsletter: true,
  },
  // 20-language translation button (aegis-i18n.js). Default = free Google Website Translator (no key, unofficial for
  // new sites — may stop without notice). googleTranslateApiKey = Google Cloud Translation v2 browser key (PAID per
  // character): used only when policy.zeroCostMode is false and policy.enablePaidApi is true. Restrict the key to this
  // site's domain (HTTP referrer) and to the Cloud Translation API.
  i18n: {
    enabled: true,
    position: 'top-right',     // top-right (default; moves below the page's own header buttons) | top-left | bottom-left | bottom-right
    welcome: true,             // first visit: language chooser on the home page (and on any page when the browser language is not Korean)
    googleTranslateApiKey: '',
  },
};
