/* Trust Reviews card designs for the page builder (My Custom Design).
   One file for both places: the storefront loads it before custom-template.js,
   and the admin builder imports the same text so the editor shows exactly
   what shoppers see. Exposes window.TrCards. */
(function (root) {
  'use strict';

  var STYLES = [
    { value: 'classic', label: 'Classic' },
    { value: 'elevated', label: 'Floating shadow' },
    { value: 'minimal', label: 'Minimal lines' },
    { value: 'accent', label: 'Accent bar' },
    { value: 'tinted', label: 'Soft colour' },
    { value: 'dark', label: 'Dark' },
    { value: 'centered', label: 'Centred' },
    { value: 'quote', label: 'Big quote' },
    { value: 'bubble', label: 'Speech bubble' },
    { value: 'photo', label: 'Photo first' },
    { value: 'outline', label: 'Bold outline' },
    { value: 'gradient', label: 'Gradient edge' },
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeColor(c, d) { return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(String(c || '')) ? c : d; }
  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  function stars(n, color) {
    var h = '';
    for (var i = 1; i <= 5; i++) h += '<span style="color:' + (i <= Math.round(n) ? color : '#d4d4d4') + '">&#9733;</span>';
    return '<span class="trc-stars" aria-label="' + Math.round(n) + ' out of 5 stars">' + h + '</span>';
  }
  function fmt(d) {
    try { return d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; } catch (e) { return ''; }
  }
  function isImage(r) {
    if (!r.mediaUrl) return false;
    if (r.mediaType) return String(r.mediaType).indexOf('image') === 0;
    return !/\.(mp4|webm|mov)(\?|$)/i.test(r.mediaUrl);
  }

  // o: { style, star, accent, bg, border, radius, pad, text, avatar, date,
  //      verified, media, helpful, t }
  function card(r, o) {
    o = o || {};
    var t = o.t || {};
    var style = STYLES.some(function (s) { return s.value === o.style; }) ? o.style : 'classic';
    var accent = safeColor(o.accent, '#1a1a1a');
    var vars = '--trc-accent:' + accent +
      ';--trc-star:' + safeColor(o.star, '#E0A100') +
      ';--trc-bg:' + safeColor(o.bg, style === 'dark' ? '#141414' : '#ffffff') +
      ';--trc-border:' + safeColor(o.border, '#e4e4e4') +
      ';--trc-radius:' + num(o.radius, 14) + 'px' +
      ';--trc-pad:' + num(o.pad, 18) + 'px' +
      (o.text ? ';--trc-text:' + safeColor(o.text, '#333') : '');
    var name = esc(r.customer || t.anonymous || 'Customer');
    var initial = esc(String(r.customer || 'A').trim().charAt(0).toUpperCase() || 'A');
    var date = o.date !== false ? fmt(r.createdAt) : '';
    var verified = o.verified !== false && r.isVerified ? '<span class="trc-verified">&#10003; ' + esc(t.verified || 'Verified') + '</span>' : '';
    var media = o.media !== false && isImage(r) ? '<img class="trc-media" src="' + esc(r.mediaUrl) + '" alt="" loading="lazy">' : '';
    var reply = r.reply ? '<div class="trc-reply"><strong>' + esc(t.storeReply || 'Store reply') + '</strong> ' + esc(r.reply) + '</div>' : '';
    var helpful = o.helpful
      ? '<div class="trc-helpful"><span>' + esc(t.helpfulQuestion || 'Helpful?') + '</span>' +
        '<button type="button" class="ct-helpful-btn ct-helpful-up" data-id="' + esc(r.id) + '" aria-label="' + esc(t.helpful || 'Helpful') + '">&#128077; <span class="ct-helpful-count">' + num(r.likes, 0) + '</span></button>' +
        '<button type="button" class="ct-helpful-btn ct-helpful-down" data-id="' + esc(r.id) + '" aria-label="' + esc(t.notHelpful || 'Not helpful') + '">&#128078; <span class="ct-helpful-count">' + num(r.dislikes, 0) + '</span></button></div>'
      : '';
    var head = '<div class="trc-head">' +
      (o.avatar !== false ? '<span class="trc-avatar" aria-hidden="true">' + initial + '</span>' : '') +
      '<div class="trc-who"><div class="trc-name">' + name + '</div>' + (verified ? '<div>' + verified + '</div>' : '') + '</div>' +
      '</div>';
    return '<div class="trc tr-card trc--' + style + (media ? ' trc--has-media' : '') + '" style="' + vars + '">' +
      (style === 'photo' ? media : '') +
      '<div class="trc-body">' +
        head +
        stars(r.rating || 5, 'var(--trc-star)') +
        (r.title ? '<div class="trc-title">' + esc(r.title) + '</div>' : '') +
        '<p class="trc-text">' + esc(r.comment || '') + '</p>' +
        (style === 'photo' ? '' : media) +
        reply +
        (date ? '<div class="trc-date">' + esc(date) + '</div>' : '') +
        helpful +
      '</div>' +
    '</div>';
  }

  var CSS = [
    '.trc{position:relative;height:100%;box-sizing:border-box;background:var(--trc-bg);border:1px solid var(--trc-border);border-radius:var(--trc-radius);color:var(--trc-text,#333);font-size:14px;line-height:1.55;overflow:hidden;transition:transform .2s ease,box-shadow .2s ease;text-align:left;word-break:break-word}',
    '.trc *{box-sizing:border-box}',
    '.trc-body{padding:var(--trc-pad);display:flex;flex-direction:column;height:100%}',
    '.trc-head{display:flex;align-items:center;gap:10px;margin-bottom:10px}',
    '.trc-avatar{width:34px;height:34px;border-radius:50%;background:var(--trc-accent);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;flex-shrink:0}',
    '.trc-who{min-width:0}',
    '.trc-name{font-weight:700;font-size:13.5px;color:var(--trc-text,#1a1a1a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.trc-verified{font-size:11px;font-weight:600;color:#107837}',
    '.trc-stars{display:inline-flex;gap:1px;font-size:15px;line-height:1;margin-bottom:8px}',
    '.trc-title{font-weight:700;font-size:14.5px;color:var(--trc-text,#1a1a1a);margin-bottom:4px}',
    '.trc-text{margin:0;flex:1}',
    '.trc-media{display:block;width:100%;max-height:220px;object-fit:cover;border-radius:calc(var(--trc-radius) * .6);margin-top:12px}',
    '.trc-reply{margin-top:12px;padding:8px 12px;border-left:3px solid var(--trc-accent);background:rgba(0,0,0,.03);border-radius:0 8px 8px 0;font-size:13px}',
    '.trc-date{font-size:11.5px;opacity:.65;margin-top:12px}',
    '.trc-helpful{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;opacity:.85}',
    '.trc-helpful button{background:none;border:1px solid var(--trc-border);border-radius:6px;padding:3px 8px;font:inherit;font-size:12px;cursor:pointer;color:inherit}',
    /* Floating shadow */
    '.trc--elevated{border-color:transparent;box-shadow:0 10px 30px rgba(17,17,17,.09)}',
    '.trc--elevated:hover{transform:translateY(-4px);box-shadow:0 18px 40px rgba(17,17,17,.14)}',
    /* Minimal lines */
    '.trc--minimal{background:transparent;border:none;border-bottom:1px solid var(--trc-border);border-radius:0}',
    '.trc--minimal .trc-body{padding-left:0;padding-right:0}',
    '.trc--minimal .trc-avatar{background:transparent;color:var(--trc-text,#1a1a1a);border:1.5px solid currentColor}',
    /* Accent bar */
    '.trc--accent{border-left:5px solid var(--trc-accent);border-radius:calc(var(--trc-radius) * .5)}',
    /* Soft colour */
    '.trc--tinted{border-color:transparent;background:color-mix(in srgb,var(--trc-accent) 8%,#fff)}',
    '.trc--tinted .trc-avatar{background:#fff;color:var(--trc-accent)}',
    /* Dark */
    '.trc--dark{--trc-text:#f3f3f3;border-color:#2a2a2a;color:#d9d9d9}',
    '.trc--dark .trc-avatar{background:#fff;color:#141414}',
    '.trc--dark .trc-verified{color:#7ee2a8}',
    '.trc--dark .trc-reply{background:rgba(255,255,255,.06)}',
    /* Centred */
    '.trc--centered .trc-body{align-items:center;text-align:center}',
    '.trc--centered .trc-head{flex-direction:column;gap:6px;order:3;margin:12px 0 0}',
    '.trc--centered .trc-avatar{width:44px;height:44px;font-size:16px}',
    '.trc--centered .trc-stars{order:0;font-size:18px}',
    '.trc--centered .trc-title{order:1}',
    '.trc--centered .trc-text{order:2;flex:none}',
    '.trc--centered .trc-media,.trc--centered .trc-reply{order:4}',
    '.trc--centered .trc-date,.trc--centered .trc-helpful{order:5;justify-content:center}',
    /* Big quote */
    '.trc--quote{border-color:transparent;background:var(--trc-bg)}',
    '.trc--quote .trc-body::before{content:"\\201C";font-family:Georgia,serif;font-size:64px;line-height:.8;color:var(--trc-accent);opacity:.9;margin-bottom:4px}',
    '.trc--quote .trc-text{font-family:Georgia,"Times New Roman",serif;font-size:17px;font-style:italic;line-height:1.6;color:var(--trc-text,#1a1a1a);order:1}',
    '.trc--quote .trc-title{order:0}',
    '.trc--quote .trc-stars{order:2;margin:14px 0 6px}',
    '.trc--quote .trc-head{order:3;margin:0;padding-top:12px;border-top:1px solid var(--trc-border)}',
    '.trc--quote .trc-media,.trc--quote .trc-reply,.trc--quote .trc-date,.trc--quote .trc-helpful{order:4}',
    /* Speech bubble */
    '.trc--bubble{background:transparent;border:none;border-radius:0;overflow:visible}',
    '.trc--bubble .trc-body{padding:0}',
    '.trc--bubble .trc-stars{order:0;margin:0 0 8px}',
    '.trc--bubble .trc-title,.trc--bubble .trc-text,.trc--bubble .trc-media,.trc--bubble .trc-reply{background:var(--trc-bg);border-left:1px solid var(--trc-border);border-right:1px solid var(--trc-border);padding:0 var(--trc-pad);margin:0;border-radius:0}',
    '.trc--bubble .trc-title{order:1;border-top:1px solid var(--trc-border);border-radius:var(--trc-radius) var(--trc-radius) 0 0;padding-top:var(--trc-pad)}',
    '.trc--bubble .trc-text{order:2;padding-bottom:var(--trc-pad);border-bottom:1px solid var(--trc-border);border-radius:0 0 var(--trc-radius) var(--trc-radius);position:relative;flex:none}',
    '.trc--bubble:not(:has(.trc-title)) .trc-text{border-top:1px solid var(--trc-border);border-radius:var(--trc-radius);padding-top:var(--trc-pad)}',
    '.trc--bubble .trc-text::after{content:"";position:absolute;left:22px;bottom:-8px;width:14px;height:14px;background:var(--trc-bg);border-right:1px solid var(--trc-border);border-bottom:1px solid var(--trc-border);transform:rotate(45deg)}',
    '.trc--bubble .trc-media{order:2;padding-bottom:var(--trc-pad)}',
    '.trc--bubble .trc-head{order:3;margin:16px 0 0 10px}',
    '.trc--bubble .trc-date,.trc--bubble .trc-helpful{order:4;margin-left:10px}',
    /* Photo first */
    '.trc--photo{border-color:transparent;box-shadow:0 6px 22px rgba(17,17,17,.08)}',
    '.trc--photo>.trc-media{margin:0;border-radius:0;height:200px;max-height:none}',
    '.trc--photo:not(.trc--has-media) .trc-body{border-top:5px solid var(--trc-accent)}',
    /* Bold outline */
    '.trc--outline{border:2px solid var(--trc-text,#1a1a1a);border-radius:0;box-shadow:5px 5px 0 var(--trc-accent)}',
    '.trc--outline .trc-avatar{border-radius:0}',
    '.trc--outline .trc-name{text-transform:uppercase;letter-spacing:.04em}',
    /* Gradient edge */
    '.trc--gradient{border:2px solid transparent;background:linear-gradient(var(--trc-bg),var(--trc-bg)) padding-box,linear-gradient(135deg,var(--trc-accent),color-mix(in srgb,var(--trc-accent) 25%,#ffd36e)) border-box}',
  ].join('\n');

  // Adds the card CSS to the page once.
  function ensureCss(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || doc.getElementById('trc-css')) return;
    var el = doc.createElement('style');
    el.id = 'trc-css';
    el.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(el);
  }

  root.TrCards = { STYLES: STYLES, card: card, css: CSS, ensureCss: ensureCss };
})(typeof window !== 'undefined' ? window : this);
