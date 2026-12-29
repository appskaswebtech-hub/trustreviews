// Preview: the design drawn by the storefront's own code
// (custom-template.js) inside a sandboxed frame, so filters, sorting, search,
// sliders, popups and the design's JavaScript work as they will for shoppers.
// The frame has no access to the admin: its requests are answered here with
// the builder's reviews and nothing is saved.
import { useEffect, useMemo, useRef, useState } from "react";
import ctJs from "../../../extensions/product-review/assets/custom-template.js?raw";
import ctCss from "../../../extensions/product-review/assets/custom-template.css?raw";
import cardsJs from "../../../extensions/product-review/assets/tr-cards.js?raw";
import designJs from "../../../extensions/product-review/assets/tr-design.js?raw";

const script = (s) => `<script>${String(s).replace(/<\/script/gi, "<\\/script")}</script>`;
const style = (s) => `<style>${String(s).replace(/<\/style/gi, "<\\/style")}</style>`;

function hasWidget(blocks) {
  return (blocks || []).some((b) => b.type === "widget" || (b.columns || []).some((c) => hasWidget(c)));
}

// Requests from the storefront code, answered with the builder's data.
const STUB = `
(function () {
  var P = window.__TR_PREVIEW;
  function send(msg) { try { parent.postMessage(msg, '*'); } catch (e) {} }
  window.TrDesignOnError = function (e) { send({ trPreview: 'error', message: String((e && e.message) || e) }); };
  window.addEventListener('error', function (e) { send({ trPreview: 'error', message: String(e.message || 'Script error') }); });
  window.addEventListener('unhandledrejection', function (e) { send({ trPreview: 'error', message: String((e.reason && e.reason.message) || e.reason || 'Error') }); });
  function query(url) {
    var q = {};
    String(url).split('?')[1] && String(url).split('?')[1].split('&').forEach(function (kv) {
      var p = kv.split('=');
      try { q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); } catch (e) {}
    });
    return q;
  }
  window.fetch = function (url, opts) {
    var q = query(url), body;
    if (opts && opts.method && opts.method.toUpperCase() !== 'GET') body = { success: false, message: 'Preview only. Nothing is saved.' };
    else if (q.type === 'widget-defaults' && q.widgetKey === 'custom_template') body = { settings: {}, translations: {}, blocks: P.blocks, customCss: P.css, customJs: P.js };
    else if (q.type === 'widget-defaults') {
      var w = P.widgets[q.widgetKey] || {}, s = {}, k;
      for (k in (w.settings || {})) s[k] = w.settings[k];
      s.defaultStyle = w.style; s.heading = w.heading;
      body = { settings: s, widgetKey: q.widgetKey };
    } else body = { reviews: P.reviews, total: P.total, averageRating: P.avg };
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }));
  };
})();
`;

const mediaType = (url) => (!url ? null : /\.(mp4|webm|mov)(\?|$)/i.test(url) ? "video/mp4" : "image/jpeg");

export default function PreviewFrame({ blocks, css, js, width, zoom = 100, data, widgets, onError }) {
  const ref = useRef(null);
  const needsWidgets = hasWidget(blocks);
  const [widgetAssets, setWidgetAssets] = useState(null);

  // The app widgets' own code is large, so it is loaded only for designs that use one.
  useEffect(() => {
    if (!needsWidgets || widgetAssets) return undefined;
    let on = true;
    Promise.all([
      import("../../../extensions/product-review/assets/reviews-widget.js?raw"),
      import("../../../extensions/product-review/assets/reviews-widget.css?raw"),
      import("../../../extensions/product-review/assets/trust-layouts.js?raw"),
    ]).then(([wJs, wCss, layouts]) => { if (on) setWidgetAssets({ js: wJs.default, css: wCss.default, layouts: layouts.default }); })
      .catch(() => { if (on) setWidgetAssets({ js: "", css: "", layouts: "" }); });
    return () => { on = false; };
  }, [needsWidgets, widgetAssets]);

  useEffect(() => {
    function onMessage(e) {
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      if (e.data && e.data.trPreview === "error" && onError) onError(String(e.data.message || "Error").slice(0, 300));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onError]);

  const ready = !needsWidgets || widgetAssets;
  const srcDoc = useMemo(() => {
    if (!ready) return "";
    const payload = {
      blocks, css: css || "", js: js || "", widgets: widgets || {},
      reviews: (data?.reviews || []).map((r) => ({ ...r, mediaType: r.mediaType || mediaType(r.mediaUrl) })),
      total: data?.total || 0, avg: data?.avg || 0,
    };
    const json = JSON.stringify(payload).replace(/</g, "\\u003c");
    return [
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
      style("html,body{margin:0}body{padding:24px;background:#fff;color:#1a1a1a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',sans-serif}@media(max-width:749px){body{padding:16px}}"),
      style(ctCss),
      widgetAssets ? style(widgetAssets.css) : "",
      "</head><body>",
      "<div id=\"ct-widget-preview\" class=\"ct-widget\" data-shop=\"preview\" data-product-id=\"1\" data-locale=\"en\"><div class=\"ct-loading\">Loading reviews…</div><div class=\"ct-container\"></div></div>",
      `<script>window.__TR_PREVIEW=${json};</script>`,
      script(STUB),
      script(cardsJs),
      script(designJs),
      widgetAssets ? script(widgetAssets.layouts) + script(widgetAssets.js) : "",
      script(ctJs),
      "</body></html>",
    ].join("");
  }, [ready, blocks, css, js, widgets, data, widgetAssets]);

  if (!ready) return <div className="tr-pb-muted" style={{ padding: 40, textAlign: "center" }}>Loading preview…</div>;
  return (
    <iframe ref={ref} title="Preview" className="tr-pb-frame" sandbox="allow-scripts allow-popups" srcDoc={srcDoc}
      style={{ width, zoom: zoom / 100 }} />
  );
}
