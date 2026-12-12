// NUKE AEGIS — adds a "효과 반경 지도" shortcut to the main screen.
// The main screen is a prebuilt Next.js export, so this small script adds the link after the page has loaded
// instead of editing the build output. Change POSITION below to move the button.
(function () {
  'use strict';
  if (location.pathname.indexOf('/map') === 0) return;
  var POSITION = 'left: max(12px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom));';

  function add() {
    if (document.getElementById('aegis-map-link')) return;
    var a = document.createElement('a');
    a.id = 'aegis-map-link';
    a.href = '/map/';
    a.textContent = '효과 반경 지도';
    a.setAttribute('aria-label', '효과 반경 지도 열기');
    a.style.cssText = 'position:fixed;z-index:2147483000;' + POSITION +
      'padding:8px 14px;border-radius:999px;background:#2fd3f0;color:#04121f;' +
      'font:700 13px "IBM Plex Sans KR","Malgun Gothic",system-ui,sans-serif;' +
      'text-decoration:none;box-shadow:0 2px 10px rgba(0,0,0,.45);';
    document.body.appendChild(a);
  }

  // wait until the app has rendered so the button is not wiped by hydration
  if (document.readyState === 'complete') setTimeout(add, 1500);
  else window.addEventListener('load', function () { setTimeout(add, 1500); });
})();
