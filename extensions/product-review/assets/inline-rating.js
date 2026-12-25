/* Trust Reviews — Star Rating Text block (blocks/inline-rating.liquid).
 * Moved out of the block so the theme extension stays under Shopify's
 * 100 KB Liquid limit; the block calls TrustInlineRating(cfg) with its settings. */
window.TrustInlineRating = function (cfg) {
  var SHOP       = cfg.shop;
  var LOCALE     = cfg.locale;
  var STAR_COLOR = cfg.starColor;
  var TEXT_COLOR = cfg.textColor;
  var STAR_SIZE  = cfg.starSize;
  var STAR_GAP   = cfg.starGap;
  var SHOW_TEXT  = cfg.showText;
  var FORMAT     = cfg.format;
  // Off by default: a product with no reviews shows nothing. On: grey stars + "0.0 (0)".
  var SHOW_EMPTY = cfg.showEmpty;
  var CACHE_TTL  = 3600000; // 1 hour in ms

  function starsHTML(avg) {
    var out = '';
    for (var i = 0; i < 5; i++) {
      var color = i < Math.round(avg) ? STAR_COLOR : '#8a8a8a';
      out += '<span style="color:' + color + '" class="tr-extensions-product-review-blocks-inline-rating-span-5">&#9733;</span>';
    }
    return out;
  }

  function formatText(avg, total, t) {
    var n = total.toLocaleString();
    var r = (t && t.reviewsWord) || 'reviews';
    var o = (t && t.outOf5)     || 'out of 5';
    if (FORMAT === 'short') return avg.toFixed(1) + ' (' + n + ' ' + r + ')';
    if (FORMAT === 'count') return n + ' ' + r;
    return avg.toFixed(1) + ' ' + o + ' · ' + n + ' ' + r;
  }

  // Cache key includes locale so switching language fetches fresh data
  function cacheKey(productId) {
    return 'tr-ir-' + SHOP + '-' + productId + '-' + LOCALE;
  }

  function readCache(productId) {
    try {
      var raw = localStorage.getItem(cacheKey(productId));
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts < CACHE_TTL) return parsed;
    } catch (e) {}
    return null;
  }

  function writeCache(productId, avg, total, t) {
    try {
      localStorage.setItem(cacheKey(productId), JSON.stringify({ avg: avg, total: total, t: t, ts: Date.now() }));
    } catch (e) {}
  }

  function applyToStarEl(el, avg) {
    if (!avg && !SHOW_EMPTY) { el.style.display = 'none'; return; }
    el.style.display    = 'inline-flex';
    el.style.alignItems = 'center';
    el.style.gap        = STAR_GAP + 'px';
    el.style.fontSize   = STAR_SIZE + 'px';
    el.innerHTML        = starsHTML(avg);
  }

  function renderEl(el, avg, total, t) {
    if (!avg && !SHOW_EMPTY) { el.style.display = 'none'; return; }
    var starsEl = el.querySelector('.trust-ir__stars');
    var textEl  = el.querySelector('.trust-ir__text');
    if (starsEl) applyToStarEl(starsEl, avg);
    if (textEl && SHOW_TEXT) textEl.textContent = avg ? formatText(avg, total, t) : '0.0 (0)';
  }

  function renderCountEl(el, avg, total, t) {
    if (!total) { el.style.display = 'none'; return; }
    var r = (t && t.reviewsWord) || 'reviews';
    el.style.display    = 'inline-flex';
    el.style.alignItems = 'center';
    el.style.gap        = '4px';
    el.innerHTML =
      '<span style="font-weight:700;color:' + STAR_COLOR + '" class="tr-extensions-product-review-blocks-inline-rating-span-6">' + total.toLocaleString() + '</span>' +
      '<span style="color:#6b7280;font-size:0.9em" class="tr-extensions-product-review-blocks-inline-rating-span-7"> ' + r + '</span>';
  }

  function populate(el, productId, isCountOnly) {
    if (el.dataset.trDone) return;
    el.dataset.trDone = '1';

    var cached = readCache(productId);
    if (cached) {
      if (isCountOnly) renderCountEl(el, cached.avg, cached.total, cached.t);
      else             renderEl(el, cached.avg, cached.total, cached.t);
    }

    fetch('/apps/review?shop=' + SHOP + '&productId=' + productId + '&locale=' + encodeURIComponent(LOCALE) + (window.Shopify&&window.Shopify.designMode?'&designMode=1':''))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var avg   = d.averageRating || 0;
        var total = d.total || 0;
        var t     = d.translations || {};
        writeCache(productId, avg, total, t);
        if (isCountOnly) renderCountEl(el, avg, total, t);
        else             renderEl(el, avg, total, t);
      })
      .catch(function () {});
  }

  // Initialise the block element itself
  var blockEl = document.getElementById(cfg.elId);
  if (blockEl) populate(blockEl, blockEl.dataset.productId, false);

  // Auto-initialise <div data-trust-product-id="..." class="tr-extensions-product-review-blocks-inline-rating-div-8"> shortcode elements
  document.querySelectorAll('[data-trust-product-id]:not([data-tr-done])').forEach(function (el) {
    var pid = el.dataset.trustProductId;
    el.innerHTML =
      '<span class="trust-ir__stars" style="display:inline-flex;align-items:center;gap:' + STAR_GAP + 'px;font-size:' + STAR_SIZE + 'px;">' +
        '<span style="color:#8a8a8a" class="tr-extensions-product-review-blocks-inline-rating-span-9">&#9733;</span>'.repeat(5) +
      '</span>' +
      (SHOW_TEXT ? '<span class="trust-ir__text" style="font-size:' + Math.round(STAR_SIZE * 0.8) + 'px;color:' + TEXT_COLOR + ';margin-left:6px;"></span>' : '');
    el.style.cssText += ';display:inline-flex!important;align-items:center;gap:6px;flex-wrap:wrap;';
    populate(el, pid, false);
  });

  // Auto-initialise <span data-trust-count="..." class="tr-extensions-product-review-blocks-inline-rating-span-10"> count-only shortcode elements
  document.querySelectorAll('[data-trust-count]:not([data-tr-done])').forEach(function (el) {
    var pid = el.dataset.trustCount;
    populate(el, pid, true);
  });

  // Click the rating → smooth-scroll to the first visible reviews-list widget on the page.
  if (cfg.scrollOnClick && blockEl) {
    // List-style widgets win over sliders; pop-ups / side tab are fixed overlays, never a target.
    var SW = '.trust-reviews-widget';
    var LISTS = ['.review-section', '.ct-widget', '.rw-widget', '.rs-section'].concat(
      ['classic_list', 'summary_list', 'review_widget', 'reviews_grid', 'custom_template'].map(function (k) { return SW + '[data-widget-key="' + k + '"]'; })
    ).join(',');
    var OTHERS = SW + ':not([data-widget-key="popup_reviews"]):not([data-widget-key="floating_reviews_tab"]),.hr-widget';
    var firstVisible = function (sel) {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) {
        if (list[i].offsetParent !== null && list[i].getBoundingClientRect().height > 0) return list[i];
      }
      return null;
    };
    var findTarget = function () { return firstVisible(LISTS) || firstVisible(OTHERS); };
    var go = function (e) {
      var t = findTarget();
      if (!t) return;
      if (e) e.preventDefault();
      // Keep the widget top clear of a sticky / fixed theme header.
      var off = 16, hd = document.querySelector('.shopify-section-header-sticky, sticky-header, header');
      if (hd) {
        var pos = getComputedStyle(hd).position, b = hd.getBoundingClientRect().bottom;
        if ((pos === 'sticky' || pos === 'fixed' || hd.tagName === 'STICKY-HEADER') && b > 0 && b < 240) off += b;
      }
      var smooth = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      // scrollIntoView also works when the theme scrolls an inner container instead of the window.
      t.style.scrollMarginTop = off + 'px';
      try { t.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); }
      catch (err) { t.scrollIntoView(true); }
      if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
      try { t.focus({ preventScroll: true }); } catch (err) {}
    };
    var arm = function () {
      if (!findTarget()) return;
      blockEl.setAttribute('role', 'link');
      blockEl.setAttribute('tabindex', '0');
      blockEl.style.cursor = 'pointer';
      // Sit above transparent theme layers (e.g. desktop media/zoom overlays) so the click reaches us.
      blockEl.style.position = 'relative';
      blockEl.style.zIndex = '2';
    };
    blockEl.addEventListener('click', go);
    blockEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') go(e); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm); else arm();
    window.addEventListener('load', arm);
  }
};
