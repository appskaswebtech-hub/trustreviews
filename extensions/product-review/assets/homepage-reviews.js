(function () {
  // Headings nobody typed (block defaults / old French DB default) are swapped for the store-language translation; the merchant's own text is kept.
  function isStockHeading(s){ s=String(s||'').trim().toLowerCase().replace(/[.!\s]+$/,''); return !s||s==='what our customers say'||s==='customer reviews'||s==="ce qu'en disent ceux qui l'ont essayé"; }
  function trResolveMedia(url) { if (url && /["'()<>\s\\]/.test(url)) return null; return (!url || /^(https?:)?\/\//i.test(url) || url.indexOf('data:') === 0) ? url : 'https://trustreviews.kaswebtechsolutions.com' + url; }
  // Review text goes into innerHTML, so it is always escaped first.
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var D_ACCENT = '#f59e0b', D_TEXT = '#111111', D_PANEL_BG = '#111111';

  // Review media can be a photo or a video. A video URL in an <img src> shows
  // a broken image, so pick the right tag. `preview` = muted looping video with
  // no controls, for small thumbnails such as the story circles.
  function isVideo(r) {
    return /^video\//i.test(r.mediaType || '') || /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(r.mediaUrl || '');
  }
  function mediaTag(r, cls, preview) {
    var src = esc(r.mediaUrl);
    if (isVideo(r)) {
      return '<video class="' + cls + '" src="' + src + '" ' +
        (preview ? 'muted autoplay loop playsinline' : 'controls playsinline preload="metadata"') + '></video>';
    }
    return '<img class="' + cls + '" src="' + src + '" alt="review" loading="lazy">';
  }

  // Summary panel stars: filled up to the average (rounded to the nearest
  // star), the rest dimmed, so 3.0 shows 3 of 5.
  function panelStars(avg) {
    var n = Math.max(0, Math.min(5, Math.round(avg || 0)));
    return new Array(n + 1).join('&#9733;') + '<span style="opacity:.3">' + new Array(5 - n + 1).join('&#9733;') + '</span>';
  }

  function starHTML(rating, color) {
    var s = '';
    for (var i = 0; i < 5; i++) s += '<span class="tr-extensions-product-review-assets-homepage-reviews-span-1" style="color:' + (i < rating ? (color || D_ACCENT) : '#ddd') + '">&#9733;</span>';
    return s;
  }

  function ratingLabel(avg, t) {
    if (avg >= 4.5) return t.ratingExcellent || 'Excellent';
    if (avg >= 4.0) return t.ratingVeryGood  || 'Very Good';
    if (avg >= 3.5) return t.ratingGood      || 'Good';
    if (avg >= 3.0) return t.ratingAverage   || 'Average';
    return t.ratingMixed || 'Mixed';
  }

  function initials(name) {
    return (name || 'A').split(' ').map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2);
  }

  function buildCard(r, s, t) {
    var div = document.createElement('div');
    div.className = 'hr-card';

    var starsHtml = starHTML(r.rating, s.starColor);
    var verifiedHtml = (s.showVerified && r.isVerified)
      ? '<div class="hr-card-verified"><span class="tr-extensions-product-review-assets-homepage-reviews-span-2">&#10003;</span> ' + (t.verifiedPurchase || 'Verified purchase') + '</div>' : '';
    var imgHtml = (s.showMedia && r.mediaUrl)
      ? '<div class="hr-card-img">' + mediaTag(r, 'tr-extensions-product-review-assets-homepage-reviews-img-3') + '</div>' : '';

    div.innerHTML =
      '<div class="hr-card-header"><span class="hr-card-name">' + esc(r.customer || 'Customer') + '</span><span class="hr-card-stars">' + starsHtml + '</span></div>' +
      verifiedHtml +
      '<div class="hr-card-text">' + esc(r.comment || '') + '</div>' +
      imgHtml;
    return div;
  }

  function buildSummaryCarousel(reviews, s, avg, total, t) {
    var cols = Math.min(3, s.columns || 3);
    var labelStr = ratingLabel(avg, t);

    var wrap = document.createElement('div');
    wrap.className = 'hr-sc-wrap';

    // Summary panel
    var panel = document.createElement('div');
    panel.className = 'hr-sc-panel';
    panel.innerHTML =
      '<div class="hr-sc-panel-label">' + labelStr + '</div>' +
      '<div class="hr-sc-panel-stars" role="img" aria-label="' + avg.toFixed(1) + ' / 5">' + panelStars(avg) + '</div>' +
      '<div class="hr-sc-panel-avg">' + avg.toFixed(1) + ' ' + (t.average || 'average') + '</div>' +
      '<div class="hr-sc-panel-count">' + total + ' ' + (t.reviews || 'reviews') + '</div>';
    wrap.appendChild(panel);

    // Carousel
    var carousel = document.createElement('div');
    carousel.className = 'hr-sc-carousel';

    var prevBtn = document.createElement('button');
    prevBtn.className = 'hr-arrow';
    prevBtn.innerHTML = '&#8249;';
    prevBtn.setAttribute('aria-label', 'Previous');

    var trackWrap = document.createElement('div');
    trackWrap.className = 'hr-track-wrap';
    var track = document.createElement('div');
    track.className = 'hr-track';
    trackWrap.appendChild(track);

    var nextBtn = document.createElement('button');
    nextBtn.className = 'hr-arrow';
    nextBtn.innerHTML = '&#8250;';
    nextBtn.setAttribute('aria-label', 'Next');

    // One card per step. Mobile shows a single card; desktop shows `cols`.
    var base = reviews.slice(0, s.maxRev || 9);
    var loop = s.loop !== false;
    var current = 0, perView = 1;
    function viewCount() { return window.innerWidth <= 768 ? 1 : cols; }
    function render() {
      perView = viewCount();
      var items = base.slice();
      // Too few reviews to slide: repeat them so the loop still has something to move to.
      if (loop) while (items.length && items.length <= perView) items = items.concat(base);
      track.innerHTML = '';
      // Loop: clone the first cards at the end so the last step slides on to "1" instead of rewinding.
      var shown = loop ? items.concat(items.slice(0, perView)) : items;
      for (var i = 0; i < shown.length; i++) {
        var slide = document.createElement('div');
        slide.className = 'hr-slide';
        slide.style.flex = '0 0 calc((100% - ' + (perView - 1) + ' * var(--hr-gap,20px)) / ' + perView + ')';
        slide.appendChild(buildCard(shown[i], s, t));
        track.appendChild(slide);
      }
      realCount = items.length;
      place(0, false);
    }
    var realCount = 0;
    function place(idx, animate) {
      track.style.transition = animate ? '' : 'none';
      current = idx;
      var step = 'calc((100% + var(--hr-gap,20px)) / ' + perView + ' * ' + idx + ')';
      track.style.transform = 'translateX(calc(-1 * ' + step + '))';
      if (!animate) void track.offsetWidth;
      var hide = !loop && realCount <= perView;
      prevBtn.style.visibility = nextBtn.style.visibility = hide ? 'hidden' : '';
    }
    function goTo(idx) {
      if (!loop) { place(Math.max(0, Math.min(idx, realCount - perView)), true); return; }
      if (idx < 0) { place(realCount, false); idx = realCount - 1; }
      place(Math.min(idx, realCount), true);
    }
    track.addEventListener('transitionend', function () {
      if (loop && current >= realCount) place(current - realCount, false);
    });
    prevBtn.addEventListener('click', function () { goTo(current - 1); });
    nextBtn.addEventListener('click', function () { goTo(current + 1); });

    // Touch support
    var startX = 0;
    track.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    track.addEventListener('touchend', function (e) {
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) goTo(current + (dx < 0 ? 1 : -1));
    });

    var lastView = viewCount();
    window.addEventListener('resize', function () { if (viewCount() !== lastView) { lastView = viewCount(); render(); } });
    render();

    carousel.appendChild(prevBtn);
    carousel.appendChild(trackWrap);
    carousel.appendChild(nextBtn);
    wrap.appendChild(carousel);
    return wrap;
  }

  function buildGrid(reviews, s, t) {
    var grid = document.createElement('div');
    grid.className = 'hr-grid';
    var items = reviews.slice(0, s.maxRev || 9);
    for (var i = 0; i < items.length; i++) grid.appendChild(buildCard(items[i], s, t));
    return grid;
  }

  function buildMasonry(reviews, s, t) {
    var grid = document.createElement('div');
    grid.className = 'hr-masonry';
    var items = reviews.slice(0, s.maxRev || 9);
    for (var i = 0; i < items.length; i++) grid.appendChild(buildCard(items[i], s, t));
    return grid;
  }

  function buildSpotlight(reviews, s, avg, total, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-spotlight';

    var left = document.createElement('div');
    left.className = 'hr-spotlight-left';
    left.innerHTML =
      '<div class="hr-spotlight-avg">' + avg.toFixed(1) + '</div>' +
      '<div class="hr-spotlight-stars" role="img" aria-label="' + avg.toFixed(1) + ' / 5">' + panelStars(avg) + '</div>' +
      '<div class="hr-spotlight-count">' + (t.basedOn || 'Based on') + ' ' + total + ' ' + (t.reviews || 'reviews') + '</div>';
    wrap.appendChild(left);

    var right = document.createElement('div');
    right.className = 'hr-spotlight-reviews';
    var items = reviews.slice(0, 3);
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      var card = document.createElement('div');
      card.className = 'hr-spotlight-card';
      card.innerHTML =
        '<div class="tr-extensions-product-review-assets-homepage-reviews-div-4" style="font-size:.85rem;margin-bottom:4px">' + starHTML(r.rating, s.starColor) + '</div>' +
        '<div class="hr-spotlight-text">"' + esc(r.comment || '') + '"</div>' +
        '<div class="hr-spotlight-meta"><strong class="tr-extensions-product-review-assets-homepage-reviews-strong-5">' + esc(r.customer || 'Customer') + '</strong>' +
        ((s.showVerified && r.isVerified) ? ' &middot; &#10003; ' + (t.verified || 'Verified') : '') + '</div>';
      right.appendChild(card);
    }
    wrap.appendChild(right);
    return wrap;
  }

  function buildTicker(reviews, s) {
    var outer = document.createElement('div');
    outer.className = 'hr-ticker-outer';
    var inner = document.createElement('div');
    inner.className = 'hr-ticker-inner';
    var items = reviews.slice(0, 12);
    // Duplicate for seamless loop
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < items.length; i++) {
        var r = items[i];
        var item = document.createElement('div');
        item.className = 'hr-ticker-item';
        item.innerHTML =
          '<span class="tr-extensions-product-review-assets-homepage-reviews-span-6">' + starHTML(r.rating, s.starColor) + '</span>' +
          '<span class="hr-ticker-name">' + esc(r.customer || 'Customer') + '</span>' +
          '<span class="tr-extensions-product-review-assets-homepage-reviews-span-7">' + esc((r.comment || '').slice(0, 60)) + (r.comment && r.comment.length > 60 ? '…' : '') + '</span>';
        inner.appendChild(item);
      }
    }
    outer.appendChild(inner);
    return outer;
  }

  /* ── Advanced-plan-only layouts ── */
  function buildHeroBanner(reviews, s, avg, total, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-hero-banner';
    wrap.innerHTML =
      '<div class="hr-hero-num">' + avg.toFixed(1) + '<span class="hr-hero-of5">/5</span></div>' +
      '<div class="hr-hero-stars">' + starHTML(Math.round(avg), s.starColor) + '</div>' +
      '<div class="hr-hero-count">' + (t.basedOn || 'from') + ' ' + total + ' ' + (t.reviews || 'reviews') + '</div>' +
      '<button class="hr-hero-cta">' + (t.seeAllReviews || 'See all reviews') + '</button>';
    return wrap;
  }

  function buildSplitScreen(reviews, s, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-split-screen';
    var items = reviews.slice(0, s.maxRev || 6);
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      var row = document.createElement('div');
      row.className = 'hr-ss-row' + (i % 2 ? ' hr-ss-row--rev' : '');
      var imgHtml = (s.showMedia && r.mediaUrl) ? mediaTag(r, 'tr-extensions-product-review-assets-homepage-reviews-img-8') : '<div class="hr-ss-placeholder">&#128247;</div>';
      row.innerHTML =
        '<div class="hr-ss-media">' + imgHtml + '</div>' +
        '<div class="hr-ss-content"><div class="hr-ss-stars">' + starHTML(r.rating, s.starColor) + '</div>' +
        '<p class="hr-ss-text">' + esc(r.comment || '') + '</p>' +
        '<strong class="tr-extensions-product-review-assets-homepage-reviews-strong-9">' + esc(r.customer || 'Customer') + '</strong></div>';
      wrap.appendChild(row);
    }
    return wrap;
  }

  function buildMarqueeStrip(reviews, s) {
    var outer = document.createElement('div');
    outer.className = 'hr-marquee-outer';
    var track = document.createElement('div');
    track.className = 'hr-marquee-track';
    var items = reviews.slice(0, 12);
    var html = '';
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < items.length; i++) {
        var r = items[i];
        html += '<span class="hr-marquee-item">' + starHTML(r.rating, s.starColor) + ' "' +
          esc((r.comment || '').slice(0, 50)) + '" &mdash; ' + esc(r.customer || 'Customer') + '</span>';
      }
    }
    track.innerHTML = html;
    outer.appendChild(track);
    return outer;
  }

  function buildVideoShowcase(reviews, s, t) {
    var grid = document.createElement('div');
    grid.className = 'hr-video-showcase';
    var withMedia = s.showMedia ? reviews.filter(function (r) { return r.mediaUrl; }) : [];
    var items = (withMedia.length ? withMedia : reviews).slice(0, s.maxRev || 9);
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      var card = document.createElement('div');
      card.className = 'hr-vs-card';
      var mediaHtml = (s.showMedia && r.mediaUrl) ? mediaTag(r, 'tr-extensions-product-review-assets-homepage-reviews-img-10') : '<div class="hr-vs-placeholder">&#9654;</div>';
      card.innerHTML = mediaHtml +
        '<div class="hr-vs-overlay"><span class="tr-extensions-product-review-assets-homepage-reviews-span-11">' + starHTML(r.rating, s.starColor) + '</span><strong class="tr-extensions-product-review-assets-homepage-reviews-strong-12">' + esc(r.customer || 'Customer') + '</strong></div>';
      grid.appendChild(card);
    }
    return grid;
  }

  function buildStackedCards(reviews, s, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-stacked';
    var items = reviews.slice(0, 4);
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      var card = document.createElement('div');
      card.className = 'hr-stacked-card';
      card.style.top = (i * 10) + 'px';
      card.style.left = (i * 16) + 'px';
      card.style.zIndex = String(items.length - i);
      card.innerHTML = '<div class="tr-extensions-product-review-assets-homepage-reviews-div-13">' + starHTML(r.rating, s.starColor) + '</div>' +
        '<p class="hr-stacked-text">' + esc(r.comment || '') + '</p><strong class="tr-extensions-product-review-assets-homepage-reviews-strong-14">' + esc(r.customer || 'Customer') + '</strong>';
      wrap.appendChild(card);
    }
    return wrap;
  }

  function buildStatsDashboard(reviews, s, avg, total, t) {
    var wrap = document.createElement('div');
    var fiveStarPct = total ? Math.round(reviews.filter(function (r) { return r.rating === 5; }).length / reviews.length * 100) : 0;
    var stats = document.createElement('div');
    stats.className = 'hr-stats-row';
    stats.innerHTML =
      '<div class="hr-stat-tile"><div class="hr-stat-num">' + avg.toFixed(1) + '</div><div class="hr-stat-label">' + (t.average || 'Average rating') + '</div></div>' +
      '<div class="hr-stat-tile"><div class="hr-stat-num">' + total + '</div><div class="hr-stat-label">' + (t.reviews || 'Total reviews') + '</div></div>' +
      '<div class="hr-stat-tile"><div class="hr-stat-num">' + fiveStarPct + '%</div><div class="hr-stat-label">5-star</div></div>';
    wrap.appendChild(stats);
    var grid = document.createElement('div');
    grid.className = 'hr-grid';
    var items = reviews.slice(0, s.maxRev || 6);
    for (var i = 0; i < items.length; i++) grid.appendChild(buildCard(items[i], s, t));
    wrap.appendChild(grid);
    return wrap;
  }

  function buildAccordionPanels(reviews, s, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-accordion';
    var items = reviews.slice(0, s.maxRev || 9);
    for (var i = 0; i < items.length; i++) {
      (function (r, isFirst) {
        var row = document.createElement('div');
        row.className = 'hr-acc-row' + (isFirst ? ' open' : '');
        var head = document.createElement('button');
        head.type = 'button'; head.className = 'hr-acc-head';
        head.innerHTML = '<span class="tr-extensions-product-review-assets-homepage-reviews-span-15">' + starHTML(r.rating, s.starColor) + '</span><strong class="tr-extensions-product-review-assets-homepage-reviews-strong-16">' + esc(r.customer || 'Customer') + '</strong><span class="hr-acc-arrow">&#9662;</span>';
        var body = document.createElement('div');
        body.className = 'hr-acc-body';
        body.innerHTML = '<p class="tr-extensions-product-review-assets-homepage-reviews-p-17">' + esc(r.comment || '') + '</p>';
        head.addEventListener('click', function () { row.classList.toggle('open'); });
        row.appendChild(head); row.appendChild(body);
        wrap.appendChild(row);
      })(items[i], i === 0);
    }
    return wrap;
  }

  function buildStoryCircles(reviews, s, t) {
    var wrap = document.createElement('div');
    wrap.className = 'hr-story-circles';
    var items = reviews.slice(0, s.maxRev || 8);
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      var item = document.createElement('div');
      item.className = 'hr-story-item';
      var mediaHtml = (s.showMedia && r.mediaUrl) ? mediaTag(r, 'tr-extensions-product-review-assets-homepage-reviews-img-18', true) : '<span class="tr-extensions-product-review-assets-homepage-reviews-span-19">' + esc(initials(r.customer)) + '</span>';
      item.innerHTML = '<div class="hr-story-ring"><div class="hr-story-avatar">' + mediaHtml + '</div></div>' +
        '<div class="hr-story-name">' + esc(r.customer || 'Customer') + '</div>' +
        '<div class="hr-story-stars">' + starHTML(r.rating, s.starColor) + '</div>';
      wrap.appendChild(item);
    }
    return wrap;
  }

  // Accent darkened (same hue) until it reads at 4.5:1 on the card — used for
  // numbers and labels drawn in the accent colour (WCAG 2.1 AA).
  function readableOn(hex, bg) {
    function rgb(h) { h = String(h || '').replace('#', ''); if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }) : null; }
    function lum(c) { var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
    var c = rgb(hex), b = rgb(bg) || [255, 255, 255];
    if (!c) return hex;
    var lb = lum(b);
    for (var k = 0; k < 40; k++) {
      var lc = lum(c), ratio = (Math.max(lc, lb) + 0.05) / (Math.min(lc, lb) + 0.05);
      if (ratio >= 4.5) break;
      c = c.map(function (x) { return Math.round(x * (lb > 0.5 ? 0.92 : 1) + (lb > 0.5 ? 0 : (255 - x) * 0.08)); });
    }
    return '#' + c.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  function applyVars(el, s) {
    var vars = {
      '--hr-font':        s.fontFamily   || 'inherit',
      '--hr-bg':          s.pageBg       || 'transparent',
      '--hr-text':        s.textColor    || '#111',
      '--hr-muted':       s.mutedColor   || '#444',
      '--hr-accent':      s.accentColor  || D_ACCENT,
      '--hr-accent-text': readableOn(s.accentColor || D_ACCENT, s.cardBg || '#fff'),
      '--hr-panel-bg':    s.panelBg      || D_PANEL_BG,
      '--hr-panel-text':  s.panelText    || '#fff',
      '--hr-card-bg':     s.cardBg       || '#fff',
      '--hr-border':      s.cardBorder   || '#e5e5e5',
      '--hr-card-radius': (s.cardRadius != null ? s.cardRadius : 8) + 'px',
      '--hr-card-pad':    (s.cardPadding != null ? s.cardPadding : 20) + 'px',
      '--hr-shadow':      s.showShadow ? '0 4px 16px rgba(0,0,0,.08)' : 'none',
      '--hr-gap':         (s.gap != null ? s.gap : 20) + 'px',
      '--hr-cols':        s.columns || 3,
      '--hr-h-size':      (s.headingSize || 36) + 'px',
      '--hr-h-align':     s.headingAlign || 'center',
      '--hr-pt':          (s.paddingTop != null ? s.paddingTop : 60) + 'px',
      '--hr-pb':          (s.paddingBottom != null ? s.paddingBottom : 60) + 'px',
      '--hr-name-size':   (s.nameSize || 14) + 'px',
      '--hr-rev-size':    (s.reviewSize || 14) + 'px',
      '--hr-radius':      (s.sectionRadius != null ? s.sectionRadius : 6) + 'px',
    };
    for (var k in vars) el.style.setProperty(k, vars[k]);
  }

  function initWidget(el) {
    if (el.dataset.hrInit) return;
    el.dataset.hrInit = '1';

    var shop      = el.dataset.shop;
    var locale    = el.dataset.locale || '';
    var productId = el.dataset.productId || '';
    var widgetKey = el.dataset.widgetKey || 'homepage_reviews';
    // Per-block layout from the Theme Editor; "app" (or empty) = use the app's saved layout.
    var blockLayout = el.dataset.layout && el.dataset.layout !== 'app' ? el.dataset.layout : '';
    var layout    = 'summary_carousel';
    var maxRev    = parseInt(el.dataset.max, 10) || 9;
    var seoEnabled = el.dataset.seoEnabled !== 'false';
    var loopEnabled = el.dataset.loop !== 'false';

    var loadingEl = el.querySelector('.hr-loading');
    var bodyEl    = el.querySelector('.hr-body');
    var headingEl = el.querySelector('.hr-heading');

    function injectHRSchema(avgRating, total) {
      if (!seoEnabled || !total) return;
      var sid = 'hr-ld-json-' + (el.dataset.blockId || shop);
      if (document.getElementById(sid)) return;
      var schema = {
        '@context': 'https://schema.org/', '@type': 'Organization',
        'name': shop || document.title,
        'aggregateRating': { '@type': 'AggregateRating', 'ratingValue': avgRating.toFixed(1), 'reviewCount': String(total), 'bestRating': '5', 'worstRating': '1' }
      };
      var sc = document.createElement('script'); sc.id = sid; sc.type = 'application/ld+json'; sc.textContent = JSON.stringify(schema); document.head.appendChild(sc);
    }

    // Fetch review data in parallel with the style settings instead of
    // waiting for settings to resolve first — the review fetch doesn't
    // depend on anything in the settings response.
    var reviewUrl = '/apps/review?shop=' + shop + (productId ? '&productId=' + productId : '') + '&widgetKey=homepage_reviews&locale=' + encodeURIComponent(locale) + (window.Shopify&&window.Shopify.designMode?'&designMode=1':'');
    Promise.all([
      fetch('/apps/review?shop=' + shop + '&type=widget-defaults&widgetKey=' + widgetKey + '&locale=' + encodeURIComponent(locale) + (blockLayout ? '&blockLayout=' + encodeURIComponent(blockLayout) : ''), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }),
      fetch(reviewUrl, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }),
    ])
      .then(function (results) {
        var resp = results[0], data = results[1];
        var d = resp.settings || {};
        var t = resp.translations || {};
        // Field names map: API uses Widget model names, JS uses friendlier names
        var s = {
          accentColor:  d.accentColor      || D_ACCENT,
          starColor:    d.starColor        || D_ACCENT,
          panelBg:      d.summaryPosition   || D_PANEL_BG,
          panelText:    d.textAlign        || '#fff',
          pageBg:       d.backgroundColor || 'transparent',
          cardBg:       d.cardBackground  || '#fff',
          cardBorder:   d.borderColor     || '#e5e5e5',
          cardPadding:  d.cardPadding     != null ? d.cardPadding  : 20,
          cardRadius:   d.borderRadius    != null ? d.borderRadius : 8,
          showShadow:   d.showShadow      !== false,
          textColor:    d.textColor       || '#111',
          mutedColor:   '#444',
          fontFamily:   d.fontFamily      || 'inherit',
          headingSize:  d.headingSize     || 36,
          headingAlign: 'center',
          headingText:  (headingEl && !isStockHeading(headingEl.textContent)) ? headingEl.textContent
                        : (d.heading && !isStockHeading(d.heading)) ? d.heading : (t.customerReviews || 'Customer Reviews'),
          nameSize:     14,
          reviewSize:   d.reviewSize      || 14,
          gap:          d.cardGap         != null ? d.cardGap      : 20,
          columns:      d.columns         || 3,
          maxRev:       d.maxReviews      || maxRev,
          paddingTop:   d.paddingTop      != null ? d.paddingTop   : 60,
          paddingBottom:d.paddingBottom   != null ? d.paddingBottom: 60,
          showVerified: d.showVerified    !== false,
          showMedia:    d.showAvatar      !== false,
          sectionRadius:d.borderRadius    != null ? d.borderRadius : 6,
          layout:       d.defaultStyle    || layout,
          loop:         loopEnabled,
        };

        applyVars(el, s);
        if (headingEl && s.headingText) headingEl.textContent = s.headingText;

        if (loadingEl) loadingEl.style.display = 'none';
        var reviews = data.reviews || [];
        // Uploaded media is a relative path on our app, not the storefront.
        reviews.forEach(function (r) { r.mediaUrl = trResolveMedia(r.mediaUrl); });
        var avg = data.averageRating || 0;
        var total = data.total || reviews.length;

        if (!reviews.length) {
          bodyEl.textContent = t.noReviews || 'No reviews yet.';
          return;
        }

        var ly = s.layout;
        var content;
        if (ly === 'summary_carousel') content = buildSummaryCarousel(reviews, s, avg, total, t);
        else if (ly === 'grid')         content = buildGrid(reviews, s, t);
        else if (ly === 'masonry')      content = buildMasonry(reviews, s, t);
        else if (ly === 'spotlight')    content = buildSpotlight(reviews, s, avg, total, t);
        else if (ly === 'ticker')       content = buildTicker(reviews, s);
        else if (ly === 'hero_banner')      content = buildHeroBanner(reviews, s, avg, total, t);
        else if (ly === 'split_screen')     content = buildSplitScreen(reviews, s, t);
        else if (ly === 'marquee_strip')    content = buildMarqueeStrip(reviews, s);
        else if (ly === 'video_showcase')   content = buildVideoShowcase(reviews, s, t);
        else if (ly === 'stacked_cards')    content = buildStackedCards(reviews, s, t);
        else if (ly === 'stats_dashboard')  content = buildStatsDashboard(reviews, s, avg, total, t);
        else if (ly === 'accordion_panels') content = buildAccordionPanels(reviews, s, t);
        else if (ly === 'story_circles')    content = buildStoryCircles(reviews, s, t);
        else                            content = buildSummaryCarousel(reviews, s, avg, total, t);

        bodyEl.appendChild(content);
        injectHRSchema(avg, total);
      })
      .catch(function () {
        if (loadingEl) loadingEl.textContent = 'Could not load reviews.'; // t not available on error
      });
  }

  function run() {
    var els = document.querySelectorAll('.hr-widget');
    for (var i = 0; i < els.length; i++) initWidget(els[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
