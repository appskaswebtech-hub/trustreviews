/* Trust Reviews: "Clean" layouts (style ids start with trl_).
   One renderer for these designs, used by reviews-widget.js on the storefront
   and by the admin preview, so both always look the same.
   Every class starts with trl- so theme styles are not touched.
   Review text is always set with textContent, never run as HTML. */
(function () {
  'use strict';
  if (window.TrustLayouts) return;

  var CSS = [
    '.trl{color:var(--trl-text);font-family:inherit;max-width:100%;margin:0 auto}',
    '.trl *,.trl *::before,.trl *::after{box-sizing:border-box}',
    '.trl p,.trl h2,.trl h3,.trl blockquote,.trl figure{margin:0;padding:0;border:0}',
    '.trl-stars{display:inline-block;position:relative;font:17px/1 Arial,sans-serif;letter-spacing:2px;white-space:nowrap;color:var(--trl-star-off)}',
    '.trl-stars::before{content:"\\2605\\2605\\2605\\2605\\2605"}',
    '.trl-stars::after{content:"\\2605\\2605\\2605\\2605\\2605";position:absolute;left:0;top:0;width:var(--fill);overflow:hidden;color:var(--trl-star)}',
    '.trl .trl-title{font-size:16px;line-height:1.35;font-weight:600;margin:10px 0 4px;color:inherit}',
    '.trl-text{font-size:15px;line-height:1.55;overflow-wrap:anywhere;color:inherit}',
    '.trl .trl-stars + .trl-text{margin-top:10px}',
    '.trl-meta{font-size:13px;line-height:1.5;color:var(--trl-muted);margin-top:10px}',
    '.trl-verified{margin-left:8px;color:var(--trl-verified);font-weight:600}',
    '.trl-card{background:var(--trl-card);border:1px solid var(--trl-line);border-radius:var(--trl-radius);padding:24px;text-align:left}',
    '.trl-grid,.trl-highlights,.trl-photos{display:grid;gap:20px;grid-template-columns:repeat(var(--trl-cols),minmax(0,1fr))}',
    '.trl button{font:inherit;cursor:pointer;margin:0;min-width:0;letter-spacing:normal;text-transform:none;box-shadow:none}',
    '.trl-arrow{flex:none;width:44px;height:44px;padding:0;border:1px solid currentColor;border-radius:50%;background:transparent;color:inherit;font-size:22px!important;line-height:1!important;transition:background .15s,color .15s}',
    '.trl-arrow:hover{background:var(--trl-text);color:var(--trl-card)}',
    '.trl button:focus-visible,.trl-slides:focus-visible{outline:3px solid #2b7de9;outline-offset:3px}',
    '.trl-nav{display:flex;justify-content:center;gap:12px;margin-top:24px}',
    '.trl-more{min-height:44px;padding:0 20px;margin-top:20px!important;border:1px solid currentColor;border-radius:var(--trl-radius);background:transparent;color:inherit}',
    '.trl-split{display:grid;grid-template-columns:260px minmax(0,1fr);gap:56px;align-items:start}',
    '.trl-average{font-size:56px;line-height:1;font-weight:700;margin-bottom:10px}',
    '.trl-summary .trl-meta{margin:6px 0 14px}',
    '.trl-bar{display:grid;grid-template-columns:32px 1fr 24px;gap:10px;align-items:center;font-size:13px;margin-top:8px}',
    '.trl-bar span:last-child{text-align:right}',
    '.trl-track{height:7px;border-radius:4px;background:var(--trl-line);overflow:hidden}',
    '.trl-track span{display:block;height:100%;background:var(--trl-text)}',
    '.trl-row{padding:20px 0;border-bottom:1px solid var(--trl-line)}',
    '.trl-row:first-child{padding-top:0}',
    '.trl-row-top{display:flex;justify-content:space-between;align-items:center;gap:16px}',
    '.trl-row-top .trl-meta{margin:0}',
    '.trl-slides{display:flex;gap:20px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px}',
    '.trl-slides::-webkit-scrollbar{display:none}',
    '.trl-slides .trl-card{flex:0 0 calc((100% - 20px*(var(--trl-cols) - 1))/var(--trl-cols));scroll-snap-align:start}',
    '.trl-single{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:32px;align-items:center;text-align:center;min-height:200px}',
    '.trl-single-body{touch-action:pan-y}',
    '.trl .trl-quote{font-size:clamp(20px,2.4vw,27px);line-height:1.38;font-weight:500;font-style:normal;max-width:700px;margin:16px auto 0;color:inherit}',
    '.trl-stage{position:relative;height:270px;perspective:1100px;overflow:hidden;touch-action:pan-y}',
    '.trl-stage .trl-card{position:absolute;left:50%;top:10px;width:min(340px,76%);margin-left:calc(min(340px,76%)/-2);height:246px;overflow:hidden;cursor:pointer;transition:transform .35s,opacity .35s}',
    '.trl-stage .trl-text{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}',
    '.trl-hero{background:var(--trl-hero) center/cover;color:#fff;border-radius:var(--trl-radius);padding:72px 32px 48px;text-align:center;touch-action:pan-y}',
    '.trl-hero .trl-meta,.trl-hero .trl-verified{color:#fff}',
    '.trl-hero .trl-stars{color:rgba(255,255,255,.4)}',
    '.trl-hero .trl-arrow:hover{background:#fff;color:#111}',
    '.trl .trl-highlight{border-top:2px solid var(--trl-text);padding-top:18px}',
    '.trl .trl-highlight blockquote{font-size:20px;line-height:1.35;font-weight:600;font-style:normal;margin-top:10px;color:inherit}',
    '.trl-photo{position:relative;aspect-ratio:1;border-radius:var(--trl-radius);overflow:hidden;background:var(--trl-line)}',
    '.trl-photo img{width:100%;height:100%;object-fit:cover;display:block}',
    '.trl-photo figcaption{position:absolute;inset:auto 0 0;padding:32px 14px 12px;background:linear-gradient(transparent,rgba(0,0,0,.75));color:#fff;font-size:14px;display:grid;gap:4px;text-align:left}',
    '.trl-photo .trl-stars{color:rgba(255,255,255,.45)}',
    '.trl--floating{padding:0;max-width:none}',
    '.trl-popup{position:fixed;z-index:2147483000;bottom:24px;width:min(320px,calc(100vw - 32px));background:var(--trl-card);color:var(--trl-text);border:1px solid var(--trl-line);border-radius:var(--trl-radius);padding:18px 52px 16px 18px;box-shadow:0 8px 24px rgba(0,0,0,.14);animation:trl-in .3s backwards;text-align:left}',
    '.trl--left .trl-popup{left:16px}.trl--right .trl-popup{right:16px}',
    '.trl-popup .trl-text{margin-top:8px}',
    '.trl-popup .trl-meta{margin-top:4px}',
    '.trl-close{position:absolute;top:4px;right:4px;width:44px;height:44px;padding:0;border:0;background:transparent;color:inherit;font-size:24px!important;line-height:1!important}',
    '@keyframes trl-in{from{transform:translateY(16px);opacity:0;visibility:hidden}}',
    '.trl-tab{position:fixed;z-index:2147483000;top:50%;writing-mode:vertical-rl;min-width:44px;padding:18px 10px;border:0;background:var(--trl-text);color:var(--trl-card)}',
    '.trl--right .trl-tab{right:0;border-radius:var(--trl-radius) 0 0 var(--trl-radius);transform:translateY(-50%)}',
    '.trl--left .trl-tab{left:0;border-radius:var(--trl-radius) 0 0 var(--trl-radius);transform:translateY(-50%) rotate(180deg)}',
    '.trl-drawer{position:fixed;inset:0;height:100vh;height:100dvh;max-height:none;width:min(440px,100vw);max-width:none;margin:0;border:0;padding:56px 28px 28px;background:var(--trl-card);color:var(--trl-text);overflow-y:auto;z-index:2147483001;text-align:left}',
    '.trl--right .trl-drawer{left:auto}.trl--left .trl-drawer{right:auto}',
    '.trl-drawer::backdrop{background:rgba(0,0,0,.45)}',
    '.trl-drawer .trl-list{margin-top:32px}',
    '.trl-note{padding:20px!important;border:1px dashed var(--trl-muted);font-size:14px}',
    /* Quote cards slider: eyebrow + big heading, cards with avatar initial. */
    '.trl .trl-qc-eyebrow{font-size:12px;line-height:1.4;font-weight:800;letter-spacing:.32em;text-transform:uppercase;color:var(--trl-heading);margin-bottom:14px}',
    '.trl .trl-qc-heading{font-family:var(--font-heading-family,var(--font-heading--family,inherit));font-size:clamp(30px,4.6vw,54px);line-height:1;font-weight:900;text-transform:uppercase;letter-spacing:-.01em;color:var(--trl-heading);margin-bottom:40px;overflow-wrap:anywhere}',
    '.trl-qc-row{position:relative}',
    '.trl-qc .trl-slides{gap:24px}',
    '.trl-qc .trl-slides .trl-qc-card{flex:0 0 calc((100% - 24px*(var(--trl-cols) - 1))/var(--trl-cols));scroll-snap-align:start}',
    '.trl-qc-card{display:flex;flex-direction:column;background:var(--trl-card);border:1px solid var(--trl-line);border-radius:var(--trl-radius);padding:32px 28px 28px;text-align:left;min-height:260px}',
    '.trl-qc-card .trl-stars{font-size:15px;letter-spacing:3px}',
    '.trl .trl-qc-text{font-size:17px;line-height:1.6;margin:22px 0 28px;color:var(--trl-text);overflow-wrap:anywhere}',
    '.trl-qc-foot{display:flex;align-items:center;gap:14px;margin-top:auto}',
    '.trl-qc-avatar{flex:none;width:42px;height:42px;border-radius:50%;background:var(--trl-accent);color:var(--trl-card);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px}',
    '.trl-qc-name{display:block;font-family:var(--font-heading-family,var(--font-heading--family,inherit));font-weight:800;font-size:14px;letter-spacing:.04em;text-transform:uppercase;color:var(--trl-heading)}',
    '.trl-qc-sub{display:block;font-size:13px;letter-spacing:.04em;color:var(--trl-muted);margin-top:3px}',
    '.trl-qc .trl-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:1;width:46px;height:46px;border:1px solid var(--trl-line);background:var(--trl-card);color:var(--trl-text);box-shadow:0 2px 10px rgba(0,0,0,.08)}',
    '.trl-qc .trl-arrow:hover{background:var(--trl-text);color:var(--trl-card)}',
    '.trl-qc .trl-qc-prev{left:-23px}.trl-qc .trl-qc-next{right:-23px}',
    '@media (max-width:749px){',
    '.trl-grid,.trl-highlights{grid-template-columns:1fr}',
    '.trl-photos{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
    '.trl-slides .trl-card,.trl-qc .trl-slides .trl-qc-card{flex-basis:86%}',
    '.trl-qc .trl-qc-prev{left:4px}.trl-qc .trl-qc-next{right:4px}',
    '.trl-split{grid-template-columns:1fr;gap:32px}',
    '.trl-single{gap:10px}',
    '.trl-hero{padding:48px 20px 32px}',
    '}',
    '@media (prefers-reduced-motion:reduce){.trl *{transition:none!important;animation:none!important}}'
  ].join('\n');

  function ensureCss(doc) {
    if (doc.getElementById('trl-css')) return;
    var st = doc.createElement('style');
    st.id = 'trl-css';
    st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function reducedMotion() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function stars(rating) {
    var n = Math.max(0, Math.min(5, Number(rating) || 0));
    var s = el('span', 'trl-stars');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', n.toFixed(n % 1 ? 1 : 0) + ' / 5');
    s.style.setProperty('--fill', (n / 5) * 100 + '%');
    return s;
  }
  function button(cls, label, symbol, onClick) {
    var b = el('button', cls, symbol);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }
  function firstSentence(text) {
    var m = String(text || '').match(/^[\s\S]*?[.!?](?=\s|$)/);
    return m ? m[0] : String(text || '');
  }

  function formatDate(value, locale) {
    var d = new Date(value);
    if (!value || isNaN(d)) return '';
    try { return d.toLocaleDateString(locale || document.documentElement.lang || undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return d.toLocaleDateString(); }
  }

  function meta(r, o) {
    var bits = [];
    if (o.showName && r.name) bits.push(r.name);
    if (o.showDate && r.date) bits.push(formatDate(r.date, o.locale));
    var m = el('div', 'trl-meta', bits.filter(Boolean).join(' · '));
    if (o.showVerified && r.verified) add(m, el('span', 'trl-verified', o.t.verified));
    return m;
  }
  // Quote cards slider: own eyebrow + heading (so the admin preview and the
  // store look the same), quote cards with the reviewer's initial, side arrows.
  function quoteCard(r, o) {
    var name = String(r.name || '').trim();
    var sub = o.showVerified && r.verified ? o.t.verifiedBuyer : (o.showDate && r.date ? formatDate(r.date, o.locale) : '');
    var who = add(el('div'), o.showName && name && el('strong', 'trl-qc-name', name), sub && el('span', 'trl-qc-sub', sub));
    var avatar = el('span', 'trl-qc-avatar', (name || '?').charAt(0).toUpperCase());
    avatar.setAttribute('aria-hidden', 'true');
    return add(el('article', 'trl-qc-card'), stars(r.rating), r.title && el('h3', 'trl-title', r.title),
      el('p', 'trl-qc-text', '\u201C' + r.text + '\u201D'), add(el('div', 'trl-qc-foot'), avatar, who));
  }

  function card(r, o) {
    return add(el('article', 'trl-card'), stars(r.rating), r.title && el('h3', 'trl-title', r.title), el('p', 'trl-text', r.text), meta(r, o));
  }

  // total / average / per-star counts come from the server when it sends them
  // (they cover every review, not only the ones shown); else from the list.
  function summary(o) {
    var box = el('div', 'trl-summary');
    var all = o.all;
    var dist = o.distribution;
    var counts = {};
    for (var s = 1; s <= 5; s++) {
      counts[s] = dist && dist[s] != null ? Number(dist[s]) || 0 : all.filter(function (r) { return Math.round(r.rating) === s; }).length;
    }
    var total = o.total || all.length;
    var avg = o.average || (all.length ? all.reduce(function (a, r) { return a + r.rating; }, 0) / all.length : 0);
    var countTotal = counts[1] + counts[2] + counts[3] + counts[4] + counts[5];
    add(box, el('div', 'trl-average', avg.toFixed(1)), stars(avg), el('div', 'trl-meta', o.t.count.replace('[n]', total)));
    for (s = 5; s > 0; s--) {
      var row = el('div', 'trl-bar');
      var track = el('span', 'trl-track');
      var fill = el('span');
      fill.style.width = (countTotal ? (counts[s] / countTotal) * 100 : 0) + '%';
      add(box, add(row, el('span', '', s + ' ★'), add(track, fill), el('span', '', counts[s])));
    }
    return box;
  }

  function list(reviews, o) {
    var box = el('div', 'trl-list');
    var noDate = {};
    for (var k in o) noDate[k] = o[k];
    noDate.showDate = false;
    var items = reviews.map(function (r) {
      var top = add(el('div', 'trl-row-top'), stars(r.rating), o.showDate && r.date && el('span', 'trl-meta', formatDate(r.date, o.locale)));
      return add(el('article', 'trl-row'), top, r.title && el('h3', 'trl-title', r.title), el('p', 'trl-text', r.text), meta(r, noDate));
    });
    var shown = 0;
    var more = el('button', 'trl-more', o.t.more);
    more.type = 'button';
    function next() {
      items.slice(shown, shown + o.perPage).forEach(function (i) { box.insertBefore(i, more); });
      shown += o.perPage;
      if (shown >= items.length && more.parentNode) more.parentNode.removeChild(more);
    }
    add(box, more);
    more.addEventListener('click', next);
    next();
    return box;
  }

  function pager(length, o, draw) {
    var i = 0;
    function go(step) { i = (i + step + length) % length; draw(i); }
    return {
      prev: button('trl-arrow', o.t.prev, '‹', function () { go(-1); }),
      next: button('trl-arrow', o.t.next, '›', function () { go(1); }),
      set: function (n) { i = n; draw(i); },
      go: go
    };
  }
  function swipe(node, go) {
    var x = null;
    node.addEventListener('pointerdown', function (e) { x = e.clientX; });
    node.addEventListener('pointerup', function (e) {
      if (x !== null && Math.abs(e.clientX - x) > 40) go(e.clientX < x ? 1 : -1);
      x = null;
    });
  }

  var layouts = {
    list: function (reviews, o) { return list(reviews, o); },

    summary_list: function (reviews, o) {
      return add(el('div', 'trl-split'), summary(o), list(reviews, o));
    },

    grid: function (reviews, o) {
      var g = el('div', 'trl-grid');
      reviews.forEach(function (r) { add(g, card(r, o)); });
      return g;
    },

    slider: function (reviews, o) {
      var wrap = el('div', 'trl-slider');
      var track = el('div', 'trl-slides');
      track.tabIndex = 0;
      track.setAttribute('role', 'region');
      track.setAttribute('aria-label', o.t.region);
      reviews.forEach(function (r) { add(track, card(r, o)); });
      function move(d) {
        var step = track.firstChild.getBoundingClientRect().width + 20;
        if (track.scrollBy) track.scrollBy({ left: d * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
        else track.scrollLeft += d * step;
      }
      var nav = add(el('div', 'trl-nav'),
        button('trl-arrow', o.t.prev, '‹', function () { move(-1); }),
        button('trl-arrow', o.t.next, '›', function () { move(1); }));
      return add(wrap, track, nav);
    },

    quote_cards: function (reviews, o) {
      var wrap = el('div', 'trl-qc');
      if (o.subheading) add(wrap, el('p', 'trl-qc-eyebrow', o.subheading));
      if (o.heading) add(wrap, el('h2', 'trl-qc-heading', o.heading));
      var track = el('div', 'trl-slides');
      track.tabIndex = 0;
      track.setAttribute('role', 'region');
      track.setAttribute('aria-label', o.heading || o.t.region);
      reviews.forEach(function (r) { add(track, quoteCard(r, o)); });
      function move(d) {
        var step = track.firstChild.getBoundingClientRect().width + 24;
        if (track.scrollBy) track.scrollBy({ left: d * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
        else track.scrollLeft += d * step;
      }
      var row = add(el('div', 'trl-qc-row'), track);
      if (reviews.length > 1) {
        add(row, button('trl-arrow trl-qc-prev', o.t.prev, '\u2039', function () { move(-1); }),
          button('trl-arrow trl-qc-next', o.t.next, '\u203A', function () { move(1); }));
      }
      return add(wrap, row);
    },

    single: function (reviews, o) {
      var wrap = el('div', 'trl-single');
      var body = el('div', 'trl-single-body');
      body.setAttribute('aria-live', 'polite');
      var p = pager(reviews.length, o, function (i) {
        var r = reviews[i];
        clear(body);
        add(body, stars(r.rating), el('blockquote', 'trl-quote', r.text), meta(r, o), reviews.length > 1 && el('div', 'trl-meta', (i + 1) + ' / ' + reviews.length));
      });
      swipe(body, p.go);
      p.set(0);
      return reviews.length > 1 ? add(wrap, p.prev, body, p.next) : add(wrap, el('span'), body, el('span'));
    },

    cards_3d: function (reviews, o) {
      if (reviews.length < 3) return layouts.single(reviews, o);
      var wrap = el('div');
      var stage = el('div', 'trl-stage');
      var p;
      var cards = reviews.map(function (r, i) {
        var c = card(r, o);
        c.addEventListener('click', function () { p.set(i); });
        add(stage, c);
        return c;
      });
      var n = cards.length;
      p = pager(n, o, function (active) {
        cards.forEach(function (c, i) {
          var d = (i - active + n) % n;
          if (d > n / 2) d -= n;
          var a = Math.abs(d);
          c.style.transform = 'translateX(' + d * 62 + '%) scale(' + (1 - Math.min(a, 2) * 0.14) + ') rotateY(' + -d * 22 + 'deg)';
          c.style.zIndex = 10 - a;
          c.style.opacity = a > 2 ? 0 : a > 1 ? 0.45 : 1;
          c.style.visibility = a > 2 ? 'hidden' : 'visible';
          c.setAttribute('aria-hidden', a ? 'true' : 'false');
        });
      });
      swipe(stage, p.go);
      p.set(0);
      return add(wrap, stage, add(el('div', 'trl-nav'), p.prev, p.next));
    },

    big_quote: function (reviews, o) {
      var wrap = el('div', 'trl-hero');
      var body = el('div', 'trl-hero-body');
      body.setAttribute('aria-live', 'polite');
      var p = pager(reviews.length, o, function (i) {
        var r = reviews[i];
        wrap.style.backgroundImage = r.photo ? 'linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.55)),url("' + encodeURI(r.photo) + '")' : '';
        clear(body);
        add(body, stars(r.rating), el('blockquote', 'trl-quote', r.text), meta(r, o));
      });
      swipe(wrap, p.go);
      p.set(0);
      return add(wrap, body, reviews.length > 1 && add(el('div', 'trl-nav'), p.prev, p.next));
    },

    highlights: function (reviews, o) {
      var g = el('div', 'trl-highlights');
      reviews.forEach(function (r) {
        var short = r.title || firstSentence(r.text);
        add(g, add(el('figure', 'trl-highlight'), stars(r.rating), el('blockquote', '', short), o.showName && r.name && el('figcaption', 'trl-meta', r.name)));
      });
      return g;
    },

    photos: function (reviews, o) {
      var withPhoto = reviews.filter(function (r) { return r.photo; });
      if (!withPhoto.length) return null;
      var g = el('div', 'trl-photos');
      withPhoto.forEach(function (r) {
        var img = el('img');
        img.src = r.photo;
        img.alt = r.title || (o.t.photoBy + (r.name ? ' ' + r.name : ''));
        img.loading = 'lazy';
        img.decoding = 'async';
        var cap = add(el('figcaption'), stars(r.rating), el('span', '', r.title || firstSentence(r.text)), o.showName && r.name && el('span', '', r.name));
        add(g, add(el('figure', 'trl-photo'), img, cap));
      });
      return g;
    },

    popup: function (reviews, o, root) {
      var i = 0, box = el('aside', 'trl-popup');
      box.setAttribute('aria-label', o.t.region);
      var key = 'trl-popup-closed-' + (o.id || '');
      function closed() { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
      if (!o.editor && closed()) return null;
      var close = button('trl-close', o.t.close, '×', function () {
        try { sessionStorage.setItem(key, '1'); } catch (e) {}
        clearInterval(root._trlTimer);
        if (box.parentNode) box.parentNode.removeChild(box);
      });
      var body = el('div');
      function draw() {
        var r = reviews[i++ % reviews.length];
        clear(body);
        add(body, stars(r.rating), el('p', 'trl-text', r.title || r.text), meta(r, o));
      }
      draw();
      add(box, close, body);
      box.style.animationDelay = (o.editor ? 0 : o.delay) + 's';
      if (reviews.length > 1 && !reducedMotion()) root._trlTimer = setInterval(draw, 9000);
      return box;
    },

    side_tab: function (reviews, o) {
      var wrap = el('div');
      var label = o.heading || o.t.region;
      var dialog = el('dialog', 'trl-drawer');
      dialog.setAttribute('aria-label', label);
      function open() {
        if (dialog.showModal) dialog.showModal();
        else dialog.setAttribute('open', '');
      }
      function shut() {
        if (dialog.close) dialog.close();
        else dialog.removeAttribute('open');
      }
      var tab = button('trl-tab', label, '★ ' + label, open);
      dialog.addEventListener('click', function (e) { if (e.target === dialog) shut(); });
      add(dialog, button('trl-close', o.t.close, '×', shut), summary(o), list(reviews, o));
      return add(wrap, tab, dialog);
    }
  };

  var FLOATING = { popup: 1, side_tab: 1 };

  /* mount(out, opts): draws opts.layout into out. Returns true when something
     was drawn (false: no reviews, or the pop-up was closed this visit).
     opts: layout, reviews (normalized: rating, title, text, name, date, photo,
     verified), total, average, distribution, colors {star, starOff, text, muted,
     card, line, verified, hero, heading, accent}, radius, cols, showName, showDate, showVerified,
     perPage, max, minRating, delay (seconds), side ('left'|'right'), heading, subheading, editor, id,
     locale, t {prev, next, close, more, verified, verifiedBuyer, count, region}. */
  function mount(out, opts) {
    ensureCss(out.ownerDocument || document);
    var root = out._trlRoot;
    if (root) { clearInterval(root._trlTimer); }
    clear(out);
    var draw = layouts[opts.layout];
    if (!draw) {
      if (window.console) console.error('Trust Reviews: unknown layout "' + opts.layout + '"');
      return false;
    }
    root = el('div', 'trl' + (FLOATING[opts.layout] ? ' trl--floating trl--' + (opts.side === 'left' ? 'left' : 'right') : ''));
    out._trlRoot = root;
    var c = opts.colors || {};
    var vars = {
      '--trl-star': c.star || '#E08A00', '--trl-star-off': c.starOff || '#D4D4D4',
      '--trl-text': c.text || '#111111', '--trl-muted': c.muted || '#5C5C5C',
      '--trl-card': c.card || '#FFFFFF', '--trl-line': c.line || '#DDDDDD',
      '--trl-verified': c.verified || '#0B6B3A', '--trl-hero': c.hero || '#22344A',
      '--trl-heading': c.heading || c.text || '#111111', '--trl-accent': c.accent || c.text || '#111111',
      '--trl-radius': (opts.radius != null ? opts.radius : 12) + 'px',
      '--trl-cols': Math.max(1, Math.min(6, Number(opts.cols) || 3))
    };
    for (var v in vars) root.style.setProperty(v, vars[v]);
    var t = opts.t || {};
    var o = {
      all: opts.reviews || [], total: Number(opts.total) || 0, average: Number(opts.average) || 0,
      distribution: opts.distribution || null, heading: opts.heading || '', subheading: opts.subheading || '', editor: !!opts.editor,
      id: opts.id || '', locale: opts.locale || '',
      showName: opts.showName !== false, showDate: opts.showDate !== false, showVerified: opts.showVerified !== false,
      perPage: Number(opts.perPage) || 5, delay: Number(opts.delay) || 0,
      t: {
        prev: t.prev || 'Previous review', next: t.next || 'Next review', close: t.close || 'Close',
        more: t.more || 'Show more', verified: t.verified || 'Verified', count: t.count || '[n] reviews',
        verifiedBuyer: t.verifiedBuyer || t.verified || 'Verified Buyer',
        region: t.region || 'Customer reviews', photoBy: t.photoBy || 'Customer photo'
      }
    };
    // o.all keeps every review for the summary; only the list is filtered.
    o.all = o.all.filter(function (r) { return r.rating && (r.text || r.title); });
    var minRating = Math.max(1, Math.min(5, Number(opts.minRating) || 1));
    var picked = o.all.filter(function (r) { return r.rating >= minRating; });
    if (Number(opts.max) > 0) picked = picked.slice(0, Number(opts.max));
    var node = picked.length ? draw(picked, o, root) : null;
    if (!node) return false;
    root.appendChild(node);
    out.appendChild(root);
    return true;
  }

  document.addEventListener('shopify:section:unload', function (e) {
    var roots = e.target.querySelectorAll ? e.target.querySelectorAll('.trl') : [];
    for (var i = 0; i < roots.length; i++) clearInterval(roots[i]._trlTimer);
  });

  window.TrustLayouts = { mount: mount, layouts: Object.keys(layouts), floating: FLOATING };
})();
