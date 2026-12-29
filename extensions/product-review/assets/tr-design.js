/* Trust Reviews: page builder design helpers.
 *
 * Shared by the storefront renderer (custom-template.js) and the admin page
 * builder, which loads this same file, so a design looks the same in both.
 *   - Screen sizes: a block's settings.responsive = { tablet: {...}, mobile: {...} }
 *     holds only what was changed for that size. Tablet follows desktop and
 *     mobile follows tablet until they are changed.
 *   - On hover: settings.hover = { bgColor, color, borderColor, shadow, lift, scale, opacity, duration }.
 *   - CSS: settings.customCss (one block) and the design's own CSS, both kept
 *     inside the widget so they never change the rest of the page.
 * Sets window.TrDesign.
 */
(function (root) {
  'use strict';
  var TABLET = 990;
  var MOBILE = 750;
  var SHADOWS = { soft: '0 2px 8px rgba(0,0,0,.08)', medium: '0 4px 16px rgba(0,0,0,.12)', strong: '0 8px 32px rgba(0,0,0,.18)' };
  // What "on hover" changes for each block: its cards, its buttons or the block box.
  var HOVER_TARGET = {
    review_list: ' .tr-card', slider: ' .tr-card', button: ' .tr-btn', write_review: ' .tr-btn',
    button_group: ' .tr-btn', popup: ' .tr-btn', filter: ' .tr-chip', photo_grid: ' img'
  };

  function deviceFor(width) { return width < MOBILE ? 'mobile' : width < TABLET ? 'tablet' : 'desktop'; }

  function effective(st, device) {
    st = st || {};
    var r = st.responsive;
    if (!r || !device || device === 'desktop') return st;
    var out = {}, k;
    for (k in st) out[k] = st[k];
    if (r.tablet) for (k in r.tablet) out[k] = r.tablet[k];
    if (device === 'mobile' && r.mobile) for (k in r.mobile) out[k] = r.mobile[k];
    return out;
  }

  function mapBlocks(blocks, device) {
    return (blocks || []).map(function (b) {
      var c = {}, k;
      for (k in b) c[k] = b[k];
      c.settings = effective(b.settings, device);
      if (b.columns) c.columns = b.columns.map(function (col) { return mapBlocks(col, device); });
      return c;
    });
  }

  function hasResponsive(blocks) {
    return (blocks || []).some(function (b) {
      var r = b.settings && b.settings.responsive;
      if (r && ((r.tablet && Object.keys(r.tablet).length) || (r.mobile && Object.keys(r.mobile).length))) return true;
      return (b.columns || []).some(function (col) { return hasResponsive(col); });
    });
  }

  function matchBrace(css, open) {
    var depth = 0;
    for (var i = open; i < css.length; i++) {
      var ch = css.charAt(i);
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) return i; }
    }
    return css.length;
  }

  // Puts `scope` in front of every selector. `&` or :scope means the scope
  // itself; html, body and :root become the scope. Rules inside @media,
  // @supports, @container and @layer are scoped too. @keyframes, @font-face
  // and @property are kept; @import is dropped.
  function scopeCss(css, scope) {
    css = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(import|charset|namespace)[^;{]*;/gi, '');
    var out = '';
    var i = 0;
    while (i < css.length) {
      var open = css.indexOf('{', i);
      if (open < 0) break;
      var head = css.slice(i, open).replace(/^[\s;}]+/, '').trim();
      var close = matchBrace(css, open);
      var body = css.slice(open + 1, close);
      i = close + 1;
      if (!head) continue;
      if (head.charAt(0) === '@') {
        if (/^@(media|supports|container|layer)\b/i.test(head)) out += head + '{' + scopeCss(body, scope) + '}';
        else if (/^@(-webkit-)?keyframes\b|^@font-face\b|^@property\b/i.test(head)) out += head + '{' + body + '}';
        continue;
      }
      var sels = head.split(',').map(function (sel) {
        sel = sel.trim();
        if (!sel) return '';
        if (/&|:scope/.test(sel)) return sel.replace(/&|:scope/g, scope);
        if (/^(html|body|:root)$/i.test(sel)) return scope;
        return scope + ' ' + sel;
      }).filter(Boolean);
      if (sels.length) out += sels.join(',') + '{' + body + '}';
    }
    return out;
  }

  // A block's own CSS: plain declarations style the block; rules are kept
  // inside it (& = the block).
  function blockRules(css, sel) {
    css = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!css) return '';
    if (css.indexOf('{') < 0) return sel + '{' + css + '}';
    var first = css.indexOf('{');
    var lead = css.slice(0, first);
    var cut = lead.lastIndexOf(';');
    var decls = cut >= 0 ? lead.slice(0, cut + 1) : '';
    return (decls.trim() ? sel + '{' + decls + '}' : '') + scopeCss(css.slice(cut + 1), sel);
  }

  function clean(v) { return String(v == null ? '' : v).replace(/[;{}<>"\\]/g, '').trim(); }

  function hoverRules(type, h, sel) {
    if (!h) return '';
    var d = [];
    if (clean(h.bgColor)) d.push('background:' + clean(h.bgColor) + '!important');
    if (clean(h.color)) d.push('color:' + clean(h.color) + '!important');
    if (clean(h.borderColor)) d.push('border-color:' + clean(h.borderColor) + '!important');
    if (SHADOWS[h.shadow]) d.push('box-shadow:' + SHADOWS[h.shadow] + '!important');
    var tf = [];
    if (Number(h.lift)) tf.push('translateY(' + (-Number(h.lift)) + 'px)');
    if (Number(h.scale) && Number(h.scale) !== 100) tf.push('scale(' + (Number(h.scale) / 100) + ')');
    if (tf.length) d.push('transform:' + tf.join(' '));
    if (h.opacity !== undefined && h.opacity !== '' && Number(h.opacity) < 100) d.push('opacity:' + (Math.max(0, Number(h.opacity)) / 100));
    if (!d.length) return '';
    var t = sel + (HOVER_TARGET[type] || '');
    var ms = Math.max(0, Math.min(2000, Number(h.duration) || 200));
    return t + '{transition:background-color ' + ms + 'ms,color ' + ms + 'ms,border-color ' + ms + 'ms,box-shadow ' + ms + 'ms,transform ' + ms + 'ms,opacity ' + ms + 'ms}' +
      t + ':hover{' + d.join(';') + '}';
  }

  function blockSel(scope, id) { return scope + ' [data-tr-block="' + String(id || '').replace(/[^\w-]/g, '') + '"]'; }

  // Hover rules, each block's CSS and the design CSS, all inside `scope`.
  function buildCss(blocks, designCss, scope) {
    var out = '';
    (function walk(list) {
      (list || []).forEach(function (b) {
        if (!b || !b.id) return;
        var st = b.settings || {};
        var sel = blockSel(scope, b.id);
        out += hoverRules(b.type, st.hover, sel) + blockRules(st.customCss, sel);
        (b.columns || []).forEach(walk);
      });
    })(blocks);
    return out + scopeCss(designCss, scope);
  }

  // The design's JavaScript, given the widget element as `root`.
  function runJs(js, el, onError) {
    if (!js || !String(js).trim()) return;
    var report = onError || root.TrDesignOnError;
    try { new Function('root', js)(el); } // eslint-disable-line no-new-func
    catch (e) {
      if (report) report(e);
      else if (root.console) root.console.error('Trust Reviews design JavaScript:', e);
    }
  }

  root.TrDesign = {
    TABLET: TABLET, MOBILE: MOBILE, deviceFor: deviceFor, effective: effective, mapBlocks: mapBlocks,
    hasResponsive: hasResponsive, scopeCss: scopeCss, blockRules: blockRules, hoverRules: hoverRules,
    buildCss: buildCss, runJs: runJs
  };
})(typeof window !== 'undefined' ? window : this);
