(function () {
  'use strict';
  // Review-reward coupon popup (assets/coupon-popup.js), loaded only when the
  // server returns a coupon after a review is submitted.
  var TR_ASSET_BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^\/?#]*([?#].*)?$/, '');
  function trShowCoupon(coupon) {
    if (!coupon || !coupon.code) return;
    if (window.TrustReviewsCoupon) return window.TrustReviewsCoupon.show(coupon);
    if (!TR_ASSET_BASE) return;
    var sc = document.createElement('script'); sc.src = TR_ASSET_BASE + 'coupon-popup.js';
    sc.onload = function () { if (window.TrustReviewsCoupon) window.TrustReviewsCoupon.show(coupon); };
    document.head.appendChild(sc);
  }
  // Headings nobody typed (block defaults / old French DB default) are swapped for the store-language translation; the merchant's own text is kept.
  function isStockHeading(s){ s=String(s||'').trim().toLowerCase().replace(/[.!\s]+$/,''); return !s||s==='what our customers say'||s==='customer reviews'||s==="ce qu'en disent ceux qui l'ont essayé"; }
  function trResolveMedia(url) { if (url && /["'()<>\s\\]/.test(url)) return null; return (!url || /^(https?:)?\/\//i.test(url) || url.indexOf('data:') === 0) ? url : 'https://trustreviews.kaswebtechsolutions.com' + url; }

  document.querySelectorAll('.ct-widget').forEach(function (widget) {
    initCT(widget);
  });

  function initCT(widget) {
    var productId   = widget.dataset.productId  || '';
    var shop        = widget.dataset.shop        || '';
    var templateId  = widget.dataset.templateId  || '';
    var storeLocale = widget.dataset.locale      || (document.documentElement.lang || '').split('-')[0] || '';
    var headingEl   = widget.querySelector('.ct-heading');
    var loadingEl   = widget.querySelector('.ct-loading');
    var container   = widget.querySelector('.ct-container');

    if (!container) return;

    if (!productId) {
      try {
        var _sa = window.ShopifyAnalytics;
        if (_sa && _sa.meta && _sa.meta.product) productId = String(_sa.meta.product.id || '');
      } catch (_e) {}
    }

    fetch('/apps/review?shop=' + encodeURIComponent(shop) +
          '&type=widget-defaults&widgetKey=custom_template' +
          (templateId ? '&templateId=' + encodeURIComponent(templateId) : '') +
          '&locale=' + encodeURIComponent(storeLocale))
    .then(function (r) { return r.json(); })
    .then(function (resp) {
      var d      = resp.settings     || {};
      var t      = resp.translations || {};
      var blocks = resp.blocks;      // null for legacy, array for page builder
      var s      = makeSettings(d);

      applyVars(widget, s);
      // Hide the static heading element — block-based mode renders its own
      if (headingEl) {
        if (Array.isArray(blocks) && blocks.length) {
          headingEl.style.display = 'none';
        } else {
          var _cH = (d.heading && !isStockHeading(d.heading)) ? d.heading : null;
          if (isStockHeading(headingEl.textContent)) headingEl.textContent = _cH || t.defaultHeading || 'What our customers say';
        }
      }
      if (loadingEl) loadingEl.textContent = t.loading || 'Loading reviews…';

      return fetch('/apps/review?shop=' + encodeURIComponent(shop) +
                   '&productId=' + encodeURIComponent(productId) +
                   '&widgetKey=custom_template' +
                   '&locale=' + encodeURIComponent(storeLocale) + (window.Shopify&&window.Shopify.designMode?'&designMode=1':''))
      .then(function (r) { return r.json(); })
      .then(function (apiData) {
        // Uploaded media is a relative path on our app, not the storefront.
        (apiData.reviews || []).forEach(function (r) { r.mediaUrl = trResolveMedia(r.mediaUrl); });
        var rt = apiData.translations || {};
        for (var k in rt) if (!t[k]) t[k] = rt[k];
        loadingEl.style.display = 'none';

        if (Array.isArray(blocks) && blocks.length) {
          var openWrite = buildWriteModal(s, t, productId, shop);
          trRenderDesign(container, widget, blocks, apiData, t, productId, shop, openWrite, resp);
        } else {
          render(container, widget, apiData, s, t, productId, shop);
        }
      });
    })
    .catch(function () {
      if (loadingEl) loadingEl.textContent = 'Could not load reviews.';
    });
  }

  /* Page builder design: blocks drawn with the settings for this screen size
     (drawn again when the size changes), then the design's hover styles and
     CSS, then its JavaScript (window.TrDesign, assets/tr-design.js). */
  function trRenderDesign(container, widget, blocks, apiData, t, productId, shop, openWrite, resp) {
    var D = window.TrDesign;
    var device = null;
    function draw() {
      var now = D ? D.deviceFor(window.innerWidth || document.documentElement.clientWidth || 1200) : 'desktop';
      if (now === device) return;
      device = now;
      container.innerHTML = '';
      renderBlockBased(container, widget, D ? D.mapBlocks(blocks, device) : blocks, apiData, t, productId, shop, openWrite);
    }
    draw();
    if (!D) return;
    if (D.hasResponsive(blocks)) {
      var timer = null;
      window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(draw, 150); });
    }
    if (!widget.id) widget.id = 'ct-widget-' + Math.random().toString(36).slice(2, 9);
    var css = D.buildCss(blocks, resp && resp.customCss, '#' + widget.id);
    if (css) {
      var styleEl = document.createElement('style');
      styleEl.setAttribute('data-tr-design', '');
      styleEl.textContent = css;
      widget.insertBefore(styleEl, widget.firstChild);
    }
    if (resp && resp.customJs) D.runJs(resp.customJs, widget);
  }

  // Marks a block's element so the design's hover styles and CSS can find it.
  function trTagBlock(el, block) {
    if (!el || !el.setAttribute || !block) return el;
    if (block.id) el.setAttribute('data-tr-block', String(block.id));
    el.classList.add('tr-block', 'tr-block-' + String(block.type || '').replace(/[^a-z_]/g, ''));
    return el;
  }

  /* ══════════════════════════════════════════════════════════════
     BLOCK-BASED RENDERER
     Renders each block from the admin page builder independently.
  ══════════════════════════════════════════════════════════════ */
  function renderBlockBased(container, widget, blocksDef, apiData, t, productId, shop, openWrite) {
    var reviews   = apiData.reviews || [];
    var total     = Number(apiData.total || reviews.length);
    var avgRating = Number(apiData.averageRating || 0);

    // Compute star counts once
    var starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviews.forEach(function (r) { if (starCounts[r.rating] !== undefined) starCounts[r.rating]++; });

    // Reactive shared state
    var filterStar = 0;
    var sortMode   = 'newest';
    var searchQ    = '';
    var curPage    = 1;
    var listGridEl = null;
    var loadMoreBtn = null;
    var rlSettings = null; // set when review_list block is processed

    function getFiltered() {
      var arr = reviews.filter(function (r) {
        if (filterStar > 0 && r.rating !== filterStar) return false;
        if (!searchQ) return true;
        return (r.customer || '').toLowerCase().indexOf(searchQ) >= 0 ||
               (r.comment  || '').toLowerCase().indexOf(searchQ) >= 0 ||
               (r.title    || '').toLowerCase().indexOf(searchQ) >= 0;
      });
      if (sortMode === 'highest') arr.sort(function (a, b) { return b.rating - a.rating; });
      else if (sortMode === 'lowest') arr.sort(function (a, b) { return a.rating - b.rating; });
      else arr.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
      return arr;
    }

    function rerenderList() {
      if (!listGridEl || !rlSettings) return;
      var perPage  = rlSettings.perPage || 9;
      var filtered = getFiltered();
      var visible  = filtered.slice(0, curPage * perPage);

      listGridEl.innerHTML = '';
      if (!visible.length) {
        var emp = document.createElement('p');
        emp.style.cssText = 'color:#6b7280;text-align:center;padding:32px 0;grid-column:1/-1';
        emp.textContent = t.noReviews || 'No reviews yet.';
        listGridEl.appendChild(emp);
      } else {
        visible.forEach(function (r) { listGridEl.appendChild(trStyledCard(r, rlSettings.raw || {}, t) || buildCTCard(r, rlSettings, t)); });
        attachCTHelpfulVotes(listGridEl, shop);
      }
      if (loadMoreBtn) {
        loadMoreBtn.style.display = (curPage * perPage < filtered.length) ? 'block' : 'none';
      }
    }

    // Blocks inside Columns or a Section. Review cards, the rating filter,
    // sort and search share the list state, so they are built here too.
    function renderChild(child) {
      var el = (child && ['review_list', 'filter', 'sort', 'search', 'widget'].indexOf(child.type) >= 0)
        ? buildBlockEl(child)
        : renderSingleBlock(child, starCounts, reviews, total, avgRating, t, rlSettings, openWrite);
      return trTagBlock(applyBoxStyle(el, child && child.settings), child);
    }

    blocksDef.forEach(function (block) {
      var st = block.settings || {};
      var el = buildBlockEl(block);
      if (el) {
        applyBoxStyle(el, st);
        trTagBlock(el, block);
        var mb = (block.type === 'two_col' || block.type === 'three_col') ? 0 : (st.marginB != null ? st.marginB : 24);
        if (!el.style.marginBottom || el.style.marginBottom === '0px') el.style.marginBottom = mb + 'px';
        container.appendChild(el);
      }
    });

    function buildBlockEl(block) {
      var st = block.settings || {};
      var el = null;

      switch (block.type) {
        // ── Layout blocks ──────────────────────────────────────────
        case 'heading': {
          el = document.createElement(st.level || 'h2');
          el.className = 'tr-heading';
          el.textContent = st.text || (t.defaultHeading || 'Customer Reviews');
          el.style.cssText =
            'font-size:' + (st.fontSize || 28) + 'px;' +
            'font-weight:' + (st.fontWeight || '800') + ';' +
            'color:' + (st.color || '#1a1a1a') + ';' +
            'text-align:' + (st.textAlign || 'left') + ';' +
            'font-family:' + (st.fontFamily || 'inherit') + ';' +
            'line-height:' + (st.lineHeight || 1.2) + ';' +
            'letter-spacing:' + (st.letterSpacing || 0) + 'px;' +
            'text-transform:' + (st.textTransform || 'none') + ';' +
            'margin:0 0 ' + (st.marginB != null ? st.marginB : 16) + 'px';
          break;
        }

        case 'paragraph': {
          el = document.createElement('p');
          el.className = 'tr-text';
          el.textContent = st.text || '';
          el.style.cssText =
            'font-size:' + (st.fontSize || 16) + 'px;' +
            'color:' + (st.color || '#333333') + ';' +
            'line-height:' + (st.lineHeight || 1.6) + ';' +
            'text-align:' + (st.textAlign || 'left') + ';' +
            'margin:0 0 ' + (st.marginB != null ? st.marginB : 16) + 'px';
          break;
        }

        case 'divider': {
          el = document.createElement('div');
          if (st.type === 'space') {
            el.style.height = (st.height || 24) + 'px';
          } else {
            el.style.cssText = 'border:none;border-top:' + (st.height || 1) + 'px solid ' + (st.lineColor || '#e4e4e4') + ';margin:' + (st.marginT || 16) + 'px 0 ' + (st.marginB || 16) + 'px';
          }
          break;
        }

        case 'spacer': {
          el = document.createElement('div');
          el.style.height = (st.size || 32) + 'px';
          break;
        }

        case 'two_col':
        case 'three_col': {
          var colCount = block.type === 'three_col' ? 3 : 2;
          el = document.createElement('div');
          el.className = 'ct-cols';
          el.style.cssText =
            'display:grid;grid-template-columns:' + (st.colTemplate || ('1fr '.repeat(colCount).trim())) + ';' +
            'gap:' + (st.gap || 20) + 'px;align-items:' + (st.alignItems || 'start') + ';' +
            'margin-bottom:' + (st.marginB != null ? st.marginB : 24) + 'px';
          var cols = Array.isArray(block.columns) ? block.columns : Array.from({ length: colCount }, function () { return []; });
          cols.forEach(function (col) {
            var colEl = document.createElement('div');
            col.forEach(function (childBlock) {
              var childEl = renderChild(childBlock);
              if (childEl) colEl.appendChild(childEl);
            });
            el.appendChild(colEl);
          });
          break;
        }

        case 'popup': {
          el = buildPopupBlock(block, starCounts, reviews, total, avgRating, t, rlSettings, openWrite);
          break;
        }

        case 'image': {
          el = buildImageBlock(st);
          break;
        }

        case 'video': {
          el = buildVideoBlock(st);
          break;
        }

        // ── Review data blocks ─────────────────────────────────────
        case 'summary': {
          el = buildSummaryBlock(total, avgRating, st, t, starCounts);
          break;
        }

        case 'progress_bars': {
          el = buildProgressBarsBlock(reviews, total, st, t);
          break;
        }

        case 'stats_row': {
          el = buildStatsRowBlock(total, avgRating, starCounts, st, t);
          break;
        }

        case 'filter': {
          el = buildFilterBlock(st, t, starCounts, function (star, filterEls) {
            filterStar = star;
            curPage = 1;
            // Update active chip styling
            filterEls.forEach(function (chip, i) {
              var isActive = (i === 0 && star === 0) || (i > 0 && star === 6 - i);
              chip.style.background  = isActive ? (st.accentColor || '#6B1A2C') : '#fff';
              chip.style.color       = isActive ? '#fff' : '#374151';
              chip.style.borderColor = isActive ? (st.accentColor || '#6B1A2C') : '#e4e4e4';
            });
            rerenderList();
          });
          break;
        }

        case 'sort': {
          el = buildSortBlock(st, t, function (mode) {
            sortMode = mode;
            curPage = 1;
            rerenderList();
          });
          break;
        }

        case 'search': {
          el = buildSearchBlock(st, t, function (q) {
            searchQ = q.toLowerCase();
            curPage = 1;
            rerenderList();
          });
          break;
        }

        case 'review_list': {
          rlSettings = {
            accentColor: st.accentColor || '#6B1A2C',
            starColor:   st.accentColor || '#F59E0B',
            cardBg:      st.cardBg      || '#ffffff',
            textColor:   st.textColor   || '#333333',
            borderColor: st.cardBorder  || '#e4e4e4',
            showVerified: st.showVerified !== false,
            showAvatar:   st.showAvatar  !== false,
            showDate:     st.showDate    !== false,
            showMedia:    st.showMedia   !== false,
            showHelpful:  st.showHelpful !== false,
            maxRev:       st.perPage     || 9,
            perPage:      st.perPage     || 9,
            columns:      st.columns     || 3,
            gap:          st.gap         || 16,
            radius:       st.cardRadius  || 12,
            showShadow:   (st.cardShadow || 'soft') !== 'none',
            cardPadding:  st.cardPadding || 18,
            layout:       st.layout      || 'grid',
            elementOrder: st.elementOrder,
            elementPositions: st.elementPositions,
            cardMinHeight: st.cardMinHeight,
            raw: st,
          };

          var wrap = document.createElement('div');
          var grid = document.createElement('div');
          listGridEl = grid;

          if (st.layout === 'list' || st.layout === 'compact') {
            grid.style.cssText = 'display:flex;flex-direction:column;gap:' + (st.layout === 'compact' ? Math.min(st.gap || 16, 8) : (st.gap || 16)) + 'px';
          } else if (st.layout === 'masonry') {
            grid.style.cssText = 'column-count:' + (st.columns || 3) + ';column-gap:' + (st.gap || 16) + 'px';
          } else {
            grid.style.cssText =
              'display:grid;grid-template-columns:repeat(' + (st.columns || 3) + ',1fr);' +
              'gap:' + (st.gap || 16) + 'px';
            grid.className = 'ct-grid' + (st.layout === 'featured' ? ' ct-featured' : '');
          }

          rerenderList();
          wrap.appendChild(grid);

          // Load More button
          loadMoreBtn = document.createElement('button');
          loadMoreBtn.className = ((loadMoreBtn.className || '') + ' tr-btn').trim();
          loadMoreBtn.textContent = t.loadMore || 'Load More Reviews';
          loadMoreBtn.style.cssText =
            'display:none;margin:' + (st.gap || 16) + 'px auto 0;padding:10px 28px;' +
            'border-radius:8px;border:none;background:' + (st.accentColor || '#6B1A2C') + ';' +
            'color:#fff;font-size:14px;font-weight:600;cursor:pointer';
          loadMoreBtn.addEventListener('click', function () {
            curPage++;
            rerenderList();
          });

          var initFiltered = getFiltered();
          if (initFiltered.length > (st.perPage || 9)) {
            loadMoreBtn.style.display = 'block';
          }

          wrap.appendChild(loadMoreBtn);
          el = wrap;
          break;
        }

        case 'slider': {
          el = buildSliderBlock(reviews, st, t);
          break;
        }

        case 'testimonial': {
          el = buildTestimonialBlock(reviews, st, t);
          break;
        }

        case 'photo_grid': {
          el = buildPhotoGridBlock(reviews, st, t);
          break;
        }

        // ── Action blocks ──────────────────────────────────────────
        case 'write_review': {
          el = buildWriteBtn(st, t, openWrite);
          break;
        }

        case 'button_group': {
          el = buildButtonGroupBlock(st, t, openWrite);
          break;
        }

        case 'trust_badge': {
          el = buildTrustBadgeBlock(total, avgRating, st, t);
          break;
        }

        case 'button': {
          el = buildLinkButton(st);
          break;
        }

        case 'accordion': {
          el = buildAccordionBlock(st);
          break;
        }

        case 'custom_html': {
          el = buildCustomHtmlBlock(st);
          break;
        }

        case 'widget': {
          el = buildAppWidgetBlock(block, productId, shop, (widget.dataset && widget.dataset.locale) || '');
          break;
        }

        case 'section': {
          el = buildSectionBlock(block, renderChild);
          break;
        }

        default:
          break;
      }
      return el;
    }
  }

  /* Render a single block (used for column children — a nested column can't
     itself contain another container, and doesn't share the interactive
     filter/sort/search/review-list state a top-level review_list block
     coordinates, so those 4 types are intentionally left unsupported here;
     every other block type — including ones that only got added later — is
     supported so a column can hold the same range of content the top level can. */
  function renderSingleBlock(block, starCounts, reviews, total, avgRating, t, rlSettings, openWrite) {
    var st = block.settings || {};
    switch (block.type) {
      case 'heading': {
        var el = document.createElement(st.level || 'h2');
        el.textContent = st.text || '';
        el.style.cssText = 'font-size:' + (st.fontSize || 22) + 'px;font-weight:' + (st.fontWeight || '700') + ';color:' + (st.color || '#1a1a1a') + ';margin:0 0 8px';
        return el;
      }
      case 'paragraph': {
        var p = document.createElement('p');
        p.textContent = st.text || '';
        p.style.cssText = 'font-size:' + (st.fontSize || 15) + 'px;color:' + (st.color || '#333') + ';line-height:1.6;margin:0 0 8px';
        return p;
      }
      case 'divider': {
        var d = document.createElement('div');
        if (st.type === 'space') {
          d.style.height = (st.height || 24) + 'px';
        } else {
          d.style.cssText = 'border:none;border-top:' + (st.height || 1) + 'px solid ' + (st.lineColor || '#e4e4e4') + ';margin:' + (st.marginT || 16) + 'px 0 ' + (st.marginB || 16) + 'px';
        }
        return d;
      }
      case 'spacer': {
        var sp = document.createElement('div');
        sp.style.height = (st.size || 32) + 'px';
        return sp;
      }
      case 'summary':   return buildSummaryBlock(total, avgRating, st, t, starCounts);
      case 'progress_bars': return buildProgressBarsBlock(reviews, total, st, t);
      case 'stats_row': return buildStatsRowBlock(total, avgRating, starCounts, st, t);
      case 'slider':    return buildSliderBlock(reviews, st, t);
      case 'testimonial': return buildTestimonialBlock(reviews, st, t);
      case 'photo_grid': return buildPhotoGridBlock(reviews, st, t);
      case 'trust_badge': return buildTrustBadgeBlock(total, avgRating, st, t);
      case 'write_review': return buildWriteBtn(st, t, openWrite);
      case 'button_group': return buildButtonGroupBlock(st, t, openWrite);
      case 'image': return buildImageBlock(st);
      case 'video': return buildVideoBlock(st);
      case 'button': return buildLinkButton(st);
      case 'accordion': return buildAccordionBlock(st);
      case 'custom_html': return buildCustomHtmlBlock(st);
      default: return null;
    }
  }

  /* ── Block builders ───────────────────────────────────────────── */

  function buildSummaryBlock(total, avgRating, st, t, starCounts) {
    if (st.style === 'badge' || st.style === 'hero' || st.style === 'card') return buildSummaryDesign(total, avgRating, st, t, starCounts || {});
    var el = document.createElement('div');
    el.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');

    var scoreEl = document.createElement('div');
    scoreEl.className = 'tr-summary';
    scoreEl.style.cssText = 'font-size:' + (st.style === 'large' ? 56 : 40) + 'px;font-weight:900;color:' + (st.scoreColor || st.accentColor || '#6B1A2C') + ';line-height:1';
    scoreEl.textContent = avgRating.toFixed(1);

    var rightEl = document.createElement('div');
    var starsEl = document.createElement('div');
    starsEl.innerHTML = starsHtml(Math.round(avgRating), st.accentColor || '#F59E0B', st.style === 'large' ? 22 : 16);

    rightEl.appendChild(starsEl);
    if (st.showTotal !== false) {
      var countEl = document.createElement('div');
      countEl.style.cssText = 'font-size:13px;color:#6b7280;margin-top:2px';
      countEl.textContent = total + ' ' + (t.reviews || 'reviews');
      rightEl.appendChild(countEl);
    }

    el.appendChild(scoreEl);
    el.appendChild(rightEl);
    return el;
  }

  function buildProgressBarsBlock(reviews, total, st, t) {
    if (st.style && st.style !== 'classic') return buildBarsDesign(reviews, total, st);
    var el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    for (var n = 5; n >= 1; n--) {
      var cnt = 0;
      reviews.forEach(function (r) { if (r.rating === n) cnt++; });
      var pct = total ? Math.round(cnt / total * 100) : 0;
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px';
      row.innerHTML =
        '<span class="tr-extensions-product-review-assets-custom-template-span-1" style="width:20px;text-align:right;color:#374151">' + n + '</span>' +
        '<span class="tr-extensions-product-review-assets-custom-template-span-2" style="color:' + (st.accentColor || '#F59E0B') + ';font-size:12px">★</span>' +
        '<div class="tr-extensions-product-review-assets-custom-template-div-3 tr-bar" style="flex:1;height:' + (st.barHeight || 8) + 'px;background:' + (st.trackColor || '#e4e4e4') + ';border-radius:' + (st.barRadius || 4) + 'px;overflow:hidden">' +
          '<div class="tr-extensions-product-review-assets-custom-template-div-4" style="width:' + pct + '%;height:100%;background:' + (st.accentColor || '#6B1A2C') + ';border-radius:' + (st.barRadius || 4) + 'px"></div>' +
        '</div>' +
        (st.showCount !== false ? '<span class="tr-extensions-product-review-assets-custom-template-span-5" style="width:22px;color:#6b7280">' + cnt + '</span>' : '') +
        (st.showPercent ? '<span class="tr-extensions-product-review-assets-custom-template-span-6" style="width:30px;color:#6b7280">' + pct + '%</span>' : '');
      el.appendChild(row);
    }
    return el;
  }

  function buildStatsRowBlock(total, avgRating, starCounts, st, t) {
    if (st.style && st.style !== 'soft') return buildStatsDesign(total, avgRating, starCounts, st, t);
    var el = document.createElement('div');
    var isGrid = st.layout === 'grid';
    el.style.cssText = isGrid
      ? 'display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:12px'
      : 'display:flex;gap:12px;flex-wrap:wrap';
    var items = [];
    var fivePct = total ? Math.round((starCounts[5] || 0) / total * 100) : 0;
    if (st.showTotal !== false) items.push({ val: total, label: t.reviews || 'reviews' });
    if (st.showAvg   !== false) items.push({ val: avgRating.toFixed(1), label: t.average || 'avg rating' });
    if (st.showFiveStar !== false) items.push({ val: fivePct + '%', label: '5 ' + (t.reviews || 'reviews') });
    items.forEach(function (item) {
      var card = document.createElement('div');
      card.style.cssText = 'background:' + (st.statBg || '#f9fafb') + ';border-radius:' + (st.statRadius || 12) + 'px;padding:12px 14px;text-align:center;flex:1;min-width:80px';
      card.innerHTML = '<div class="tr-extensions-product-review-assets-custom-template-div-7" style="font-size:22px;font-weight:800;color:' + (st.accentColor || '#6B1A2C') + '">' + item.val + '</div>' +
                       '<div class="tr-extensions-product-review-assets-custom-template-div-8" style="font-size:11px;color:#6b7280;margin-top:2px">' + item.label + '</div>';
      el.appendChild(card);
    });
    return el;
  }

  function buildFilterBlock(st, t, starCounts, onChange) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');
    var chipEls = [];
    var accent  = st.accentColor || '#6B1A2C';
    var isUnder = st.style === 'underline';
    var radius  = st.style === 'pill' ? '20px' : (st.style === 'square' ? '4px' : '8px');

    function chipStyle(active) {
      if (isUnder) {
        return 'padding:6px 12px;background:none;border:none;border-bottom:2.5px solid ' +
               (active ? accent : 'transparent') + ';color:' + (active ? accent : '#374151') +
               ';font-size:13px;font-weight:' + (active ? '700' : '500') + ';cursor:pointer';
      }
      return 'padding:6px 14px;border-radius:' + radius + ';border:1.5px solid ' +
             (active ? accent : '#e4e4e4') + ';background:' + (active ? accent : '#fff') +
             ';color:' + (active ? '#fff' : '#374151') + ';font-size:13px;font-weight:600;cursor:pointer;transition:all .15s';
    }

    var labels = [[0, t.filterAll || 'All'], [5, '5★'], [4, '4★'], [3, '3★'], [2, '2★'], [1, '1★']];
    labels.forEach(function (pair, i) {
      var star  = pair[0];
      var label = pair[1];
      var chip  = document.createElement('button');
      chip.className = ((chip.className || '') + ' tr-chip').trim();
      var count = star === 0 ? null : (starCounts[star] || 0);
      chip.textContent = label + (st.showCounts !== false && count !== null ? ' (' + count + ')' : '');
      chip.style.cssText = chipStyle(i === 0);
      chip.addEventListener('click', function () { onChange(star, chipEls); });
      chipEls.push(chip);
      wrap.appendChild(chip);
    });
    return wrap;
  }

  function buildSortBlock(st, t, onChange) {
    var alignJustify = st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;align-items:center;gap:8px';
    var label = document.createElement('span');
    label.textContent = t.sort || 'Sort';
    label.style.cssText = 'font-size:13px;color:#6b7280;font-weight:500';

    var sel = document.createElement('select');
    sel.className = ((sel.className || '') + ' tr-input').trim();
    sel.style.cssText = 'padding:6px 10px;border:1.5px solid #e4e4e4;border-radius:8px;font-size:13px;cursor:pointer;background:#fff;color:#374151;outline:none';
    var opts = [
      [t.sortNewest  || 'Newest First',    'newest'],
      [t.sortHighest || 'Highest Rated',   'highest'],
      [t.sortLowest  || 'Lowest Rated',    'lowest'],
    ];
    opts.forEach(function (o) {
      var opt = document.createElement('option');
      opt.textContent = o[0]; opt.value = o[1];
      if (o[1] === (st.defaultSort || 'newest')) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () { onChange(sel.value); });

    if (st.style === 'tabs') {
      var tabWrap = document.createElement('div');
      tabWrap.style.cssText = 'display:flex;gap:4px;border:1.5px solid #e4e4e4;border-radius:8px;overflow:hidden;background:#f9fafb';
      var activeSort = st.defaultSort || 'newest';
      var tabEls = [];
      opts.forEach(function (o) {
        var btn = document.createElement('button');
        btn.className = ((btn.className || '') + ' tr-chip').trim();
        btn.textContent = o[0]; btn.dataset.v = o[1];
        btn.style.cssText = 'padding:6px 12px;border:none;font-size:12px;font-weight:600;cursor:pointer;background:' +
          (o[1] === activeSort ? '#fff' : 'transparent') + ';color:' + (o[1] === activeSort ? '#1a1a1a' : '#6b7280');
        btn.addEventListener('click', function () {
          activeSort = o[1];
          tabEls.forEach(function (tb) {
            tb.style.background = tb.dataset.v === activeSort ? '#fff' : 'transparent';
            tb.style.color      = tb.dataset.v === activeSort ? '#1a1a1a' : '#6b7280';
          });
          onChange(o[1]);
        });
        tabEls.push(btn);
        tabWrap.appendChild(btn);
      });
      var tabAlign = document.createElement('div');
      tabAlign.style.cssText = 'display:flex;justify-content:' + alignJustify;
      tabAlign.appendChild(tabWrap);
      return tabAlign;
    }

    wrap.appendChild(label);
    wrap.appendChild(sel);
    var sortAlign = document.createElement('div');
    sortAlign.style.cssText = 'display:flex;justify-content:' + alignJustify;
    sortAlign.appendChild(wrap);
    return sortAlign;
  }

  function buildSearchBlock(st, t, onChange) {
    var alignWrap = document.createElement('div');
    alignWrap.style.cssText = 'display:flex;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');
    var wrap = document.createElement('div');
    var bRadius = st.shape === 'pill' ? '24px' : (st.shape === 'square' ? '4px' : '8px');
    wrap.style.cssText = 'display:flex;align-items:center;border:1.5px solid #e4e4e4;border-radius:' + bRadius + ';overflow:hidden;background:#fff';
    wrap.innerHTML = '<span class="tr-extensions-product-review-assets-custom-template-span-9" style="padding:0 10px;color:#6b7280;font-size:16px">🔍</span>';
    var inp = document.createElement('input');
    inp.className = ((inp.className || '') + ' tr-input').trim();
    inp.type = 'text';
    inp.placeholder = st.placeholder || (t.searchPlaceholder || 'Search reviews…');
    inp.style.cssText = 'flex:1;padding:10px 10px 10px 0;border:none;outline:none;font-size:14px;background:transparent';
    inp.addEventListener('input', function () { onChange(inp.value.trim()); });
    wrap.appendChild(inp);
    alignWrap.appendChild(wrap);
    return alignWrap;
  }

  // Screen size the page builder designs for: desktop, tablet or mobile.
  function ctDevice() {
    var w = window.innerWidth || document.documentElement.clientWidth || 1200;
    return w < 750 ? 'mobile' : w < 990 ? 'tablet' : 'desktop';
  }

  // Review slider: moves only with the arrows, the dots, a swipe or autoplay
  // (no scrollbar). perView / perViewTablet / perViewMobile cards show at once.
  function buildSliderBlock(reviews, st, t) {
    var accent = st.accentColor || '#1a1a1a';
    var gap = st.gap != null ? Number(st.gap) : 20;
    var loop = st.loop !== false;
    var items = reviews.slice(0, Math.max(1, Number(st.maxReviews) || 12));
    var wrap = document.createElement('div');
    wrap.className = 'ct-slider2';
    if (!items.length) return null;

    var row = document.createElement('div');
    row.className = 'ct-slider2-row';
    var viewport = document.createElement('div');
    viewport.className = 'ct-slider2-viewport';
    var track = document.createElement('div');
    track.className = 'ct-slider2-track';
    track.style.gap = gap + 'px';

    items.forEach(function (r) {
      var slide = document.createElement('div');
      slide.className = 'ct-slider2-slide';
      var styled = trStyledCard(r, st, t);
      if (styled) { styled.style.flex = '1'; slide.appendChild(styled); track.appendChild(slide); return; }
      var date = '';
      try { date = r.createdAt ? new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; } catch (_e) {}
      slide.innerHTML =
        '<div class="ct-slider2-card" style="background:' + escapeHTML(st.cardBg || '#fff') + ';border-radius:' + (st.cardRadius != null ? st.cardRadius : 14) + 'px">' +
          '<div class="ct-slider2-head"><span class="ct-slider2-avatar">' + escapeHTML(initials(r.customer).slice(0, 1)) + '</span>' +
            '<div><div class="ct-slider2-name">' + escapeHTML(r.customer || '') + '</div>' +
            ((st.showVerified !== false && r.isVerified) ? '<div class="ct-slider2-verified">&#10003; ' + escapeHTML(t.verified || 'Verified') + '</div>' : '') + '</div></div>' +
          '<div class="ct-slider2-stars">' + starsHtml(r.rating, accent === '#1a1a1a' ? '#E0A100' : accent, 14) + '</div>' +
          (r.title ? '<div class="ct-slider2-title">' + escapeHTML(r.title) + '</div>' : '') +
          '<p class="ct-slider2-text">' + escapeHTML(r.comment || '') + '</p>' +
          (date ? '<div class="ct-slider2-date">' + escapeHTML(date) + '</div>' : '') +
        '</div>';
      track.appendChild(slide);
    });
    viewport.appendChild(track);

    var start = 0, per = 1, maxStart = 0, timer = null, dotEls = [];
    var prevBtn = null, nextBtn = null, dots = null;

    function arrow(dir) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ct-slider2-btn';
      btn.style.color = accent;
      btn.setAttribute('aria-label', dir < 0 ? (t.previous || 'Previous reviews') : (t.next || 'Next reviews'));
      btn.innerHTML = dir < 0 ? '&#8249;' : '&#8250;';
      btn.addEventListener('click', function () { go(start + dir); restart(); });
      return btn;
    }
    if (st.showArrows !== false) { prevBtn = arrow(-1); nextBtn = arrow(1); row.appendChild(prevBtn); }
    row.appendChild(viewport);
    if (nextBtn) row.appendChild(nextBtn);
    wrap.appendChild(row);
    if (st.showDots !== false) { dots = document.createElement('div'); dots.className = 'ct-slider2-dots'; wrap.appendChild(dots); }

    function perView() {
      var d = ctDevice();
      var n = d === 'mobile' ? (st.perViewMobile != null ? st.perViewMobile : 1) : d === 'tablet' ? (st.perViewTablet != null ? st.perViewTablet : 2) : (st.perView != null ? st.perView : 3);
      return Math.max(1, Math.min(6, Number(n) || 1, items.length));
    }
    function layout() {
      per = perView();
      maxStart = Math.max(0, items.length - per);
      if (start > maxStart) start = maxStart;
      var basis = 'calc((100% - ' + (gap * (per - 1)) + 'px) / ' + per + ')';
      Array.prototype.forEach.call(track.children, function (c) { c.style.flex = '0 0 ' + basis; });
      var several = maxStart > 0;
      if (prevBtn) { prevBtn.style.display = several ? '' : 'none'; nextBtn.style.display = several ? '' : 'none'; }
      if (dots) {
        dots.innerHTML = ''; dotEls = [];
        dots.style.display = several ? '' : 'none';
        for (var i = 0; i <= maxStart; i++) {
          (function (i) {
            var dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'ct-slider2-dot';
            dot.style.setProperty('--ct-accent', accent);
            dot.setAttribute('aria-label', (t.goToReview || 'Go to review') + ' ' + (i + 1));
            dot.addEventListener('click', function () { go(i); restart(); });
            dots.appendChild(dot); dotEls.push(dot);
          })(i);
        }
      }
      paint();
    }
    function paint() {
      var shift = 'calc(' + start + ' * ((100% - ' + (gap * (per - 1)) + 'px) / ' + per + ' + ' + gap + 'px))';
      track.style.transform = 'translateX(calc(-1 * ' + shift + '))';
      dotEls.forEach(function (d, i) { d.classList.toggle('ct-active', i === start); });
      if (prevBtn && !loop) { prevBtn.disabled = start === 0; nextBtn.disabled = start === maxStart; }
    }
    function go(to) {
      if (to > maxStart) to = loop ? 0 : maxStart;
      if (to < 0) to = loop ? maxStart : 0;
      start = to;
      paint();
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function restart() {
      stop();
      if (st.autoplay && maxStart > 0) timer = setInterval(function () { go(start + 1); }, Math.max(2, Number(st.autoplayDelay) || 4) * 1000);
    }

    var touchX = null;
    viewport.addEventListener('touchstart', function (e) { touchX = e.touches[0].clientX; }, { passive: true });
    viewport.addEventListener('touchend', function (e) {
      if (touchX == null) return;
      var dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(dx) > 40) { go(start + (dx < 0 ? 1 : -1)); restart(); }
    });
    wrap.addEventListener('mouseenter', stop);
    wrap.addEventListener('mouseleave', restart);
    var resizeT = null;
    window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(layout, 120); });

    layout();
    restart();
    return wrap;
  }


  // ── Extra designs chosen in the page builder (match BlockView.jsx) ──
  function ctStars(n, color, size) {
    var h = '';
    for (var i = 1; i <= 5; i++) h += '<span style="color:' + (i <= Math.round(n) ? color : '#d4d4d4') + ';font-size:' + size + 'px">&#9733;</span>';
    return '<span style="display:inline-flex;gap:1px;line-height:1">' + h + '</span>';
  }

  function buildSummaryDesign(total, avg, st, t, counts) {
    var c = st.accentColor || '#E0A100';
    var score = avg.toFixed(1);
    var countTxt = st.showTotal !== false ? '<div style="font-size:12.5px;color:#6b7280;margin-top:3px">' + escapeHTML((t.basedOn || 'Based on') + ' ' + total + ' ' + (t.reviews || 'reviews')) + '</div>' : '';
    var el = document.createElement('div');
    if (st.style === 'badge') {
      el.style.cssText = 'display:flex;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');
      el.innerHTML = '<span style="display:inline-flex;align-items:center;gap:10px;padding:8px 16px;border-radius:999px;background:#fff;box-shadow:0 4px 14px rgba(0,0,0,.08);border:1px solid #ececec;font-size:14px">' +
        ctStars(avg, c, 15) + '<strong>' + score + '</strong>' + (st.showTotal !== false ? '<span style="color:#6b7280">&middot; ' + total + ' ' + escapeHTML(t.reviews || 'reviews') + '</span>' : '') + '</span>';
    } else if (st.style === 'hero') {
      el.style.textAlign = 'center';
      el.innerHTML = '<div style="font-size:72px;font-weight:800;line-height:1;letter-spacing:-.03em">' + score + '</div><div style="margin:8px 0 4px">' + ctStars(avg, c, 24) + '</div>' + countTxt;
    } else {
      var bars = '';
      for (var n = 5; n >= 1; n--) {
        var p = total ? Math.round(((counts[n] || 0) / total) * 100) : 0;
        bars += '<div style="display:flex;align-items:center;gap:8px;font-size:12.5px"><span style="width:26px">' + n + ' &#9733;</span>' +
          '<div style="flex:1;height:8px;border-radius:4px;background:#eee;overflow:hidden"><div style="width:' + p + '%;height:100%;background:' + c + ';border-radius:4px"></div></div>' +
          '<span style="width:24px;text-align:right;color:#6b7280">' + (counts[n] || 0) + '</span></div>';
      }
      el.style.cssText = 'display:flex;gap:24px;align-items:center;flex-wrap:wrap;padding:22px;border-radius:16px;background:#fff;border:1px solid #ececec;box-shadow:0 8px 26px rgba(0,0,0,.06)';
      el.innerHTML = '<div style="text-align:center;min-width:110px"><div style="font-size:48px;font-weight:800;line-height:1">' + score + '</div><div style="margin:6px 0 2px">' + ctStars(avg, c, 16) + '</div>' + countTxt + '</div>' +
        '<div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:6px">' + bars + '</div>';
    }
    return el;
  }

  function buildBarsDesign(reviews, total, st) {
    var ps = st.style;
    var h = ps === 'thin' ? 4 : ps === 'bold' ? 14 : (st.barHeight || 8);
    var rad = ps === 'bold' ? 7 : ps === 'thin' ? 2 : (st.barRadius != null ? st.barRadius : 4);
    var c = st.accentColor || '#E0A100';
    var el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-direction:column;gap:' + (ps === 'bold' ? 10 : 7) + 'px' + (ps === 'boxed' ? ';padding:18px;border-radius:14px;border:1px solid #ececec;background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.05)' : '');
    var html = '';
    for (var n = 5; n >= 1; n--) {
      var cnt = 0;
      reviews.forEach(function (r) { if (r.rating === n) cnt++; });
      var p = total ? Math.round(cnt / total * 100) : 0;
      html += '<div style="display:flex;align-items:center;gap:8px;font-size:13px"><span style="width:28px;white-space:nowrap">' + n + ' <span style="color:' + c + '">&#9733;</span></span>' +
        '<div style="flex:1;height:' + h + 'px;background:' + (st.trackColor || '#e4e4e4') + ';border-radius:' + rad + 'px;overflow:hidden"><div style="width:' + p + '%;height:100%;background:' + c + ';border-radius:' + rad + 'px"></div></div>' +
        (st.showCount !== false ? '<span style="width:26px;text-align:right;color:#6b7280">' + cnt + '</span>' : '') +
        (st.showPercent ? '<span style="width:34px;text-align:right;color:#6b7280">' + p + '%</span>' : '') + '</div>';
    }
    el.innerHTML = html;
    return el;
  }

  function buildStatsDesign(total, avg, counts, st, t) {
    var c = st.accentColor || '#1a1a1a';
    var items = [];
    if (st.showAvg !== false) items.push([avg.toFixed(1), t.average || 'Average rating']);
    if (st.showTotal !== false) items.push([String(total), t.reviews || 'Reviews']);
    if (st.showFiveStar !== false) items.push([String(counts[5] || 0), '5 ' + (t.reviews || 'star reviews')]);
    var el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-wrap:wrap;gap:' + (st.style === 'plain' ? 0 : 12) + 'px';
    items.forEach(function (it, i) {
      var box = 'flex:1;min-width:90px;text-align:center;padding:' + (st.style === 'plain' ? '6px 14px' : '16px 14px') + ';border-radius:' + (st.statRadius != null ? st.statRadius : 12) + 'px;';
      if (st.style === 'outline') box += 'border:1.5px solid ' + c;
      else if (st.style === 'dark') box += 'background:#141414';
      else if (st.style === 'plain') box += 'border-radius:0;border-left:' + (i ? '1px solid #e4e4e4' : 'none');
      var d = document.createElement('div');
      d.style.cssText = box;
      d.innerHTML = '<div style="font-size:28px;font-weight:800;color:' + (st.style === 'dark' ? '#fff' : c) + '">' + escapeHTML(it[0]) + '</div><div style="font-size:12px;margin-top:2px;color:' + (st.style === 'dark' ? '#bdbdbd' : '#6b7280') + '">' + escapeHTML(it[1]) + '</div>';
      el.appendChild(d);
    });
    return el;
  }

  function buildTestimonialDesign(reviews, st) {
    var r = reviews.filter(function (x) { return x.rating === 5; })[0] || reviews[0];
    if (!r) return null;
    var accent = st.accentColor || '#1a1a1a';
    var light = st.style === 'dark' || st.style === 'gradient';
    var bg = st.style === 'dark' ? '#141414' : st.style === 'gradient' ? 'linear-gradient(135deg,' + accent + ',#3b3b6d)' : (st.cardBg || '#f6f3ef');
    var el = document.createElement('div');
    el.style.cssText = 'background:' + bg + ';border-radius:16px;padding:30px 34px;text-align:' + (st.style === 'split' ? 'left' : (st.align || 'center')) + (st.style === 'split' ? ';display:flex;gap:28px;align-items:center;flex-wrap:wrap' : '');
    var photo = '';
    if (st.style === 'split') {
      var withPhoto = reviews.filter(function (x) { return x.mediaUrl && (!x.mediaType || x.mediaType.indexOf('image') === 0); })[0];
      photo = withPhoto
        ? '<img src="' + escapeHTML(withPhoto.mediaUrl) + '" alt="" loading="lazy" style="width:220px;max-width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:14px">'
        : '<div style="width:220px;max-width:100%;aspect-ratio:1/1;border-radius:14px;background:#e8e2da;display:flex;align-items:center;justify-content:center;font-size:54px;font-weight:800;color:#fff">' + escapeHTML(initials(r.customer).slice(0, 1)) + '</div>';
    }
    el.innerHTML = photo + '<div style="flex:1;min-width:0">' +
      (st.showQuote ? '<div style="font-size:' + (st.quoteSize || 48) + 'px;line-height:.8;font-family:Georgia,serif;color:' + (light ? '#fff' : accent) + ';opacity:' + (light ? '.5' : '.25') + '">&ldquo;</div>' : '') +
      '<div style="margin-bottom:10px">' + ctStars(r.rating, light ? '#FFD36E' : '#E0A100', 16) + '</div>' +
      '<p style="font-size:19px;line-height:1.6;margin:0 0 14px;color:' + (light ? '#fff' : (st.textColor || '#1a1a1a')) + '">' + escapeHTML(r.comment || '') + '</p>' +
      '<div style="font-size:13px;font-weight:700;color:' + (light ? '#fff' : '#1a1a1a') + '">' + escapeHTML(r.customer || '') + '</div></div>';
    return el;
  }

  // A card from tr-cards.js (loaded before this file). Returns null when it
  // is missing so the caller keeps the original card.
  function trStyledCard(r, st, t) {
    if (!st.cardStyle || !window.TrCards) return null;
    window.TrCards.ensureCss();
    var wrap = document.createElement('div');
    wrap.style.height = '100%';
    wrap.innerHTML = window.TrCards.card(r, {
      style: st.cardStyle, star: st.starColor || '#E0A100', accent: st.accentColor || '#1a1a1a',
      bg: st.cardBg, border: st.cardBorder, radius: st.cardRadius, pad: st.cardPadding,
      avatar: st.showAvatar !== false, date: st.showDate !== false, verified: st.showVerified !== false,
      media: st.showMedia !== false, helpful: !!st.showHelpful, t: t,
    });
    return wrap;
  }

  // One of the shop's app widgets inside the design. reviews-widget.js draws
  // it with the design saved on that widget's page in the app.
  var trWidgetScript = null;
  function buildAppWidgetBlock(block, productId, shop, storeLocale) {
    var st = block.settings || {};
    var key = String(st.widgetKey || '').replace(/[^a-z_]/g, '');
    if (!key || (!TR_ASSET_BASE && !window.TrustReviewsInitWidget)) return null;
    var bid = 'ct' + String(block.id || Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
    var el = document.createElement('div');
    el.innerHTML =
      '<div id="trust-reviews-widget-' + bid + '" class="trust-reviews-widget" data-block-id="' + bid + '" data-shop="' + escapeHTML(shop) + '" data-product-id="' + escapeHTML(productId) + '" data-locale="' + escapeHTML(storeLocale) + '" data-widget-key="' + key + '" data-tr-track="' + key + '" data-subheading="' + escapeHTML(String(st.subheading || '').trim()) + '" data-design-mode="' + (window.Shopify && window.Shopify.designMode ? 'true' : 'false') + '">' +
        // Heading typed in My Custom Design; empty = the widget's saved heading.
        '<h2 class="trust-reviews__heading">' + escapeHTML(String(st.heading || '').trim()) + '</h2><div class="trust-reviews__loading">' + escapeHTML('Loading reviews...') + '</div><div class="trust-reviews__container"></div></div>' +
      '<button id="trust-reviews-popup-btn-' + bid + '" class="trust-reviews__popup-fab" aria-label="Read reviews" style="display:none">Reviews</button>' +
      '<div id="trust-reviews-popup-' + bid + '" class="trust-reviews__popup-overlay" role="dialog" aria-modal="true" style="display:none"><div class="trust-reviews__popup-modal"><button class="trust-reviews__popup-close" aria-label="Close">&times;</button><h3 class="trust-reviews__popup-title">Customer Reviews</h3><div class="trust-reviews__popup-body"></div></div></div>';
    var widget = el.firstChild;
    if (TR_ASSET_BASE && !document.querySelector('link[data-tr-rw-css]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = TR_ASSET_BASE + 'reviews-widget.css'; link.setAttribute('data-tr-rw-css', '1');
      document.head.appendChild(link);
    }
    // Start it once it is on the page.
    setTimeout(function () {
      if (window.TrustReviewsInitWidget) { window.TrustReviewsInitWidget(widget); return; }
      if (!trWidgetScript) {
        trWidgetScript = document.createElement('script');
        trWidgetScript.src = TR_ASSET_BASE + 'reviews-widget.js';
        document.head.appendChild(trWidgetScript);
      } else {
        trWidgetScript.addEventListener('load', function () { if (window.TrustReviewsInitWidget) window.TrustReviewsInitWidget(widget); });
      }
    }, 0);
    return el;
  }

  // ── Blocks added with the new page builder editor ─────────────────
  function buildLinkButton(st) {
    var align = document.createElement('div');
    align.style.cssText = 'display:flex;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');
    var url = String(st.url || '').trim();
    var safe = /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(url) ? url : '';
    var btn = document.createElement(safe ? 'a' : 'span');
    btn.className = ((btn.className || '') + ' tr-btn').trim();
    if (safe) { btn.href = safe; if (st.newTab) { btn.target = '_blank'; btn.rel = 'noopener'; } }
    var bg = st.bg || '#1a1a1a';
    var pad = st.size === 'small' ? '6px 14px' : st.size === 'large' ? '14px 30px' : '10px 22px';
    var fs = st.size === 'small' ? '12.5px' : st.size === 'large' ? '16px' : '14px';
    btn.textContent = st.text || 'Shop now';
    btn.style.cssText = 'display:inline-flex;justify-content:center;text-decoration:none;padding:' + pad + ';font-size:' + fs + ';font-weight:600;border-radius:' + (st.radius != null ? st.radius : 8) + 'px;border:2px solid ' + bg + ';' +
      'background:' + (st.outline ? 'transparent' : bg) + ';color:' + (st.outline ? bg : (st.color || '#fff')) + (st.fullWidth ? ';width:100%' : '');
    align.appendChild(btn);
    return align;
  }

  function buildAccordionBlock(st) {
    var el = document.createElement('div');
    var line = st.lineColor || '#e4e4e4';
    el.style.borderTop = '1px solid ' + line;
    String(st.items || '').split('\n').forEach(function (l, i) {
      var parts = l.split('|');
      var q = (parts.shift() || '').trim();
      if (!q) return;
      var item = document.createElement('div');
      item.style.borderBottom = '1px solid ' + line;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = 'width:100%;display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px 2px;background:none;border:none;cursor:pointer;font:inherit;font-size:15px;font-weight:600;text-align:left;color:' + (st.accentColor || '#1a1a1a');
      var label = document.createElement('span'); label.textContent = q;
      var sign = document.createElement('span'); sign.setAttribute('aria-hidden', 'true');
      btn.appendChild(label); btn.appendChild(sign);
      var body = document.createElement('div');
      body.style.cssText = 'padding:0 2px 14px;font-size:14px;line-height:1.6;color:#444';
      body.textContent = parts.join('|').trim();
      function set(open) { body.style.display = open ? '' : 'none'; sign.textContent = open ? '\u2212' : '+'; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
      set(i === 0 && st.firstOpen !== false);
      btn.addEventListener('click', function () {
        var open = body.style.display === 'none';
        Array.prototype.forEach.call(el.children, function (other) { if (other !== item && other._ctSet) other._ctSet(false); });
        set(open);
      });
      item._ctSet = set;
      item.appendChild(btn); item.appendChild(body);
      el.appendChild(item);
    });
    return el;
  }

  // The merchant's own HTML (Advanced plan, written in the admin builder).
  function buildCustomHtmlBlock(st) {
    var el = document.createElement('div');
    el.className = 'ct-custom-html';
    el.innerHTML = String(st.html || '');
    // Scripts added through innerHTML do not run; re-create them so they do.
    Array.prototype.forEach.call(el.querySelectorAll('script'), function (old) {
      var sc = document.createElement('script');
      Array.prototype.forEach.call(old.attributes, function (a) { sc.setAttribute(a.name, a.value); });
      sc.text = old.textContent;
      old.parentNode.replaceChild(sc, old);
    });
    return el;
  }

  function buildSectionBlock(block, render) {
    var st = block.settings || {};
    var el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-direction:column;gap:' + (st.gap != null ? st.gap : 12) + 'px';
    var kids = (Array.isArray(block.columns) && block.columns[0]) || [];
    kids.forEach(function (child) { var c = render(child); if (c) el.appendChild(c); });
    return el;
  }

  // Box settings from the builder's Style and Advanced tabs, plus "show on"
  // screen sizes. Designs saved before keep their look: every default is empty.
  function applyBoxStyle(el, st) {
    if (!el || !st) return el;
    var css = '';
    var pad = [st.paddingT, st.paddingR, st.paddingB, st.paddingL].map(function (v) { return Number(v) || 0; });
    if (pad.some(function (v) { return v; })) css += 'padding:' + pad.join('px ') + 'px;';
    if (st.bgColor) css += 'background:' + st.bgColor + ';';
    if (Number(st.borderW) > 0) css += 'border:' + Number(st.borderW) + 'px ' + (st.borderStyle || 'solid') + ' ' + (st.borderColor || '#e4e4e4') + ';';
    if ((st.bgColor || Number(st.borderW) > 0) && Number(st.radius) > 0) css += 'border-radius:' + Number(st.radius) + 'px;';
    var sh = { soft: '0 2px 8px rgba(0,0,0,.08)', medium: '0 4px 16px rgba(0,0,0,.12)', strong: '0 8px 32px rgba(0,0,0,.18)' }[st.shadow];
    if (sh) css += 'box-shadow:' + sh + ';';
    if (Number(st.minH) > 0) css += 'min-height:' + Number(st.minH) + 'px;';
    var w = Number(st.widthVal);
    if (w > 0 && (st.widthUnit === 'px' || w < 100)) {
      css += 'width:' + w + (st.widthUnit === 'px' ? 'px' : '%') + ';max-width:100%;';
      if (st.alignSelf === 'center') css += 'margin-left:auto;margin-right:auto;';
      else if (st.alignSelf === 'flex-end') css += 'margin-left:auto;';
    }
    if (Number(st.marginT)) css += 'margin-top:' + Number(st.marginT) + 'px;';
    if (css) {
      (css + 'box-sizing:border-box').split(';').forEach(function (decl) {
        var i = decl.indexOf(':');
        if (i > 0) el.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim());
      });
    }
    if (st.hideDesktop) el.classList.add('ct-hide-d');
    if (st.hideTablet) el.classList.add('ct-hide-t');
    if (st.hideMobile) el.classList.add('ct-hide-m');
    return el;
  }

  function buildTestimonialBlock(reviews, st, t) {
    if (st.style === 'dark' || st.style === 'gradient' || st.style === 'split') return buildTestimonialDesign(reviews, st);
    var r = reviews[0];
    if (!r) return null;
    var el = document.createElement('div');
    var accent = st.accentColor || '#6B1A2C';
    var justify = st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start';
    el.style.cssText = 'background:' + (st.cardBg || '#f9fafb') + ';border-radius:16px;padding:28px 32px;position:relative;text-align:' + (st.align || 'left');
    var quote = st.showQuote !== false ? '<div class="tr-extensions-product-review-assets-custom-template-div-13" style="font-size:' + (st.quoteSize || 48) + 'px;color:' + accent + ';opacity:.25;line-height:.8;margin-bottom:8px">&ldquo;</div>' : '';
    el.innerHTML =
      quote +
      '<p class="tr-extensions-product-review-assets-custom-template-p-14" style="font-size:18px;color:' + (st.textColor || '#1a1a1a') + ';line-height:1.6;margin:0 0 18px;font-style:italic">' + escapeHTML(r.comment || '') + '</p>' +
      '<div class="tr-extensions-product-review-assets-custom-template-div-15" style="display:flex;align-items:center;justify-content:' + justify + ';gap:12px">' +
        '<div class="tr-extensions-product-review-assets-custom-template-div-16" style="width:40px;height:40px;border-radius:50%;background:' + accent + ';display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px">' + escapeHTML((r.customer||'A').trim().split(' ').map(function(w){return w[0]||'';}).join('').toUpperCase().slice(0,2)) + '</div>' +
        '<div class="tr-extensions-product-review-assets-custom-template-div-17"><div class="tr-extensions-product-review-assets-custom-template-div-18" style="font-weight:700;font-size:14px;color:#1a1a1a">' + escapeHTML(r.customer || '') + '</div>' +
        '<div class="tr-extensions-product-review-assets-custom-template-div-19" style="display:flex;gap:2px;margin-top:2px">' + starsHtml(r.rating, accent, 12) + '</div></div>' +
      '</div>';
    return el;
  }

  function buildPhotoGridBlock(reviews, st, t) {
    var photos = reviews.filter(function (r) { return r.mediaUrl && r.mediaType && r.mediaType.startsWith('image'); });
    if (!photos.length) return null;
    var el = document.createElement('div');
    el.style.cssText = 'display:grid;grid-template-columns:repeat(' + (st.columns || 4) + ',1fr);gap:' + (st.gap || 8) + 'px';
    photos.slice(0, (st.columns || 4) * 3).forEach(function (r) {
      var item = document.createElement('div');
      item.style.cssText = 'position:relative;border-radius:' + (st.radius || 8) + 'px;overflow:hidden;aspect-ratio:' + (st.aspectRatio || '1/1');
      var img = document.createElement('img');
      img.src = r.mediaUrl; img.alt = 'Review photo'; img.loading = 'lazy';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover';
      item.appendChild(img);
      if (st.overlay !== false) {
        item.style.cursor = 'pointer';
        item.addEventListener('mouseenter', function () { item.style.opacity = '.85'; });
        item.addEventListener('mouseleave', function () { item.style.opacity = '1'; });
      }
      el.appendChild(item);
    });
    return el;
  }

  function buildWriteBtn(st, t, openWrite) {
    var wrap = document.createElement('div');
    wrap.style.textAlign = st.align || 'left';
    var btn = document.createElement('button');
    btn.className = ((btn.className || '') + ' tr-btn').trim();
    btn.textContent = st.text || (t.writeReview || 'Write a Review');
    var sizes = { small: '8px 18px', medium: '11px 26px', large: '14px 36px' };
    var fz    = { small: 12, medium: 14, large: 16 };
    btn.style.cssText =
      'padding:' + (sizes[st.size || 'medium'] || '11px 26px') + ';' +
      'border-radius:' + (st.radius || 8) + 'px;' +
      'font-size:' + (fz[st.size || 'medium'] || 14) + 'px;font-weight:700;cursor:pointer;' +
      (st.fullWidth ? 'width:100%;' : '') +
      (st.outline
        ? 'background:transparent;color:' + (st.bg || '#6B1A2C') + ';border:2px solid ' + (st.bg || '#6B1A2C')
        : 'background:' + (st.bg || '#6B1A2C') + ';color:' + (st.color || '#fff') + ';border:none');
    btn.addEventListener('click', openWrite);
    wrap.appendChild(btn);
    return wrap;
  }

  function buildButtonGroupBlock(st, t, openWrite) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:' + (st.direction || 'row') + ';gap:' + (st.gap || 12) + 'px;justify-content:' + (st.align || 'flex-start') + ';flex-wrap:wrap';
    var btn1 = document.createElement('button');
    btn1.className = ((btn1.className || '') + ' tr-btn').trim();
    btn1.textContent = st.btn1Text || (t.writeReview || 'Write a Review');
    btn1.style.cssText = 'padding:10px 22px;border-radius:' + (st.btn1Radius || 8) + 'px;background:' + (st.btn1Bg || '#6B1A2C') + ';color:' + (st.btn1Color || '#fff') + ';border:none;font-weight:700;font-size:14px;cursor:pointer';
    btn1.addEventListener('click', openWrite);

    var btn2 = document.createElement('button');
    btn2.className = ((btn2.className || '') + ' tr-btn').trim();
    btn2.textContent = st.btn2Text || 'See All Reviews';
    btn2.style.cssText = 'padding:10px 22px;border-radius:' + (st.btn2Radius || 8) + 'px;background:' + (st.btn2Bg || 'transparent') + ';color:' + (st.btn2Color || '#6B1A2C') + ';border:2px solid ' + (st.btn2Border || '#6B1A2C') + ';font-weight:700;font-size:14px;cursor:pointer';

    wrap.appendChild(btn1);
    wrap.appendChild(btn2);
    return wrap;
  }

  function buildTrustBadgeBlock(total, avgRating, st, t) {
    var el    = document.createElement('div');
    var color = st.accentColor || '#6B1A2C';
    var icons = { check: '✓', shield: '🛡', star: '★' };
    var icon  = icons[st.iconType || 'check'] || '✓';
    var text  = (st.text || (t.verified || 'Verified Reviews'));
    if (st.style === 'solid' || st.style === 'outline') {
      var solid = st.style === 'solid';
      el.style.cssText = 'display:inline-flex;align-items:center;gap:8px;padding:7px 16px;border-radius:' + (solid ? 24 : 10) + 'px;font-size:13.5px;font-weight:600;' +
        (solid ? 'background:' + color + ';color:#fff' : 'border:1.5px solid ' + color + ';color:' + color);
      el.innerHTML = '<span>' + icon + '</span><span>' + escapeHTML(total + ' ' + text) + '</span>';
    } else if (st.style === 'inline') {
      el.style.cssText = 'display:inline-flex;align-items:center;gap:6px';
      el.innerHTML = '<span class="tr-extensions-product-review-assets-custom-template-span-20" style="color:' + color + ';font-weight:700">' + icon + '</span><span class="tr-extensions-product-review-assets-custom-template-span-21" style="font-size:14px;font-weight:700;color:' + color + '">' + total + ' ' + text + '</span>';
    } else if (st.style === 'card') {
      el.style.cssText = 'display:inline-flex;flex-direction:column;align-items:center;padding:14px 20px;border:2px solid ' + color + ';border-radius:12px;gap:4px';
      el.innerHTML = '<span class="tr-extensions-product-review-assets-custom-template-span-22" style="font-size:22px;color:' + color + '">' + icon + '</span><span class="tr-extensions-product-review-assets-custom-template-span-23" style="font-size:20px;font-weight:900;color:' + color + '">' + total + '</span><span class="tr-extensions-product-review-assets-custom-template-span-24" style="font-size:12px;color:#6b7280">' + text + '</span>';
    } else {
      el.style.cssText = 'display:inline-flex;align-items:center;gap:8px;padding:7px 16px;border-radius:24px;background:' + color + '18;border:1.5px solid ' + color + '44';
      el.innerHTML = '<span class="tr-extensions-product-review-assets-custom-template-span-25" style="color:' + color + ';font-weight:700">' + icon + '</span><span class="tr-extensions-product-review-assets-custom-template-span-26" style="font-size:13px;font-weight:700;color:' + color + '">' + text + '</span>';
    }
    var alignWrap = document.createElement('div');
    alignWrap.style.cssText = 'display:flex;justify-content:' + (st.align === 'center' ? 'center' : st.align === 'right' ? 'flex-end' : 'flex-start');
    alignWrap.appendChild(el);
    return alignWrap;
  }

  /* ── Popup block: trigger button + dismissible overlay holding its nested
     content. Modeled on buildWriteModal (dynamic per-instance overlay
     appended to document.body) rather than the static-ID-based popup used
     by the Pop-up Reviews widget, since there can be several Popup blocks
     on one page. ── */
  function buildPopupBlock(block, starCounts, reviews, total, avgRating, t, rlSettings, openWrite) {
    var st = block.settings || {};

    var trigger = document.createElement('button');
    trigger.className = ((trigger.className || '') + ' tr-btn').trim();
    trigger.type = 'button';
    trigger.className = 'ct-popup-trigger';
    var pad  = st.triggerSize === 'small' ? '8px 16px' : st.triggerSize === 'large' ? '14px 32px' : '11px 24px';
    var font = st.triggerSize === 'small' ? '12px' : st.triggerSize === 'large' ? '16px' : '14px';
    trigger.style.cssText =
      'padding:' + pad + ';font-size:' + font + ';border-radius:' + (st.triggerRadius != null ? st.triggerRadius : 8) + 'px;' +
      'background:' + (st.triggerBg || '#6B1A2C') + ';color:' + (st.triggerColor || '#fff') + ';border:none;font-weight:700;cursor:pointer';
    trigger.textContent = st.triggerText || 'View Details';

    var overlay = document.createElement('div');
    overlay.className = 'ct-popup-overlay';

    var panel = document.createElement('div');
    panel.className = 'ct-popup-panel';
    panel.style.maxWidth = (st.overlayWidth || 480) + 'px';

    if (st.showCloseButton !== false) {
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button'; closeBtn.className = 'ct-popup-close'; closeBtn.innerHTML = '&times;';
      closeBtn.setAttribute('aria-label', t.close || 'Close');
      panel.appendChild(closeBtn);
    }

    if (st.popupTitle) {
      var title = document.createElement('h3');
      title.className = 'ct-popup-title';
      title.textContent = st.popupTitle;
      panel.appendChild(title);
    }

    var body = document.createElement('div');
    body.className = 'ct-popup-body';
    var col = (Array.isArray(block.columns) && block.columns[0]) || [];
    col.forEach(function (childBlock) {
      var childEl = renderSingleBlock(childBlock, starCounts, reviews, total, avgRating, t, rlSettings, openWrite);
      if (childEl) body.appendChild(childEl);
    });
    panel.appendChild(body);

    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    function openPopup()  { overlay.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
    function closePopup() { overlay.style.display = 'none';  document.body.style.overflow = ''; }

    trigger.addEventListener('click', openPopup);
    var closeEl = panel.querySelector('.ct-popup-close');
    if (closeEl) closeEl.addEventListener('click', closePopup);
    if (st.closeOnOutsideClick !== false) {
      overlay.addEventListener('click', function (e) { if (e.target === overlay) closePopup(); });
    }

    return trigger;
  }

  function buildImageBlock(st) {
    if (!st.src) return null;
    var wrap = st.linkUrl ? document.createElement('a') : document.createElement('div');
    if (st.linkUrl) { wrap.href = st.linkUrl; }
    var img = document.createElement('img');
    img.src = st.src;
    img.alt = st.alt || '';
    img.style.cssText = 'display:block;width:100%;object-fit:' + (st.objectFit || 'cover');
    wrap.appendChild(img);
    return wrap;
  }

  function buildVideoBlock(st) {
    if (!st.src) return null;
    var wrap = document.createElement('div');
    wrap.style.cssText = 'width:100%;aspect-ratio:' + (st.aspectRatio || '16/9') + ';overflow:hidden;border-radius:8px';
    var video = document.createElement('video');
    video.src = st.src;
    video.controls = !st.autoplay;
    video.autoplay = !!st.autoplay;
    video.muted = st.autoplay ? true : !!st.muted;
    video.loop = !!st.loop;
    video.playsInline = true;
    video.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
    wrap.appendChild(video);
    return wrap;
  }

  /* ── Card builder for block-based review list ── */
  function buildCTCard(r, s, t) {
    var card = document.createElement('div');
    card.className = 'tr-card';

    if (s.layout === 'compact') {
      var cAccent = s.accentColor || '#6B1A2C';
      var cHelpfulHTML = s.showHelpful ? (
        '<button class="ct-helpful-btn ct-helpful-up" data-id="' + r.id + '" aria-label="' + (t.helpful || 'Helpful') + '" style="display:inline-flex;align-items:center;gap:3px;background:none;border:none;cursor:pointer;font-size:11px;color:#6b7280;flex-shrink:0">&#128077; <span class="ct-helpful-count">' + (r.likes || 0) + '</span></button>' +
        '<button class="ct-helpful-btn ct-helpful-down" data-id="' + r.id + '" aria-label="' + (t.notHelpful || 'Not helpful') + '" style="display:inline-flex;align-items:center;gap:3px;background:none;border:none;cursor:pointer;font-size:11px;color:#6b7280;flex-shrink:0">&#128078; <span class="ct-helpful-count">' + (r.dislikes || 0) + '</span></button>'
      ) : '';
      card.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid ' + (s.borderColor || '#e4e4e4');
      card.innerHTML =
        '<span class="tr-extensions-product-review-assets-custom-template-span-27" style="flex-shrink:0">' + starsHtml(r.rating, s.starColor || '#F59E0B', 13) + '</span>' +
        '<span class="tr-extensions-product-review-assets-custom-template-span-28" style="flex:1;min-width:0;font-size:13px;color:' + (s.textColor || '#555') + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHTML(r.comment || '') + '</span>' +
        '<span class="tr-extensions-product-review-assets-custom-template-span-29" style="flex-shrink:0;font-size:12px;font-weight:700;color:' + (s.textColor || '#1a1a1a') + ';white-space:nowrap">' + escapeHTML(r.customer || '') + '</span>' +
        cHelpfulHTML;
      return card;
    }

    var shadow = s.showShadow ? '0 2px 12px rgba(0,0,0,.08)' : 'none';
    card.style.cssText =
      'background:' + (s.cardBg || '#fff') + ';' +
      'border:1px solid ' + (s.borderColor || '#e4e4e4') + ';' +
      'border-radius:' + (s.radius || 12) + 'px;' +
      'padding:' + (s.cardPadding || 18) + 'px;' +
      'box-shadow:' + shadow + ';' +
      'break-inside:avoid';

    var accent    = s.accentColor || '#6B1A2C';
    var starColor = s.starColor   || '#F59E0B';

    var avatarHTML   = s.showAvatar ? '<div class="tr-extensions-product-review-assets-custom-template-div-30 tr-avatar" style="width:36px;height:36px;border-radius:50%;background:' + accent + ';display:inline-flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:13px;flex-shrink:0">' + escapeHTML((r.customer||'A').trim().split(' ').map(function(w){return w[0]||'';}).join('').toUpperCase().slice(0,2)||'A') + '</div>' : '';
    var verifiedHTML = (s.showVerified && r.isVerified) ? '<span class="tr-extensions-product-review-assets-custom-template-span-31" style="display:inline-flex;align-items:center;gap:3px;font-size:11px;color:#107837;font-weight:600;padding:2px 6px;background:#dcfce7;border-radius:4px">&#10003; ' + (t.verified || 'Verified') + '</span>' : '';
    var dateHTML     = (s.showDate && r.createdAt) ? '<span class="tr-extensions-product-review-assets-custom-template-span-32" style="font-size:12px;color:#6b7280">' + escapeHTML(fmtDate(r.createdAt)) + '</span>' : '';
    var titleHTML    = r.title ? '<div class="tr-extensions-product-review-assets-custom-template-div-33" style="font-weight:700;font-size:14px;color:' + (s.textColor || '#1a1a1a') + ';margin-bottom:6px">' + escapeHTML(r.title) + '</div>' : '';
    var mediaHTML    = '';
    if (s.showMedia !== false && r.mediaUrl && r.mediaType && r.mediaType.startsWith('image')) {
      mediaHTML = '<img class="tr-extensions-product-review-assets-custom-template-img-34" src="' + escapeHTML(r.mediaUrl) + '" alt="Review photo" loading="lazy" style="width:100%;border-radius:8px;margin-top:10px;object-fit:cover;max-height:200px">';
    }
    var replyHTML = r.reply ? '<div class="tr-extensions-product-review-assets-custom-template-div-35" style="margin-top:10px;padding:8px 12px;background:#f9fafb;border-left:3px solid ' + accent + ';border-radius:0 8px 8px 0;font-size:13px"><strong class="tr-extensions-product-review-assets-custom-template-strong-36">' + (t.storeReplyLabel || 'Store reply') + ':</strong> ' + escapeHTML(r.reply) + '</div>' : '';
    var helpfulHTML = s.showHelpful ? (
      '<div class="tr-extensions-product-review-assets-custom-template-div-37" style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-top:12px">' +
        '<span class="tr-extensions-product-review-assets-custom-template-span-38" style="font-size:12px;color:#6b7280">' + (t.helpfulQuestion || 'Was this review helpful?') + '</span>' +
        '<button class="ct-helpful-btn ct-helpful-up" data-id="' + r.id + '" aria-label="' + (t.helpful || 'Helpful') + '" style="display:flex;align-items:center;gap:5px;background:none;border:1px solid ' + (s.borderColor || '#e4e4e4') + ';border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;color:' + (s.textColor || '#333') + '">&#128077; <span class="ct-helpful-count">' + (r.likes || 0) + '</span></button>' +
        '<button class="ct-helpful-btn ct-helpful-down" data-id="' + r.id + '" aria-label="' + (t.notHelpful || 'Not helpful') + '" style="display:flex;align-items:center;gap:5px;background:none;border:1px solid ' + (s.borderColor || '#e4e4e4') + ';border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;color:' + (s.textColor || '#333') + '">&#128078; <span class="ct-helpful-count">' + (r.dislikes || 0) + '</span></button>' +
      '</div>'
    ) : '';

    var metaHTML =
      '<div class="tr-extensions-product-review-assets-custom-template-div-39" style="display:flex;align-items:center;gap:10px;margin-bottom:10px">' +
        avatarHTML +
        '<div class="tr-extensions-product-review-assets-custom-template-div-40" style="flex:1;min-width:0">' +
          '<div class="tr-extensions-product-review-assets-custom-template-div-41" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
            '<span class="tr-extensions-product-review-assets-custom-template-span-42" style="font-weight:700;font-size:14px;color:' + (s.textColor || '#1a1a1a') + '">' + escapeHTML(r.customer || '') + '</span>' +
            verifiedHTML +
          '</div>' +
        '</div>' +
      '</div>';
    var dateRowHTML = dateHTML ? '<div class="tr-extensions-product-review-assets-custom-template-div-43" style="margin-bottom:10px">' + dateHTML + '</div>' : '';
    var starsRowHTML = '<div class="tr-extensions-product-review-assets-custom-template-div-44" style="display:flex;gap:2px;margin-bottom:10px">' + starsHtml(r.rating, starColor, 14) + '</div>';
    var commentHTML = '<p class="tr-extensions-product-review-assets-custom-template-p-45" style="font-size:14px;color:' + (s.textColor || '#555') + ';line-height:1.6;margin:0">' + escapeHTML(r.comment || '') + '</p>';

    // Card elements normally stack in the order set by the "Card Element Order"
    // control in the builder (default order matches the original fixed layout).
    // If the merchant instead dragged elements around in the "Card Layout" free
    // canvas, s.elementPositions carries a {x,y}% for each — switch the whole
    // card to position:absolute so it renders exactly where they dropped it.
    var elementsHTML = { meta: metaHTML, date: dateRowHTML, stars: starsRowHTML, title: titleHTML, comment: commentHTML, media: mediaHTML, reply: replyHTML, helpful: helpfulHTML };
    var order = (Array.isArray(s.elementOrder) && s.elementOrder.length) ? s.elementOrder : ['meta', 'date', 'stars', 'title', 'comment', 'media', 'reply', 'helpful'];
    // "date" used to render inline inside "meta" rather than as its own
    // orderable element — a block saved before that split has an elementOrder
    // that never mentions "date", which would otherwise drop it entirely now
    // that meta no longer includes it. Backfill it right after "meta" so
    // existing designs keep showing their date without needing a re-save.
    if (order.indexOf('date') === -1) {
      var metaIdx = order.indexOf('meta');
      order = order.slice();
      order.splice(metaIdx === -1 ? 0 : metaIdx + 1, 0, 'date');
    }
    var positions = s.elementPositions;
    var isFreeform = positions && Object.keys(positions).length > 0;

    if (isFreeform) {
      card.style.position = 'relative';
      card.style.minHeight = (s.cardMinHeight || 160) + 'px';
      var freeHtml = '';
      for (var fi = 0; fi < order.length; fi++) {
        var fkey = order[fi];
        var fHtml = elementsHTML[fkey];
        if (!fHtml) continue;
        var fp = positions[fkey] || { x: 4, y: Math.min(88, fi * 13) };
        freeHtml += '<div class="tr-extensions-product-review-assets-custom-template-div-46" style="position:absolute;left:' + fp.x + '%;top:' + fp.y + '%;max-width:80%">' + fHtml + '</div>';
      }
      card.innerHTML = freeHtml;
      return card;
    }

    var html = '';
    for (var oi = 0; oi < order.length; oi++) html += (elementsHTML[order[oi]] || '');
    card.innerHTML = html;
    return card;
  }

  /* ── Like / dislike voting for block-based Review Cards ── */
  // One vote per shopper per review (server-enforced): same button again
  // removes it, the other button moves it. Guests are identified by a random
  // id in localStorage; trVotes keeps the chosen button highlighted on reload.
  function trVoterId() {
    var mk = function () { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12); };
    try { var v = localStorage.getItem('trVoterId'); if (!v) { v = mk(); localStorage.setItem('trVoterId', v); } return v; }
    catch (e) { return window.__trVoterId || (window.__trVoterId = mk()); }
  }
  function trMyVote(id) { try { return (JSON.parse(localStorage.getItem('trVotes') || '{}'))[id] || 0; } catch (e) { return 0; } }
  function trSaveVote(id, v) { try { var m = JSON.parse(localStorage.getItem('trVotes') || '{}'); if (v) m[id] = v; else delete m[id]; localStorage.setItem('trVotes', JSON.stringify(m)); } catch (e) {} }

  function attachCTHelpfulVotes(root, shop) {
    function paint(id, likes, dislikes, myVote) {
      [['.ct-helpful-up', likes, 1], ['.ct-helpful-down', dislikes, -1]].forEach(function (p) {
        var btns = root.querySelectorAll(p[0] + '[data-id="' + id + '"]');
        for (var i = 0; i < btns.length; i++) {
          var c = btns[i].querySelector('.ct-helpful-count'); if (c && p[1] != null) c.textContent = p[1];
          btns[i].classList.toggle('is-voted', myVote === p[2]);
          btns[i].setAttribute('aria-pressed', myVote === p[2] ? 'true' : 'false');
        }
      });
    }
    function wire(btn, type) {
      var id = btn.dataset.id;
      btn.addEventListener('click', function () {
        if (btn.disabled) return; btn.disabled = true;
        fetch('/apps/review?shop=' + encodeURIComponent(shop), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: type, id: id, voterId: trVoterId() }),
        })
        .then(function (r) { return r.json(); })
        .then(function (json) { if (json.success) { trSaveVote(id, json.myVote || 0); paint(id, json.review.likes, json.review.dislikes, json.myVote); } })
        .catch(function () {})
        .finally(function () { btn.disabled = false; });
      });
    }
    var up = root.querySelectorAll('.ct-helpful-up');
    for (var i = 0; i < up.length; i++) { wire(up[i], 'like'); paint(up[i].dataset.id, null, null, trMyVote(up[i].dataset.id)); }
    var down = root.querySelectorAll('.ct-helpful-down');
    for (var j = 0; j < down.length; j++) wire(down[j], 'dislike');
  }

  /* ══════════════════════════════════════════════════════════════
     LEGACY STYLE-BASED RENDERER (unchanged)
  ══════════════════════════════════════════════════════════════ */

  /* ── Settings ── */
  function makeSettings(d) {
    return {
      style:             d.defaultStyle       || 'star_summary',
      accentColor:       d.accentColor        || '#6B1A2C',
      starColor:         d.starColor          || '#F59E0B',
      cardBg:            d.cardBackground     || '#ffffff',
      textColor:         d.textColor          || '#333333',
      borderColor:       d.borderColor        || '#e4e4e4',
      showVerified:      d.showVerified       !== false,
      showAvatar:        d.showAvatar         !== false,
      showDate:          d.showDate           !== false,
      maxRev:            d.maxReviews         || 6,
      columns:           d.columns            || 3,
      gap:               d.cardGap            || 20,
      radius:            d.borderRadius       || 12,
      showShadow:        d.showShadow         !== false,
      cardPadding:       d.cardPadding        || 18,
      showWriteBtn:      d.showWriteReviewBtn || false,
      fontFamily:        d.fontFamily         || 'inherit',
      headingSize:       d.headingSize        || 28,
    };
  }

  function applyVars(widget, s) {
    var st = widget.style;
    st.setProperty('--ct-accent',       s.accentColor);
    st.setProperty('--ct-star',         s.starColor);
    st.setProperty('--ct-card-bg',      s.cardBg);
    st.setProperty('--ct-text',         s.textColor);
    st.setProperty('--ct-border',       s.borderColor);
    st.setProperty('--ct-radius',       s.radius    + 'px');
    st.setProperty('--ct-gap',          s.gap       + 'px');
    st.setProperty('--ct-padding',      s.cardPadding + 'px');
    st.setProperty('--ct-font',         s.fontFamily);
    st.setProperty('--ct-heading-size', s.headingSize + 'px');
    st.setProperty('--ct-shadow',       s.showShadow ? '0 2px 12px rgba(0,0,0,.08)' : 'none');
  }

  /* ── Shared helpers ── */
  function starsHtml(rating, color, size) {
    var h = ''; size = size || 15;
    for (var i = 1; i <= 5; i++) {
      h += '<span class="tr-extensions-product-review-assets-custom-template-span-47" style="color:' + (i <= rating ? color : '#8a8a8a') + ';font-size:' + size + 'px">&#9733;</span>';
    }
    return '<span class="tr-stars">' + h + '</span>';
  }

  function escapeHTML(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function initials(name) {
    return (name || 'A').split(' ').map(function (w) { return w[0] || ''; }).join('').toUpperCase().slice(0, 2) || 'A';
  }

  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch (e) { return ''; }
  }

  /* ── Legacy card builder ── */
  function buildCard(r, s, t) {
    var card = document.createElement('div');
    card.className = 'ct-card';

    var avatarHTML   = s.showAvatar ? '<div class="ct-avatar" style="background:' + s.accentColor + '">' + escapeHTML(initials(r.customer)) + '</div>' : '';
    var verifiedHTML = (s.showVerified && r.isVerified) ? '<span class="ct-verified">&#10003; ' + (t.verified || 'Verified') + '</span>' : '';
    var dateHTML     = (s.showDate && r.createdAt) ? '<span class="ct-date">' + fmtDate(r.createdAt) + '</span>' : '';
    var titleHTML    = r.title ? '<div class="ct-title">' + escapeHTML(r.title) + '</div>' : '';
    var mediaHTML    = (r.mediaUrl && r.mediaType && r.mediaType.startsWith('image'))
      ? '<img class="ct-media" src="' + escapeHTML(r.mediaUrl) + '" alt="Review photo" loading="lazy">' : '';

    card.innerHTML =
      '<div class="ct-card-header">' + avatarHTML +
      '<div class="ct-card-meta">' +
        '<div class="ct-name-row"><span class="ct-name">' + escapeHTML(r.customer || 'Anonymous') + '</span>' + verifiedHTML + dateHTML + '</div>' +
        '<div class="ct-stars">' + starsHtml(r.rating, s.starColor, 14) + '</div>' +
      '</div></div>' +
      titleHTML +
      '<p class="ct-comment">' + escapeHTML(r.comment || '') + '</p>' +
      mediaHTML;

    return card;
  }

  /* ── Legacy summary bar ── */
  function buildSummaryBar(reviews, s, t, total, avgRating, onWrite) {
    var bar = document.createElement('div');
    bar.className = 'ct-summary-bar';

    var barsHTML = '';
    for (var n = 5; n >= 1; n--) {
      var cnt = 0;
      for (var ri = 0; ri < reviews.length; ri++) if (reviews[ri].rating === n) cnt++;
      var pct = total ? Math.round(cnt / total * 100) : 0;
      barsHTML +=
        '<div class="ct-bar-row">' +
          '<span class="ct-bar-label">' + n + '</span>' +
          '<div class="ct-bar-track"><div class="ct-bar-fill" style="width:' + pct + '%;background:' + s.starColor + '"></div></div>' +
          '<span class="ct-bar-count">' + cnt + '</span>' +
        '</div>';
    }

    bar.innerHTML =
      '<div class="ct-score-block">' +
        '<div class="ct-score">' + avgRating.toFixed(1) + '</div>' +
        '<div class="ct-score-stars">' + starsHtml(Math.round(avgRating), s.starColor, 16) + '</div>' +
        '<div class="ct-score-total">' + total + ' ' + (total !== 1 ? (t.reviews || 'reviews') : (t.review || 'review')) + '</div>' +
      '</div>' +
      '<div class="ct-bars">' + barsHTML + '</div>';

    if (s.showWriteBtn) {
      var wb = document.createElement('button');
      wb.className = 'ct-write-btn';
      wb.style.background = s.accentColor;
      wb.textContent = t.writeReview || 'Write a Review';
      wb.addEventListener('click', onWrite);
      bar.appendChild(wb);
    }

    return bar;
  }

  /* ── Write-a-review modal (shared) ── */
  function buildWriteModal(s, t, productId, shop) {
    var overlay = document.createElement('div');
    overlay.className = 'ct-modal-overlay';

    var pickRating = 0;

    overlay.innerHTML =
      '<div class="ct-modal">' +
        '<button class="ct-modal-close" aria-label="' + (t.close || 'Close') + '">&times;</button>' +
        '<h3 class="ct-modal-title" style="color:' + s.accentColor + '">' + (t.writeReview || 'Write a Review') + '</h3>' +
        '<div class="ct-field"><label class="tr-extensions-product-review-assets-custom-template-label-48">'+(t.ratingQuestion||'Your Rating')+' <span class="tr-extensions-product-review-assets-custom-template-span-49" style="color:red">*</span></label>' +
          '<div class="ct-stars-pick"><span class="tr-extensions-product-review-assets-custom-template-span-50" data-v="1">&#9733;</span><span class="tr-extensions-product-review-assets-custom-template-span-51" data-v="2">&#9733;</span><span class="tr-extensions-product-review-assets-custom-template-span-52" data-v="3">&#9733;</span><span class="tr-extensions-product-review-assets-custom-template-span-53" data-v="4">&#9733;</span><span class="tr-extensions-product-review-assets-custom-template-span-54" data-v="5">&#9733;</span></div>' +
        '</div>' +
        '<div class="ct-field"><label class="tr-extensions-product-review-assets-custom-template-label-55">'+(t.reviewTitleLabel||'Review title')+'</label><input class="ct-inp" id="ct-inp-title" type="text" placeholder="'+(t.reviewTitlePlaceholder||'Summarize your experience...')+'"></div>' +
        '<div class="ct-field"><label class="tr-extensions-product-review-assets-custom-template-label-56">'+(t.feedbackLabel||'Your review')+' <span class="tr-extensions-product-review-assets-custom-template-span-57" style="color:red">*</span></label><textarea class="ct-inp ct-ta" id="ct-inp-comment" placeholder="'+(t.feedbackPlaceholder||'Share your experience...')+'"></textarea></div>' +
        '<div class="ct-row2">' +
          '<div class="ct-field"><label class="tr-extensions-product-review-assets-custom-template-label-58">'+(t.nameLabel||'Your name')+' <span class="tr-extensions-product-review-assets-custom-template-span-59" style="color:red">*</span></label><input class="ct-inp" id="ct-inp-name" type="text" placeholder="'+(t.namePlaceholder||'Name')+'"></div>' +
          '<div class="ct-field"><label class="tr-extensions-product-review-assets-custom-template-label-60">'+(t.emailLabel||'Email')+' <span class="tr-extensions-product-review-assets-custom-template-span-61" style="color:red">*</span></label><input class="ct-inp" id="ct-inp-email" type="email" placeholder="'+(t.emailPlaceholder||'Email')+'"></div>' +
        '</div>' +
        '<div class="ct-field">' +
          '<label class="tr-extensions-product-review-assets-custom-template-label-62">' + (t.photoOptional || 'Photo (optional)') + '</label>' +
          '<label class="ct-file-label" id="ct-file-label"><span class="tr-extensions-product-review-assets-custom-template-span-63" id="ct-file-text">' + (t.choosePhoto || 'Choose photo…') + '</span><input class="ct-file-inp" id="ct-inp-file" type="file" accept="image/*"></label>' +
          '<img class="ct-file-preview" id="ct-file-preview" alt="Preview">' +
        '</div>' +
        '<div class="ct-msg" id="ct-inp-msg" style="display:none"></div>' +
        '<div class="ct-modal-footer">' +
          '<button class="ct-cancel-btn" id="ct-inp-cancel">' + (t.cancel || 'Cancel') + '</button>' +
          '<button class="ct-submit-btn" id="ct-inp-submit" style="background:' + s.accentColor + '">' + (t.submitReview || 'Submit Review') + '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    var starSpans = overlay.querySelectorAll('.ct-stars-pick span');

    function paintStars(n) {
      starSpans.forEach(function (sp, i) { sp.style.color = i < n ? s.starColor : '#8a8a8a'; });
    }

    starSpans.forEach(function (sp) {
      sp.addEventListener('mouseover', function () { paintStars(parseInt(sp.dataset.v)); });
      sp.addEventListener('mouseout',  function () { paintStars(pickRating); });
      sp.addEventListener('click',     function () { pickRating = parseInt(sp.dataset.v); paintStars(pickRating); });
    });

    var fileInput   = overlay.querySelector('#ct-inp-file');
    var filePreview = overlay.querySelector('#ct-file-preview');
    var fileText    = overlay.querySelector('#ct-file-text');
    fileInput.addEventListener('change', function () {
      var f = fileInput.files[0];
      if (f && f.type.startsWith('image/')) {
        fileText.textContent = f.name;
        var reader = new FileReader();
        reader.onload = function (e) { filePreview.src = e.target.result; filePreview.style.display = 'block'; };
        reader.readAsDataURL(f);
      } else {
        fileText.textContent = t.choosePhoto || 'Choose photo…';
        filePreview.src = ''; filePreview.style.display = 'none';
      }
    });

    function open()  { overlay.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
    function close() { overlay.style.display = 'none';  document.body.style.overflow = ''; }

    overlay.querySelector('.ct-modal-close').addEventListener('click', close);
    overlay.querySelector('#ct-inp-cancel').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    overlay.querySelector('#ct-inp-submit').addEventListener('click', function () {
      var name    = overlay.querySelector('#ct-inp-name').value.trim();
      var email   = overlay.querySelector('#ct-inp-email').value.trim();
      var comment = overlay.querySelector('#ct-inp-comment').value.trim();
      var title   = overlay.querySelector('#ct-inp-title').value.trim();
      var msg     = overlay.querySelector('#ct-inp-msg');
      var btn     = overlay.querySelector('#ct-inp-submit');

      if (!name || !email || !comment || pickRating === 0) {
        msg.textContent = t.submitRequired || 'Please fill in all required fields and select a star rating.';
        msg.style.cssText = 'display:block;background:#fee2e2;color:#991b1b';
        return;
      }

      btn.disabled = true;

      function submitReview(mediaUrl, mediaType, fileName) {
        btn.textContent = t.submitting || 'Submitting…';
        fetch('/apps/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email, productId: productId, rating: pickRating, comment: comment, title: title, customer: name, shop: shop, mediaUrl: mediaUrl || null, mediaType: mediaType || null, fileName: fileName || null, orderToken: (function(){try{var t=new URLSearchParams(location.search).get('tr_rq');if(t)sessionStorage.setItem('tr_rq',t);return t||sessionStorage.getItem('tr_rq');}catch(e){return null;}})() })
        })
        .then(function (r) { return r.json(); })
        .then(function (json) {
          if (json.success === false) throw new Error(json.error || 'Submission failed');
          msg.textContent = t.submitSuccess || 'Thank you! Your review has been submitted for approval.';
          msg.style.cssText = 'display:block;background:#dcfce7;color:#166534';
          btn.disabled = false; btn.textContent = t.submitReview || 'Submit Review';
          if (json.coupon && json.coupon.code) { close(); trShowCoupon(json.coupon); }
          else setTimeout(close, 2500);
        })
        .catch(function (err) {
          msg.textContent = err.message || 'Something went wrong.';
          msg.style.cssText = 'display:block;background:#fee2e2;color:#991b1b';
          btn.disabled = false; btn.textContent = t.submitReview || 'Submit Review';
        });
      }

      var file = fileInput.files[0];
      if (file) {
        btn.textContent = t.uploadingPhoto || 'Uploading photo…';
        var fd = new FormData();
        fd.append('file', file);
        fetch('/apps/review?shop=' + encodeURIComponent(shop) + '&type=upload-file', { method: 'POST', body: fd })
        .then(function (r) { return r.json(); })
        .then(function (up) { submitReview(up.url || null, up.mediaType || null, up.fileName || null); })
        .catch(function () { submitReview(null, null, null); });
      } else {
        submitReview(null, null, null);
      }
    });

    return open;
  }

  /* ── Legacy compact rows layout ── */
  function buildCompactLayout(container, reviews, s, t) {
    var activeFilter = 0;
    var sortMode = 'newest';
    var page = 1;
    var PER_PAGE = s.maxRev || 8;

    var filterBar = document.createElement('div');
    filterBar.className = 'ct-filter-bar';

    var chipsDiv = document.createElement('div');
    chipsDiv.className = 'ct-filter-chips';

    var sortDiv = document.createElement('div');
    sortDiv.className = 'ct-sort-right';
    var sortSel = document.createElement('select');
    sortSel.className = 'ct-sort-sel';
    [['newest', t.sortNewest || 'Newest First'], ['highest', t.sortHighest || 'Highest Rated'], ['lowest', t.sortLowest || 'Lowest Rated']].forEach(function (o) {
      var opt = document.createElement('option'); opt.value = o[0]; opt.textContent = o[1]; sortSel.appendChild(opt);
    });
    sortDiv.appendChild(sortSel);

    var chipLabels = [t.filterAll || 'All', '5★', '4★', '3★', '2★', '1★'];
    var chipEls = chipLabels.map(function (label, i) {
      var chip = document.createElement('button');
      chip.className = 'ct-filter-chip' + (i === 0 ? ' ct-active' : '');
      chip.textContent = label;
      if (i === 0) { chip.style.background = s.accentColor; chip.style.color = '#fff'; chip.style.borderColor = s.accentColor; }
      chipsDiv.appendChild(chip);
      return chip;
    });

    filterBar.appendChild(chipsDiv);
    filterBar.appendChild(sortDiv);
    container.appendChild(filterBar);

    var listEl = document.createElement('div');
    listEl.className = 'ct-compact-rows';
    container.appendChild(listEl);

    var loadBtn = document.createElement('button');
    loadBtn.className = 'ct-load-more-btn';
    loadBtn.textContent = t.loadMore || 'Load More Reviews';
    loadBtn.style.background = s.accentColor;
    container.appendChild(loadBtn);

    function getFiltered() {
      var filtered = reviews.slice();
      if (activeFilter > 0) {
        var star = 6 - activeFilter;
        filtered = filtered.filter(function (r) { return r.rating === star; });
      }
      if (sortMode === 'highest') filtered.sort(function (a, b) { return b.rating - a.rating; });
      else if (sortMode === 'lowest') filtered.sort(function (a, b) { return a.rating - b.rating; });
      else filtered.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
      return filtered;
    }

    function renderRows() {
      var filtered = getFiltered();
      var visible = filtered.slice(0, page * PER_PAGE);
      listEl.innerHTML = '';
      visible.forEach(function (r) {
        var row = document.createElement('div');
        row.className = 'ct-compact-row';
        var verifiedHTML = (s.showVerified && r.isVerified) ? '<span class="ct-verified ct-compact-ver">&#10003; ' + (t.verified || 'Verified') + '</span>' : '';
        var dateHTML = (s.showDate && r.createdAt) ? '<span class="ct-compact-date">' + fmtDate(r.createdAt) + '</span>' : '';
        var text = r.title ? (r.title + (r.comment ? ' — ' + r.comment : '')) : (r.comment || '');
        row.innerHTML =
          '<span class="ct-compact-stars">' + starsHtml(r.rating, s.starColor, 13) + '</span>' +
          verifiedHTML +
          '<span class="ct-compact-text">' + escapeHTML(text) + '</span>' +
          '<span class="ct-compact-name">' + escapeHTML(r.customer || 'Anonymous') + '</span>' +
          dateHTML;
        listEl.appendChild(row);
      });
      loadBtn.style.display = visible.length < filtered.length ? 'block' : 'none';
    }

    chipEls.forEach(function (chip, i) {
      chip.addEventListener('click', function () {
        activeFilter = i;
        page = 1;
        chipEls.forEach(function (c, ci) {
          c.classList.toggle('ct-active', ci === i);
          c.style.background = ci === i ? s.accentColor : '';
          c.style.color = ci === i ? '#fff' : '';
          c.style.borderColor = ci === i ? s.accentColor : '';
        });
        renderRows();
      });
    });

    sortSel.addEventListener('change', function () { sortMode = sortSel.value; page = 1; renderRows(); });
    loadBtn.addEventListener('click', function () { page++; renderRows(); });

    renderRows();
  }

  function injectCTSchema(widget, avgRating, total, reviews) {
    if (widget.dataset.seoEnabled === 'false' || !total) return;
    var productTitle = widget.dataset.productTitle || '';
    if (!productTitle) return;
    var productId = widget.dataset.productId || '';
    var sid = 'ct-ld-json-' + productId;
    if (document.getElementById(sid)) return;
    var schema = {
      '@context': 'https://schema.org/', '@type': 'Product', 'name': productTitle,
      'aggregateRating': { '@type': 'AggregateRating', 'ratingValue': avgRating.toFixed(1), 'reviewCount': String(total), 'bestRating': '5', 'worstRating': '1' },
      'review': reviews.slice(0, 20).map(function(r) {
        return { '@type': 'Review', 'author': { '@type': 'Person', 'name': r.customer || 'Customer' }, 'reviewRating': { '@type': 'Rating', 'ratingValue': String(r.rating), 'bestRating': '5', 'worstRating': '1' }, 'reviewBody': r.comment || '', 'datePublished': r.createdAt ? r.createdAt.split('T')[0] : undefined };
      })
    };
    var sc = document.createElement('script'); sc.id = sid; sc.type = 'application/ld+json'; sc.textContent = JSON.stringify(schema); document.head.appendChild(sc);
  }

  /* ── Legacy main render ── */
  function render(container, widget, apiData, s, t, productId, shop) {
    var reviews   = apiData.reviews || [];
    var total     = apiData.total   || reviews.length;
    var avgRating = apiData.averageRating || 0;

    if (!reviews.length) {
      container.innerHTML = '<p class="ct-empty">' + (t.noReviews || 'No reviews yet.') + '</p>';
      return;
    }

    injectCTSchema(widget, avgRating, total, reviews);
    var openWrite = buildWriteModal(s, t, productId, shop);

    if (s.style === 'compact_rows') {
      container.appendChild(buildSummaryBar(reviews, s, t, total, avgRating, openWrite));
      buildCompactLayout(container, reviews, s, t);
      return;
    }

    container.appendChild(buildSummaryBar(reviews, s, t, total, avgRating, openWrite));

    var layout = document.createElement('div');

    if (s.style === 'masonry_wall') {
      layout.className = 'ct-masonry';
      layout.style.columnCount = s.columns;
      layout.style.columnGap   = s.gap + 'px';
    } else if (s.style === 'slider') {
      layout.className = 'ct-slider';
    } else {
      layout.className = 'ct-grid';
      var cols = (s.style === 'list_view' || s.style === 'summary_side') ? 1 : s.columns;
      layout.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
      layout.style.gap = s.gap + 'px';
    }

    var shownCount = s.maxRev;
    reviews.slice(0, shownCount).forEach(function (r) {
      layout.appendChild(buildCard(r, s, t));
    });

    container.appendChild(layout);

    if (s.style !== 'slider' && reviews.length > shownCount) {
      var lmBtn = document.createElement('button');
      lmBtn.className = 'ct-load-more-btn';
      lmBtn.textContent = t.loadMore || 'Load More Reviews';
      lmBtn.style.background = s.accentColor;
      lmBtn.addEventListener('click', function () {
        reviews.slice(shownCount, shownCount + s.maxRev).forEach(function (r) {
          layout.appendChild(buildCard(r, s, t));
        });
        shownCount += s.maxRev;
        if (shownCount >= reviews.length) lmBtn.style.display = 'none';
      });
      container.appendChild(lmBtn);
    }

    if (s.style === 'slider') {
      var dots = document.createElement('div');
      dots.className = 'ct-slider-dots';
      var dotCnt = Math.min(reviews.length, 6);
      for (var i = 0; i < dotCnt; i++) {
        var dot = document.createElement('div');
        dot.className = 'ct-slider-dot' + (i === 0 ? ' ct-active' : '');
        dots.appendChild(dot);
      }
      container.appendChild(dots);

      var scrollTimer;
      layout.addEventListener('scroll', function () {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(function () {
          var idx = Math.round(layout.scrollLeft / (layout.clientWidth || 1));
          dots.querySelectorAll('.ct-slider-dot').forEach(function (d, i) {
            d.classList.toggle('ct-active', i === idx);
          });
        }, 80);
      });
    }
  }

})();
