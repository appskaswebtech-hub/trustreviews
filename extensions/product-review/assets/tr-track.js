/*
 * Trust Reviews: anonymous widget view and click counts.
 * Any element with data-tr-track="<widget key>" is counted once per page
 * view when it is actually on screen ("view"), and once when the shopper
 * first clicks something inside it ("click"). Only those counts are sent:
 * no cookies, no ids, nothing about the shopper. Skipped in the Theme Editor,
 * for automated browsers, and when the shopper declined analytics in the
 * store's cookie banner. Loaded by several blocks; runs once.
 * Speed: on 1 in 10 page views it also sends how long this app's own review
 * requests took and how big this app's own widget files were (Resource
 * Timing), so the merchant can see what the app adds to page load.
 */
(function () {
  if (window.__trTrack) return;
  window.__trTrack = true;
  try {
    if (window.Shopify && window.Shopify.designMode) return;
    if (navigator.webdriver) return;
    if (!('IntersectionObserver' in window) || !window.fetch) return;
  } catch (e) { return; }

  // This app's own files live next to this script: .../assets/tr-track.js
  var ASSET_BASE = '';
  try {
    var src = (document.currentScript && document.currentScript.src) || '';
    var at = src.lastIndexOf('/assets/');
    if (at > 0) ASSET_BASE = src.slice(0, at + 8);
  } catch (e) { /* no base: files are not measured */ }
  var SAMPLE_SPEED = Math.random() < 0.1;

  var KEY_RE = /^[a-z_]{2,40}$/;
  var MAX_EVENTS = 40; // per page view
  var queue = [];
  var sent = 0;
  var timer = null;

  function allowed() {
    try {
      var cp = window.Shopify && window.Shopify.customerPrivacy;
      if (cp && typeof cp.analyticsProcessingAllowed === 'function') return cp.analyticsProcessingAllowed() !== false;
    } catch (e) { /* no consent API: counts carry no personal data */ }
    return true;
  }

  function keyOf(el) {
    var k = el.getAttribute('data-tr-track');
    return k && k !== 'auto' && KEY_RE.test(k) ? k : null;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!queue.length) return;
    var body = JSON.stringify({ type: 'track', events: queue.splice(0, 20) });
    try {
      fetch('/apps/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: body, keepalive: true, credentials: 'same-origin',
      }).catch(function () {});
    } catch (e) { /* never break the page */ }
    if (queue.length) timer = setTimeout(flush, 2000);
  }

  // A design A/B test adds data-tr-ab="<test id>:<a|b>" (reviews-widget.js).
  function push(key, kind, el) {
    if (sent >= MAX_EVENTS || !allowed()) return;
    sent++;
    var ab = (el && el.getAttribute('data-tr-ab') || '').match(/^(\d{1,9}):([ab])$/);
    queue.push(ab ? [key, kind, Number(ab[1]), ab[2]] : [key, kind]);
    if (!timer) timer = setTimeout(flush, 2000);
  }

  // Seen = at least 200px (or half of a smaller widget) on screen.
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      var need = Math.min(200, en.boundingClientRect.height * 0.5);
      if (need <= 0 || en.intersectionRect.height < need) return;
      var k = keyOf(el);
      if (!k) {
        // Widget still finding out which saved widget it is: look again soon.
        setTimeout(function () { io.unobserve(el); io.observe(el); }, 1500);
        return;
      }
      io.unobserve(el);
      push(k, 'v', el);
    });
  }, { threshold: [0, 0.1, 0.25, 0.5, 1] });

  function scan() {
    var els = document.querySelectorAll('[data-tr-track]');
    for (var i = 0; i < els.length; i++) {
      if (els[i].__trObserved) continue;
      els[i].__trObserved = true;
      io.observe(els[i]);
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest('[data-tr-track]');
    if (!el || el.__trClicked) return;
    if (!t.closest('a,button,img,video,input,select,textarea,label,[role="button"],[onclick]')) return;
    var k = keyOf(el);
    if (!k) return;
    el.__trClicked = true;
    push(k, 'c', el);
  }, true);

  var speedSent = false;
  function sendSpeed() {
    if (!SAMPLE_SPEED || speedSent || !allowed()) return;
    speedSent = true;
    try {
      var list = (window.performance && performance.getEntriesByType && performance.getEntriesByType('resource')) || [];
      var api = [], files = 0, bytes = 0, ms = 0;
      for (var i = 0; i < list.length; i++) {
        var e = list[i], n = String(e.name || '');
        if (n.indexOf('/apps/review?') > -1) {
          if (api.length < 10) api.push(Math.round(e.duration));
        } else if (ASSET_BASE && n.indexOf(ASSET_BASE) === 0 && /\.(js|css)(\?|$)/.test(n)) {
          files++;
          bytes += e.encodedBodySize || 0;
          ms = Math.max(ms, Math.round(e.responseEnd - e.startTime));
        }
      }
      if (!api.length && !files) return;
      fetch('/apps/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'speed', api: api, files: files, bytes: bytes, ms: ms }),
        keepalive: true, credentials: 'same-origin',
      }).catch(function () {});
    } catch (e) { /* never break the page */ }
  }
  // Widgets fetch their reviews after the page loads: measure a bit later.
  function speedSoon() { setTimeout(sendSpeed, 5000); }
  if (document.readyState === 'complete') speedSoon();
  else window.addEventListener('load', speedSoon);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { flush(); sendSpeed(); }
  });
  window.addEventListener('pagehide', function () { flush(); sendSpeed(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  setTimeout(scan, 2000);
  setTimeout(scan, 6000);
})();
