// NUKE AEGIS — 20-language translation (v5.6.0). Loaded on every page by app/layout.tsx after aegis-config.js.
// Adds a language button (top-right corner, moved down past each page's own header buttons) and a first-visit
// language chooser; the chosen language is remembered and applied to every page. Translates the Korean UI in the browser. No rebuild needed to configure.
//
// Engines
//  1. "api"    — Google Cloud Translation v2 with a browser key (AEGIS_CONFIG.i18n.googleTranslateApiKey, PAID per
//                character; obeys ZERO COST MODE: used only when policy.zeroCostMode is false and enablePaidApi is true).
//                Translates text nodes IN PLACE and follows React re-renders. Results are cached per language.
//  2. "widget" — Google Website Translator (free, no key). Default. Google no longer offers it to new sites officially,
//                so it may stop working without notice; the button then shows an error and Korean stays on screen.
//
// Settings (optional) in aegis-config.js:  i18n: { enabled: true, position: 'top-right', welcome: true, googleTranslateApiKey: '' }
// Page API: window.AegisI18n.set('en') · .get() · .languages ; event 'aegis:langchange' on window.
// Elements with translate="no" or class "notranslate" stay in Korean. Link: ?lang=vi opens in that language.
(function () {
  'use strict';
  if (window.AegisI18n) return;
  var AC = window.AEGIS_CONFIG || {};
  var CFG = AC.i18n || {};
  if (CFG.enabled === false) return;
  var POL = AC.policy || {};
  var KEY = String(CFG.googleTranslateApiKey || '').trim();
  var PAID_OK = KEY && POL.zeroCostMode === false && POL.enablePaidApi === true;

  var SOURCE = 'ko';
  var STORE = 'aegis-lang';
  var CACHE_PREFIX = 'aegis-tr2-';
  var CACHE_MAX = 4000;

  // [code, native name, Korean name, machine-translation notice in that language]
  var LANGS = [
    ['ko', '한국어', '한국어 (원문)', ''],
    ['en', 'English', '영어', 'Machine translation. In an emergency, follow official government instructions.'],
    ['ja', '日本語', '일본어', '機械翻訳です。緊急時は政府の公式案内に従ってください。'],
    ['zh-CN', '简体中文', '중국어 간체', '机器翻译。紧急情况下请遵循政府官方指示。'],
    ['zh-TW', '繁體中文', '중국어 번체', '機器翻譯。緊急情況下請遵循政府官方指示。'],
    ['vi', 'Tiếng Việt', '베트남어', 'Bản dịch máy. Khi khẩn cấp, hãy làm theo hướng dẫn chính thức của chính phủ.'],
    ['th', 'ไทย', '태국어', 'แปลด้วยเครื่อง ในกรณีฉุกเฉินให้ปฏิบัติตามคำแนะนำอย่างเป็นทางการของรัฐบาล'],
    ['id', 'Bahasa Indonesia', '인도네시아어', 'Terjemahan mesin. Dalam keadaan darurat, ikuti petunjuk resmi pemerintah.'],
    ['tl', 'Filipino', '필리핀어', 'Pagsasalin ng makina. Sa emerhensiya, sundin ang opisyal na tagubilin ng pamahalaan.'],
    ['mn', 'Монгол', '몽골어', 'Машин орчуулга. Онцгой үед засгийн газрын албан ёсны зааврыг дагана уу.'],
    ['uz', 'Oʻzbekcha', '우즈베크어', 'Mashina tarjimasi. Favqulodda vaziyatda hukumatning rasmiy koʻrsatmalariga amal qiling.'],
    ['ne', 'नेपाली', '네팔어', 'यन्त्र अनुवाद। आपतकालमा सरकारको आधिकारिक निर्देशन पालना गर्नुहोस्।'],
    ['ru', 'Русский', '러시아어', 'Машинный перевод. В экстренной ситуации следуйте официальным указаниям властей.'],
    ['uk', 'Українська', '우크라이나어', 'Машинний переклад. У надзвичайній ситуації дотримуйтеся офіційних вказівок влади.'],
    ['es', 'Español', '스페인어', 'Traducción automática. En una emergencia, siga las instrucciones oficiales del gobierno.'],
    ['fr', 'Français', '프랑스어', 'Traduction automatique. En cas d’urgence, suivez les consignes officielles du gouvernement.'],
    ['de', 'Deutsch', '독일어', 'Maschinelle Übersetzung. Folgen Sie im Notfall den offiziellen Anweisungen der Behörden.'],
    ['pt', 'Português', '포르투갈어', 'Tradução automática. Em emergência, siga as orientações oficiais do governo.'],
    ['ar', 'العربية', '아랍어', 'ترجمة آلية. في حالات الطوارئ اتبع التعليمات الرسمية للحكومة.'],
    ['hi', 'हिन्दी', '힌디어', 'मशीन अनुवाद। आपात स्थिति में सरकार के आधिकारिक निर्देशों का पालन करें।'],
    ['tr', 'Türkçe', '튀르키예어', 'Makine çevirisi. Acil durumda hükümetin resmi talimatlarına uyun.'],
  ];
  var CODES = LANGS.map(function (l) { return l[0]; });
  function info(code) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === code) return LANGS[i]; return null; }
  function ls(get, k, v) { try { if (get) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } return null; }

  var current = SOURCE;
  var engine = PAID_OK ? 'api' : 'widget';
  var ui = {};

  // ---------- UI ----------
  var CSS = [
    '.aegis-i18n{position:fixed;z-index:2147483000;font:500 14px/1.4 Pretendard,"Pretendard Variable",system-ui,sans-serif;color:#111}',
    '.aegis-i18n[data-pos="bottom-left"]{left:12px;bottom:calc(44px + env(safe-area-inset-bottom))}',
    '.aegis-i18n[data-pos="bottom-right"]{right:12px;bottom:calc(44px + env(safe-area-inset-bottom))}',
    '.aegis-i18n[data-pos="top-left"]{left:12px;top:calc(12px + env(safe-area-inset-top))}',
    '.aegis-i18n[data-pos="top-right"]{right:10px;top:calc(8px + env(safe-area-inset-top))}',
        '.aegis-i18n__btn{position:relative;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:0;width:44px;height:44px;padding:0;border-radius:50%;border:1px solid #d0d5dd;background:#fff;color:#111;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.12);font:inherit}',
    '.aegis-i18n__btn:focus-visible,.aegis-i18n__opt:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}',
    '.aegis-i18n__btn svg{width:17px;height:17px}','.aegis-i18n__code{font-size:10px;line-height:1;letter-spacing:.02em;margin-top:1px}',
    '.aegis-i18n__dot{position:absolute;top:2px;right:2px;width:9px;height:9px;border-radius:50%;background:#f59e0b;border:1.5px solid #fff}',
    '.aegis-i18n__panel{position:absolute;bottom:52px;left:0;width:min(320px,calc(100vw - 20px));max-height:min(70vh,520px);overflow:auto;background:#fff;border:1px solid #d0d5dd;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:6px}',
    '.aegis-i18n[data-pos$="right"] .aegis-i18n__panel{left:auto;right:0}',
    '.aegis-i18n[data-pos^="top"] .aegis-i18n__panel{bottom:auto;top:52px}',
    '.aegis-i18n__opt{display:flex;justify-content:space-between;gap:8px;width:100%;padding:9px 10px;border:0;border-radius:8px;background:none;color:#111;font:inherit;text-align:left;cursor:pointer}',
    '.aegis-i18n__opt:hover{background:#f2f4f7}',
    '.aegis-i18n__opt[aria-checked="true"]{background:#e8efff;color:#1d4ed8}',
    '.aegis-i18n__opt small{color:#667085;font-weight:400}',
    '.aegis-i18n__note{margin:6px 4px 2px;padding:8px;border-radius:8px;background:#fff7e6;color:#7a4a00;font-size:12px;font-weight:400}',
    '.aegis-i18n__err{margin:6px 4px 2px;padding:8px;border-radius:8px;background:#fdecec;color:#9b1c1c;font-size:12px;font-weight:400}',
    '.aegis-i18n__panel[hidden],.aegis-i18n__err[hidden],.aegis-i18n__dot[hidden],.aegis-i18n__lbl[hidden]{display:none}',
    // hide Google's own toolbar / tooltips (widget engine)
    '.goog-te-banner-frame,.skiptranslate>iframe,#goog-gt-tt,.goog-te-balloon-frame,.VIpgJd-ZVi9od-ORHb-OEVmcd,.VIpgJd-ZVi9od-aZ2wEe-wOHMyf{display:none!important}',
    'body{top:0!important}',
    '#aegis-gt{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}',
    'font>font{background:none!important;box-shadow:none!important}',
    '.aegis-i18n[data-pos="top-right"] .aegis-i18n__panel{position:fixed;bottom:auto;left:auto}',
    // first-visit language chooser
    '.aegis-i18n-welcome{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45);font:500 14px/1.45 Pretendard,"Pretendard Variable",system-ui,sans-serif;color:#111}',
    '.aegis-i18n-welcome__card{position:relative;width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.25);padding:20px}',
    '.aegis-i18n-welcome h2{margin:0 0 2px;font-size:20px;font-weight:700;color:#111}',
    '.aegis-i18n-welcome__sub{margin:0 0 14px;color:#475467;font-size:13px;font-weight:400}',
    '.aegis-i18n-welcome__grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}',
    '.aegis-i18n-welcome__opt{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:10px 12px;border:1px solid #d0d5dd;border-radius:10px;background:#fff;color:#111;font:inherit;text-align:left;cursor:pointer}',
    '.aegis-i18n-welcome__opt:hover{border-color:#1d4ed8;background:#f5f8ff}',
    '.aegis-i18n-welcome__opt:focus-visible,.aegis-i18n-welcome__x:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}',
    '.aegis-i18n-welcome__opt[data-suggest]{border-color:#f59e0b;background:#fffbeb}',
    '.aegis-i18n-welcome__opt small{color:#667085;font-weight:400;font-size:12px}',
    '.aegis-i18n-welcome__x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:50%;background:#f2f4f7;color:#111;font:600 18px/1 system-ui;cursor:pointer}',
    '.aegis-i18n-welcome__fine{margin:14px 0 0;color:#667085;font-size:12px;font-weight:400}',
  ].join('\n');

  var GLOBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>';

  function buildUi() {
    var st = document.createElement('style'); st.id = 'aegis-i18n-css'; st.textContent = CSS; document.head.appendChild(st);
    var box = document.createElement('div');
    box.className = 'aegis-i18n notranslate'; box.setAttribute('translate', 'no');
    box.setAttribute('data-pos', /^(top|bottom)-(left|right)$/.test(CFG.position || '') ? CFG.position : 'top-right');
    box.innerHTML = '<button type="button" class="aegis-i18n__btn" aria-haspopup="true" aria-expanded="false">' + GLOBE +
      '<span class="aegis-i18n__code">KO</span><span class="aegis-i18n__lbl" hidden>한국어</span><span class="aegis-i18n__dot" hidden></span></button>' +
      '<div class="aegis-i18n__panel" role="menu" aria-label="언어 선택 · Language" hidden></div>';
    document.body.appendChild(box);
    ui.box = box; ui.btn = box.querySelector('.aegis-i18n__btn'); ui.lbl = box.querySelector('.aegis-i18n__lbl'); ui.code = box.querySelector('.aegis-i18n__code');
    ui.dot = box.querySelector('.aegis-i18n__dot'); ui.panel = box.querySelector('.aegis-i18n__panel');
    ui.btn.setAttribute('aria-label', '언어 선택 (Language)');
    ui.btn.addEventListener('click', function () { toggle(ui.panel.hidden); });
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) toggle(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ui.panel.hidden) { toggle(false); ui.btn.focus(); } });
    // suggest the browser language once (never switches by itself)
    var nav = (navigator.language || '').toLowerCase();
    var sug = null;
    for (var i = 1; i < CODES.length; i++) { var c = CODES[i].toLowerCase(); if (nav === c || nav.split('-')[0] === c.split('-')[0]) { sug = CODES[i]; if (nav === c) break; } }
    if (nav.indexOf('zh') === 0) sug = /tw|hk|mo|hant/.test(nav) ? 'zh-TW' : 'zh-CN';
    ui.suggest = sug && !nav.startsWith('ko') ? sug : null;
    if (ui.suggest && !ls(true, STORE)) ui.dot.hidden = false;
    renderPanel();
  }

  function renderPanel() {
    var order = LANGS.slice();
    if (ui.suggest) { var si = CODES.indexOf(ui.suggest); order.splice(si, 1); order.splice(1, 0, LANGS[si]); }
    var html = order.map(function (l) {
      var rtl = l[0] === 'ar' ? ' dir="rtl"' : '';
      return '<button type="button" role="menuitemradio" class="aegis-i18n__opt" data-lang="' + l[0] + '" aria-checked="' + (l[0] === current) + '" lang="' + l[0] + '">' +
        '<span' + rtl + '>' + l[1] + '</span><small>' + l[2] + '</small></button>';
    }).join('');
    var note = info(current)[3];
    html += note ? '<p class="aegis-i18n__note" lang="' + current + '"' + (current === 'ar' ? ' dir="rtl"' : '') + '>' + note + '</p>' : '';
    html += '<p class="aegis-i18n__err" role="alert" hidden></p>';
    ui.panel.innerHTML = html;
    ui.err = ui.panel.querySelector('.aegis-i18n__err');
    Array.prototype.forEach.call(ui.panel.querySelectorAll('.aegis-i18n__opt'), function (b) {
      b.addEventListener('click', function () { set(b.getAttribute('data-lang')); toggle(false); ui.btn.focus(); });
    });
    ui.lbl.textContent = info(current)[1];
    ui.code.textContent = current === 'zh-CN' ? 'ZH' : current === 'zh-TW' ? 'TW' : current.toUpperCase();
    ui.btn.setAttribute('aria-label', '언어 선택 (Language): ' + info(current)[1]);
    ui.btn.title = '언어 선택 · Language — ' + info(current)[1];
  }
  function toggle(open) {
    if (open && ui.box.getAttribute('data-pos') === 'top-right') {
      var r = ui.btn.getBoundingClientRect();
      ui.panel.style.top = Math.round(r.bottom + 8) + 'px';
      ui.panel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
      ui.panel.style.maxHeight = Math.max(200, Math.min(560, window.innerHeight - r.bottom - 20)) + 'px';
    }
    ui.panel.hidden = !open; ui.btn.setAttribute('aria-expanded', String(!!open));
    if (open) { ui.dot.hidden = true; var c = ui.panel.querySelector('[aria-checked="true"]'); if (c) c.focus(); }
  }
  function showError(msg) { if (!ui.err) return; ui.err.textContent = msg; ui.err.hidden = !msg; if (msg) toggle(true); }

  // ---------- top-right placement: the corner is shared with each page's own header buttons, so the button moves
  // down (in 4 px steps) until it covers no link, button, field or text. Re-checked on resize and page changes.
  var INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="switch"],[role="checkbox"],[tabindex]:not([tabindex="-1"])';
  function blocked(x, y, relaxed) {
    var hits = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (var i = 0; i < hits.length; i++) {
      var el = hits[i];
      if (ui.box.contains(el) || (ui.welcome && ui.welcome.contains(el))) continue;
      if (el === document.documentElement || el === document.body) return false;
      if (el.tagName.toUpperCase() === 'CANVAS') return false;   // map / globe surface (MapLibre gives its canvas a tabindex)
      if (el.closest && el.closest(INTERACTIVE)) return true;
      if (relaxed) return false;   // second pass: covering plain text or a picture is acceptable, controls never
      for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
      var tag = el.tagName.toUpperCase();
      if (tag === 'IMG' || tag === 'svg' || tag === 'SVG' || tag === 'VIDEO') return true;
      return false;   // topmost element is a plain surface (header bar, card, map canvas)
    }
    return false;
  }
  // 1) a full-width page header touching the top edge → reserve 56 px at its right end (its own buttons shift left)
  //    and put the button in that corner;  2) no header (full-screen map screens) → first free spot going down.
  var host = null, hostPad = '';
  function findHeader(W) {
    var seen = [];
    [[W - 8, 6], [W - 8, 24], [Math.round(W / 2), 6]].forEach(function (p) {
      (document.elementsFromPoint ? document.elementsFromPoint(p[0], p[1]) : []).forEach(function (el) { if (seen.indexOf(el) < 0 && !ui.box.contains(el)) seen.push(el); });
    });
    for (var i = 0; i < seen.length; i++) {
      for (var el = seen[i]; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        if (el === host) return el;
        var r = el.getBoundingClientRect();
        if (r.top <= 2 && r.top > -2 && r.left <= W * 0.1 && r.right >= W - 2 && r.width >= W * 0.85 && r.height >= 36 && r.height <= 180) return el;
      }
    }
    return null;
  }
  function release() { if (host) { host.style.paddingRight = hostPad; host.removeAttribute('data-aegis-i18n-host'); host = null; } }
  function reserve(el) {
    if (host === el) return;
    release();
    host = el; hostPad = el.style.paddingRight || '';
    var pr = parseFloat(getComputedStyle(el).paddingRight) || 0;
    el.style.paddingRight = (pr + (window.innerWidth < 480 ? 52 : 58)) + 'px';
    el.setAttribute('data-aegis-i18n-host', '');
  }
  // a header with no spare room (its items would shrink, wrap or end under the button) is left as it is
  function snapshot(el) {
    var out = [], all = el.querySelectorAll('*');
    for (var i = 0; i < all.length && out.length < 300; i++) {
      var e = all[i], r = e.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      // only what people see or use: text, controls, pictures (flex spacers may shrink freely)
      var meaningful = e.matches(INTERACTIVE) || /^(IMG|SVG|INPUT|SELECT)$/i.test(e.tagName);
      for (var n = e.firstChild; n && !meaningful; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) meaningful = true;
      if (meaningful) out.push([e, r.width, r.height, e.scrollWidth - e.clientWidth, r.left]);
    }
    return out;
  }
  function fits(el, snap, h0, reserved) {
    if (el.getBoundingClientRect().height > h0 + 1 || el.scrollWidth > el.clientWidth + 1) return false;
    var edge = window.innerWidth - reserved, ctl = el.querySelectorAll(INTERACTIVE);
    for (var j = 0; j < ctl.length; j++) { var q = ctl[j].getBoundingClientRect(); if (q.width > 0 && q.right > edge + 1 && q.left < window.innerWidth) return false; }
    for (var i = 0; i < snap.length; i++) {
      var e = snap[i][0], r = e.getBoundingClientRect();
      if (r.width < snap[i][1] - 1 || r.height > snap[i][2] + 1) return false;          // shrank or wrapped
      if (e.scrollWidth - e.clientWidth > snap[i][3] + 1) return false;                // text now overflows its box
    }
    // nothing may end up on top of something else that it did not cover before
    for (var a = 0; a < snap.length; a++) for (var b3 = a + 1; b3 < snap.length; b3++) {
      var A = snap[a][0], B = snap[b3][0];
      if (A.contains(B) || B.contains(A)) continue;
      var ra = A.getBoundingClientRect(), rb = B.getBoundingClientRect();
      var over = ra.left < rb.right - 1 && rb.left < ra.right - 1 && ra.top < rb.bottom - 1 && rb.top < ra.bottom - 1;
      if (over) {
        var wa = snap[a][4], wb = snap[b3][4], was = wa < wb + snap[b3][1] - 1 && wb < wa + snap[a][1] - 1;
        if (!was) return false;
      }
    }
    return true;
  }
  function scanFree(W, H, size, right, from) {
    var t1 = scanPass(W, H, size, right, from, false);
    return t1 >= 0 ? t1 : scanPass(W, H, size, right, from, true);
  }
  function scanPass(W, H, size, right, from, relaxed) {
    var x0 = W - right - size, limit = Math.max((from || 8) + 40, Math.round(H * 0.5)), step = size / 4, pts = [];
    for (var a = 0; a <= 4; a++) for (var b2 = 0; b2 <= 4; b2++) pts.push([a * step, b2 * step]);
    for (var t = from || 8; t <= limit; t += 4) {
      var bad = false;
      for (var k = 0; k < pts.length && !bad; k++) bad = blocked(Math.min(W - 1, x0 + pts[k][0]), Math.min(H - 1, t + pts[k][1]), relaxed);
      if (!bad) return t;
    }
    return -1;
  }
  function place() {
    if (!ui.box || ui.box.getAttribute('data-pos') !== 'top-right' || !ui.panel.hidden) return;
    var W = window.innerWidth, H = window.innerHeight, size = 44, right = W < 480 ? 6 : 10;
    var prev = ui.box.style.visibility; ui.box.style.visibility = 'hidden';
    var hd = findHeader(W), top, how;
    if (hd && host !== hd) {   // try again on every check: fonts and hydration change header widths after the first paint
      var snap = snapshot(hd), h0 = hd.getBoundingClientRect().height;
      reserve(hd);
      if (!fits(hd, snap, h0, W < 480 ? 52 : 58)) release();
    }
    if (hd && host === hd) {
      var r = hd.getBoundingClientRect();
      top = Math.max(4, Math.round(r.top + (Math.min(r.height, 64) - size) / 2)); how = 'header';
    } else if (hd) {
      // header too full: first free spot just below it
      var from = Math.round(hd.getBoundingClientRect().bottom + 6);
      top = scanFree(W, H, size, right, from); how = top < 0 ? 'below-fallback' : 'below';
      if (top < 0) top = from;
    } else {
      release();
      top = scanFree(W, H, size, right); how = top < 0 ? 'fallback' : 'free';
      if (top < 0) top = 8;
    }
    ui.box.style.visibility = prev;
    ui.box.style.top = top + 'px';
    ui.box.style.right = right + 'px';
    ui.box.setAttribute('data-placed', how + ':' + top);
  }
  var placeTimer = 0;
  function schedulePlace(ms) { clearTimeout(placeTimer); placeTimer = setTimeout(place, ms == null ? 250 : ms); }
  function watchPlacement() {
    if (ui.box.getAttribute('data-pos') !== 'top-right') return;
    place(); schedulePlace(600); setTimeout(place, 2000); setTimeout(place, 5000);
    window.addEventListener('resize', function () { schedulePlace(150); });
    window.addEventListener('load', function () { schedulePlace(100); });
    window.addEventListener('popstate', function () { schedulePlace(300); });
    ['pushState', 'replaceState'].forEach(function (m) {
      var orig = history[m];
      history[m] = function () { var r = orig.apply(this, arguments); schedulePlace(400); return r; };
    });
    try { new MutationObserver(function () { schedulePlace(500); }).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* old browser */ }
  }

  // ---------- first visit: language chooser (home page, or any page when the browser language is not Korean) ----------
  var WELCOME = 'aegis-lang-welcome';
  var EMERGENCY = /^\/(now|card|offline)(\/|\.html|$)/;   // never put a dialog in front of emergency guidance
  function isHome() { return /^\/(index\.html)?$/.test(location.pathname); }
  function maybeWelcome(hasLangParam) {
    if (CFG.welcome === false || hasLangParam || ls(true, STORE) || ls(true, WELCOME)) return;
    if (EMERGENCY.test(location.pathname)) return;
    if (!isHome() && !ui.suggest) return;
    var order = LANGS.slice();
    if (ui.suggest) { var si = CODES.indexOf(ui.suggest); order.splice(si, 1); order.splice(1, 0, LANGS[si]); }
    var w = document.createElement('div');
    w.className = 'aegis-i18n-welcome notranslate'; w.setAttribute('translate', 'no');
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'aegis-i18n-welcome-h');
    w.innerHTML = '<div class="aegis-i18n-welcome__card">' +
      '<button type="button" class="aegis-i18n-welcome__x" aria-label="닫기 (한국어로 계속) · Close">×</button>' +
      '<h2 id="aegis-i18n-welcome-h">언어를 선택하세요 · Choose your language</h2>' +
      '<p class="aegis-i18n-welcome__sub">选择语言 · 言語を選択 · Chọn ngôn ngữ · Выберите язык · اختر اللغة</p>' +
      '<div class="aegis-i18n-welcome__grid">' + order.map(function (l) {
        return '<button type="button" class="aegis-i18n-welcome__opt" data-lang="' + l[0] + '" lang="' + l[0] + '"' + (l[0] === ui.suggest ? ' data-suggest' : '') + '>' +
          '<span' + (l[0] === 'ar' ? ' dir="rtl"' : '') + '>' + l[1] + '</span><small>' + l[2] + '</small></button>';
      }).join('') + '</div>' +
      '<p class="aegis-i18n-welcome__fine">고른 언어는 모든 페이지에 자동으로 적용됩니다. 오른쪽 위 지구본 버튼으로 언제든 바꿀 수 있습니다.<br>' +
      'Your choice applies to every page. Change it any time with the globe button at the top right. Machine translation — in an emergency, follow official government instructions.</p></div>';
    document.body.appendChild(w); ui.welcome = w;
    var before = document.activeElement;
    function close(lang) {
      ls(false, WELCOME, 'done');
      if (w.parentNode) w.parentNode.removeChild(w);
      ui.welcome = null;
      document.removeEventListener('keydown', onKey, true);
      if (lang) set(lang); else ls(false, STORE, SOURCE);
      try { (before && before.focus ? before : ui.btn).focus(); } catch (e) { /* ignore */ }
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); return; }
      if (e.key !== 'Tab') return;
      var f = w.querySelectorAll('button'); var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button');
      if (e.target === w || (b && b.classList.contains('aegis-i18n-welcome__x'))) { close(null); return; }
      if (b && b.getAttribute('data-lang')) close(b.getAttribute('data-lang'));
    });
    var focusEl = w.querySelector(ui.suggest ? '[data-suggest]' : '.aegis-i18n-welcome__opt');
    if (focusEl) focusEl.focus();
  }

  // ---------- engine 1: Cloud Translation API (in place) ----------
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1, TEXTAREA: 1, SVG: 1, CANVAS: 1, MATH: 1 };
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  var orig = new WeakMap();     // text node -> original Korean
  var written = new WeakMap();  // text node -> text we wrote
  var attrOrig = new WeakMap(); // element -> {attr: original}
  var tracked = new Set();
  var cache = {}; var pending = {}; var observer = null; var timer = 0;
  var HANGUL = /[가-힣]/;

  function skipped(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP[e.tagName.toUpperCase()]) return true;
      if (e.getAttribute('translate') === 'no' || (e.classList && e.classList.contains('notranslate'))) return true;
      if (e.isContentEditable) return true;
    }
    return false;
  }
  function loadCache(lang) {
    if (cache[lang]) return cache[lang];
    var c = {}; try { c = JSON.parse(ls(true, CACHE_PREFIX + lang) || '{}') || {}; } catch (e) { c = {}; }
    return (cache[lang] = c);
  }
  function saveCache(lang) {
    var c = cache[lang]; var keys = Object.keys(c);
    if (keys.length > CACHE_MAX) keys.slice(0, keys.length - CACHE_MAX).forEach(function (k) { delete c[k]; });
    try { localStorage.setItem(CACHE_PREFIX + lang, JSON.stringify(c)); } catch (e) { /* quota */ }
  }
  // numbers-only changes (countdowns, live values) reuse one translation: digits become placeholders
  function shape(s) { var nums = []; var t = s.replace(/\d+(?:[.,:]\d+)*/g, function (m) { nums.push(m); return '⟦' + (nums.length - 1) + '⟧'; }); return { key: t, nums: nums }; }
  function unshape(t, nums) { return t.replace(/⟦(\d+)⟧/g, function (_, i) { return nums[+i] != null ? nums[+i] : ''; }); }

  function collect(root, out) {
    if (!root) return;
    if (root.nodeType === 3) { out.push(root); return; }
    if (root.nodeType !== 1 || skipped(root)) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) return (SKIP[n.tagName.toUpperCase()] || n.getAttribute('translate') === 'no' || n.classList.contains('notranslate')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    var n; while ((n = w.nextNode())) out.push(n);
    var els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[title],[aria-label],img[alt]') : [];
    Array.prototype.forEach.call([root].concat(Array.prototype.slice.call(els)), function (el) { if (el.nodeType === 1 && !skipped(el)) out.push(el); });
  }

  function apply(items) {
    var lang = current; if (lang === SOURCE || engine !== 'api') return;
    var c = loadCache(lang); var need = {};
    var jobs = [];
    items.forEach(function (n) {
      if (n.nodeType === 3) {
        var v = n.nodeValue;
        if (written.get(n) !== v) { orig.set(n, v); tracked.add(n); }
        var o = orig.get(n); if (!o || !HANGUL.test(o)) return;
        jobs.push({ n: n, o: o });
      } else {
        var store = attrOrig.get(n) || {};
        ATTRS.forEach(function (a) {
          if (!n.hasAttribute(a)) return; var v = n.getAttribute(a);
          if (store['w' + a] !== v) store[a] = v;
          if (store[a] && HANGUL.test(store[a])) jobs.push({ el: n, a: a, o: store[a], st: store });
        });
        attrOrig.set(n, store); tracked.add(n);
      }
    });
    jobs.forEach(function (j) {
      var lead = j.o.match(/^\s*/)[0], tail = j.o.match(/\s*$/)[0];
      var sh = shape(j.o.trim()); j.sh = sh; j.lead = lead; j.tail = tail;
      if (c[sh.key] == null) need[sh.key] = 1;
    });
    function write() {
      if (current !== lang) return;
      jobs.forEach(function (j) {
        var t = c[j.sh.key]; if (t == null) return;
        var out = j.lead + unshape(t, j.sh.nums) + j.tail;
        if (j.n) { if (j.n.nodeValue !== out) { written.set(j.n, out); j.n.nodeValue = out; } }
        else { j.st['w' + j.a] = out; if (j.el.getAttribute(j.a) !== out) j.el.setAttribute(j.a, out); }
      });
    }
    var keys = Object.keys(need).filter(function (k) { return !pending[lang + '\u0000' + k]; });
    write();
    if (!keys.length) return;
    keys.forEach(function (k) { pending[lang + '\u0000' + k] = 1; });
    var batches = []; for (var i = 0; i < keys.length; i += 100) batches.push(keys.slice(i, i + 100));
    batches.forEach(function (b) {
      fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(KEY), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: b, source: SOURCE, target: lang, format: 'text' }),
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) {
          (d.data.translations || []).forEach(function (t, i) { c[b[i]] = t.translatedText; });
          saveCache(lang); write();
        })
        .catch(function () {
          // key refused / quota / offline → fall back to the free widget
          b.forEach(function (k) { delete pending[lang + '\u0000' + k]; });
          if (engine === 'api') { engine = 'widget'; restoreApi(); widgetSet(lang); }
        });
    });
  }
  function startObserver() {
    if (observer) return;
    var queue = [];
    observer = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'characterData') queue.push(m.target);
        else if (m.type === 'attributes') queue.push(m.target);
        else Array.prototype.forEach.call(m.addedNodes, function (n) { collect(n, queue); });
      });
      clearTimeout(timer); timer = setTimeout(function () { var q = queue; queue = []; apply(q.filter(function (n) { return n.isConnected && (n.nodeType !== 3 || !skipped(n.parentElement)); })); }, 120);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function restoreApi() {
    if (observer) { observer.disconnect(); observer = null; }
    tracked.forEach(function (n) {
      if (!n.isConnected) return;
      if (n.nodeType === 3) { var o = orig.get(n); if (o != null && n.nodeValue === written.get(n)) n.nodeValue = o; written.delete(n); }
      else { var st = attrOrig.get(n) || {}; ATTRS.forEach(function (a) { if (st[a] != null && n.getAttribute(a) === st['w' + a]) n.setAttribute(a, st[a]); delete st['w' + a]; }); }
    });
    tracked.clear();
    document.title = docTitle;
  }
  var docTitle = document.title;
  function apiSet(lang) {
    if (lang === SOURCE) { restoreApi(); return; }
    var items = []; collect(document.body, items); apply(items);
    startObserver();
    // tab title
    var c = loadCache(lang); var sh = shape(docTitle);
    if (c[sh.key]) document.title = unshape(c[sh.key], sh.nums);
  }

  // ---------- engine 2: Google Website Translator ----------
  var gtState = 0; // 0 none, 1 loading, 2 ready, -1 failed
  var gtWaiting = null;
  function gtCookie(lang) {
    var v = lang === SOURCE ? '' : '/' + SOURCE + '/' + lang;
    var host = location.hostname; var exp = v ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'googtrans=' + v + ';path=/' + exp;
    if (host.indexOf('.') > 0) document.cookie = 'googtrans=' + v + ';path=/;domain=' + host + exp;
  }
  function gtLoad(cb) {
    if (gtState === 2) return cb(true);
    gtWaiting = cb;
    if (gtState === 1) return;
    gtState = 1;
    var holder = document.createElement('div'); holder.id = 'aegis-gt'; holder.className = 'notranslate'; document.body.appendChild(holder);
    window.__aegisGtInit = function () {
      try {
        new window.google.translate.TranslateElement({ pageLanguage: SOURCE, includedLanguages: CODES.slice(1).join(','), autoDisplay: false }, 'aegis-gt');
        gtState = 2;
      } catch (e) { gtState = -1; }
      waitCombo(0);
    };
    var s = document.createElement('script');
    s.src = 'https://translate.google.com/translate_a/element.js?cb=__aegisGtInit';
    s.async = true;
    s.onerror = function () { gtState = -1; if (gtWaiting) { var w = gtWaiting; gtWaiting = null; w(false); } };
    document.head.appendChild(s);
    setTimeout(function () { if (gtState === 1) { gtState = -1; if (gtWaiting) { var w = gtWaiting; gtWaiting = null; w(false); } } }, 15000);
  }
  function waitCombo(n) {
    var sel = document.querySelector('#aegis-gt select.goog-te-combo');
    if (sel || n > 50 || gtState === -1) { var w = gtWaiting; gtWaiting = null; if (w) w(!!sel); return; }
    setTimeout(function () { waitCombo(n + 1); }, 100);
  }
  function widgetSet(lang) {
    gtCookie(lang);
    if (lang === SOURCE) {
      var sel0 = document.querySelector('#aegis-gt select.goog-te-combo');
      if (sel0) { sel0.value = SOURCE; sel0.dispatchEvent(new Event('change')); }
      // Google's "show original" leaves wrapped text behind on some pages → reload only when the page was translated
      if (document.documentElement.className.indexOf('translated-') >= 0) location.reload();
      return;
    }
    gtLoad(function (ok) {
      if (!ok) { showError('번역 서비스에 연결하지 못했습니다. 인터넷 연결을 확인하거나 잠시 뒤 다시 시도하세요. (Translation service unavailable)'); return; }
      var sel = document.querySelector('#aegis-gt select.goog-te-combo');
      sel.value = lang; sel.dispatchEvent(new Event('change'));
      setTimeout(function () { if (sel.value !== lang) { sel.value = lang; sel.dispatchEvent(new Event('change')); } }, 400);
    });
  }

  // ---------- public ----------
  function set(lang) {
    if (CODES.indexOf(lang) < 0) lang = SOURCE;
    var prev = current; current = lang;
    ls(false, STORE, lang);
    showError('');
    document.documentElement.setAttribute('data-aegis-lang', lang);
    if (engine === 'api') apiSet(lang); else if (lang !== prev || lang !== SOURCE) widgetSet(lang);
    renderPanel();
    try { window.dispatchEvent(new CustomEvent('aegis:langchange', { detail: { lang: lang, engine: engine } })); } catch (e) { /* old browser */ }
  }
  window.AegisI18n = { set: set, get: function () { return current; }, languages: LANGS.map(function (l) { return { code: l[0], name: l[1], ko: l[2] }; }), engine: function () { return engine; } };

  function boot() {
    buildUi();
    watchPlacement();
    var q = null; try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { /* old browser */ }
    var saved = ls(true, STORE);
    var want = (q && CODES.indexOf(q) >= 0) ? q : saved;
    if (want && want !== SOURCE) set(want);
    else if (!want) gtCookie(SOURCE);
    maybeWelcome(!!(q && CODES.indexOf(q) >= 0));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
