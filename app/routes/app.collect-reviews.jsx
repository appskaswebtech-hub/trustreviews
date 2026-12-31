// /app/collect-reviews — ways to ask customers for reviews. For now: QR
// codes for products, to print and show in a physical store (POS). Scanning
// one opens the product page with the "Write a review" form already open.
// Several products can be picked at once; all codes can be downloaded as
// printable sheets. The picked products are remembered in this browser.
// Admin redesign (December 2026): this is now the "Collect reviews" hub in the
// app sidebar, full width: Ask by email (review requests), Print a QR code
// and Say thanks with a coupon. Email and coupon settings are saved by their
// own pages' actions (/app/review-requests, /app/review-coupon), which still
// hold the full details (email steps, test, recent requests, coupon message).
import { useEffect, useRef, useState } from "react";
import { useFetcher, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { DELAY_CHOICES } from "../utils/reviewRequests";
import { connectedTools, getRequestSetting, hasOrderAccess, recentRequests } from "../utils/reviewRequests.server";
import PageHeader from "../components/PageHeader";
import PolarisSelect from "../components/PolarisSelect";
import { PSwitch, PTextField } from "../components/PolarisFields";
import { useActionFeedback } from "../utils/useActionFeedback";
import { productReviewQrs, ReviewQrError, MAX_QR_PRODUCTS } from "../utils/reviewQr.server";
import { BRAND } from "../utils/brand";
import { notify } from "../utils/dialogs";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { drawQrSheets, mergeQrItems } from "../utils/qrSheet";
import ReviewQrResult from "../components/ReviewQrResult";
import { Card, Steps, Sub, flag, row } from "../components/SettingsParts";

const STORAGE_KEY = "trustreviews.qrProducts";

export async function loader({ request }) {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  if (!(await hasAdvancedAccess(shop))) return { isPro: false };
  const [setting, tools, coupon, orderAccess, requests] = await Promise.all([
    getRequestSetting(shop).catch(() => null),
    connectedTools(shop).catch(() => []),
    prisma.reviewCoupon.findUnique({ where: { shop } }).catch(() => null),
    hasOrderAccess(admin).catch(() => false),
    recentRequests(shop).catch(() => null),
  ]);
  return {
    isPro: true,
    shop,
    maxProducts: MAX_QR_PRODUCTS,
    orderAccess,
    tools: tools.map((t) => t.provider),
    setting: {
      enabled: Boolean(setting?.enabled),
      delayDays: setting?.delayDays ?? 7,
      askForMedia: setting?.askForMedia ?? true,
    },
    requestCounts: requests?.counts || { sent: 0, pending: 0, skipped: 0, failed: 0 },
    coupon: {
      enabled: coupon?.enabled ?? false,
      code: coupon?.code ?? "",
      message: coupon?.message ?? "",
      mediaOnly: coupon?.mediaOnly ?? false,
    },
  };
}

export async function action({ request }) {
  const { admin, session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) {
    return { ok: false, error: "QR codes are part of the Advanced plan." };
  }
  const form = await request.formData();
  if (form.get("intent") !== "qr") return { ok: false, error: "Unknown action." };
  try {
    return { ok: true, items: await productReviewQrs(admin, form.getAll("productId").map(String)) };
  } catch (e) {
    if (e instanceof ReviewQrError) return { ok: false, error: e.message };
    throw e;
  }
}

const slug = (s) => String(s || "product").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "product";

function downloadBlob(blob, name) {
  const href = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// SVG -> 1200px PNG in the browser (good for printing and sharing).
function svgToPng(svg, size = 1200) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, size, size);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png");
    };
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

function readSaved(shop, max) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${STORAGE_KEY}:${shop}`) || "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string").slice(0, max) : [];
  } catch {
    return [];
  }
}

export default function CollectReviewsPage() {
  const data = useLoaderData();
  if (!data.isPro) {
    return (
      <s-page>
        <AdvancedPaywall
          title="Collect reviews — Advanced Plan"
          description="Print QR codes for your products so in-store customers can leave a review from their phone."
          features={[
            "QR codes for up to 25 products at a time",
            "Opens the product page with the review form ready",
            "Printable A4 sheets, 12 codes per page",
            "PNG and SVG downloads and shareable links",
          ]}
          accentColor={BRAND.blue}
        />
      </s-page>
    );
  }
  return <CollectHub data={data} />;
}

/* ─────────────────────────────────────────
   HUB (admin redesign)
───────────────────────────────────────── */
const TOOL_NAMES = { klaviyo: "Klaviyo", shopify_flow: "Shopify Flow" };

function EmailCard({ data }) {
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data);
  const [enabled, setEnabled] = useState(data.setting.enabled);
  const [delayDays, setDelayDays] = useState(String(data.setting.delayDays));
  const [askForMedia, setAskForMedia] = useState(data.setting.askForMedia);
  const [scopeMsg, setScopeMsg] = useState("");
  // Follow what the server saved (e.g. "on" refused because a step is missing).
  useEffect(() => {
    setEnabled(data.setting.enabled);
    setDelayDays(String(data.setting.delayDays));
    setAskForMedia(data.setting.askForMedia);
  }, [data.setting.enabled, data.setting.delayDays, data.setting.askForMedia]);

  const save = (next) => {
    const v = { enabled, delayDays, askForMedia, ...next };
    fetcher.submit(
      { intent: "save", enabled: v.enabled ? "1" : "0", delayDays: v.delayDays, askForMedia: v.askForMedia ? "1" : "0" },
      { method: "post", action: "/app/review-requests" },
    );
  };

  const askAccess = async () => {
    setScopeMsg("");
    try {
      const res = await window.shopify?.scopes?.request(["read_orders"]);
      if (res?.result === "granted-all") revalidator.revalidate();
      else setScopeMsg("Order access wasn't allowed, so the app can't find who to ask.");
    } catch {
      setScopeMsg("The permission window didn't open. Please reload the page and try again.");
    }
  };

  const hasTool = data.tools.length > 0;
  const toolNames = data.tools.map((t) => TOOL_NAMES[t] || t).join(" and ");
  // Steps: order access, an email tool, and turning it on (on the email set-up page).
  const left = [!data.orderAccess, !hasTool, !enabled].filter(Boolean).length;
  const c = data.requestCounts;

  return (
    <s-section padding="none" accessibilityLabel="Ask by email">
      <div className="tr-crow tr-crow--head">
        <div>
          <strong className="tr-ctitle">Ask by email</strong>
          <span>{enabled ? "On. Each fulfilled order gets one email after the delay." : "Not sending yet. Set up the email to turn it on."}</span>
        </div>
        {enabled
          ? <span className="tr-pill">On</span>
          : <span className="tr-pill tr-pill--warn">{left === 1 ? "One step left" : `${left} steps left`}</span>}
      </div>
      <div className="tr-crow">
        <div>
          <strong>Let the app see your orders</strong>
          <span>So it knows who bought what. Your orders are never changed.</span>
          {scopeMsg && <s-text tone="critical">{scopeMsg}</s-text>}
        </div>
        {data.orderAccess
          ? <span className="tr-pill">Allowed</span>
          : <s-button variant="primary" onClick={askAccess}>Allow access</s-button>}
      </div>
      <div className="tr-crow">
        <div>
          <strong>Set up the email</strong>
          <span>
            {hasTool
              ? `${toolNames} ${data.tools.length > 1 ? "are" : "is"} connected and sends it with your own sender name.`
              : "Connect Klaviyo or Shopify Flow. It sends the email with your own sender name."}
          </span>
        </div>
        <s-button variant={enabled ? undefined : "primary"} onClick={() => navigate(hasTool ? "/app/review-requests" : "/app/integrations")}>
          {hasTool ? "Set up the email" : "Connect"}
        </s-button>
      </div>
      <div className="tr-crow">
        <div><strong>When to ask</strong></div>
        <div style={{ minWidth: 260 }}>
          <PolarisSelect
            label="When to ask"
            hideLabel
            value={delayDays}
            onChange={(v) => { setDelayDays(v); save({ delayDays: v }); }}
            options={DELAY_CHOICES.map((d) => ({ value: String(d), label: `${d} days after the order is fulfilled` }))}
          />
        </div>
      </div>
      <div className="tr-crow">
        <div>
          <strong>Ask for photos and videos</strong>
          <span>Adds a line to the email asking for a photo.</span>
        </div>
        <PSwitch label="Ask for photos and videos" hideLabel checked={askForMedia}
          onChange={(v) => { setAskForMedia(v); save({ askForMedia: v }); }} />
      </div>
      <div className="tr-crow">
        <div><strong>Recent requests</strong></div>
        <span className="tr-cmeta">{c.sent} sent, {c.pending} waiting, {c.skipped} skipped, {c.failed} failed</span>
      </div>
    </s-section>
  );
}

function CouponCard({ coupon }) {
  const navigate = useNavigate();
  const fetcher = useFetcher();
  useActionFeedback(fetcher.data, { success: "Review coupon saved" });
  const [enabled, setEnabled] = useState(coupon.enabled);
  const [code, setCode] = useState(coupon.code);
  useEffect(() => { setEnabled(coupon.enabled); setCode(coupon.code); }, [coupon.enabled, coupon.code]);

  const save = (next) => {
    const v = { enabled, code, ...next };
    if (v.enabled && !String(v.code).trim()) {
      notify("Enter a discount code first.", { isError: true });
      return false;
    }
    fetcher.submit(
      { enabled: v.enabled, code: v.code, message: coupon.message, mediaOnly: coupon.mediaOnly },
      { method: "post", action: "/app/review-coupon", encType: "application/json" },
    );
    return true;
  };

  return (
    <s-section accessibilityLabel="Say thanks with a coupon">
      <div className="tr-ccard">
        <div className="tr-crow tr-crow--plain">
          <div>
            <strong className="tr-ctitle">Say thanks with a coupon</strong>
            <span>
              {coupon.mediaOnly
                ? "Shows a discount code after a review with a photo or video. Any rating counts."
                : "Shows a discount code after a review. Any rating counts."}
            </span>
          </div>
          <PSwitch label="Say thanks with a coupon" hideLabel checked={enabled}
            onChange={(v) => { if (save({ enabled: v })) setEnabled(v); }} />
        </div>
        <div className="tr-ccode">
          <PTextField
            label="Discount code"
            value={code}
            placeholder="A code from Shopify Discounts"
            onInput={setCode}
            onEnter={(v) => save({ code: v })}
            onBlur={() => { if (code !== coupon.code && (code.trim() || !enabled)) save({ code }); }}
          />
          <s-button onClick={() => navigate("/app/review-coupon")}>More options</s-button>
        </div>
      </div>
    </s-section>
  );
}

function CollectHub({ data }) {
  const [showQr, setShowQr] = useState(false);
  const [openPicker, setOpenPicker] = useState(false);
  // Products picked last time: show the QR codes again straight away.
  useEffect(() => { if (readSaved(data.shop, data.maxProducts).length) setShowQr(true); }, [data.shop, data.maxProducts]);

  return (
    <s-page>
      <s-stack gap="base">
        <PageHeader title="Collect reviews" subtitle="Three ways to ask. Start with email, it works on its own once it is on." />
        <EmailCard data={data} />
        <s-section accessibilityLabel="Print a QR code">
          <div className="tr-crow tr-crow--plain tr-crow--center">
            <div>
              <strong className="tr-ctitle">Print a QR code</strong>
              <span>Put it on your counter, packaging or receipts. Customers scan it and the review form opens.</span>
            </div>
            <s-button onClick={() => { setShowQr(true); setOpenPicker(true); }}>Choose products</s-button>
          </div>
        </s-section>
        {showQr && (
          <CollectReviews shop={data.shop} max={data.maxProducts} openPicker={openPicker} onPickerOpened={() => setOpenPicker(false)} />
        )}
        <CouponCard coupon={data.coupon} />
        <p className="tr-cnote">Ask every customer, not only the happy ones. Review platforms do not allow picking who to ask.</p>
      </s-stack>
      <style>{COLLECT_CSS}</style>
    </s-page>
  );
}

const COLLECT_CSS = `
.tr-crow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 20px;border-top:1px solid #ebebeb}
.tr-crow--head{border-top:0}
.tr-crow--plain{padding:0;border-top:0;align-items:flex-start}
.tr-crow strong{display:block;font-size:14px;font-weight:650;color:#303030}
.tr-crow span{display:block;font-size:14px;color:#616161;margin-top:2px}
.tr-ctitle{font-size:16px !important}
.tr-ctext{display:block;font-size:14px;color:#616161;margin-top:4px;line-height:1.45}
.tr-cactions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.tr-pill{display:inline-flex !important;align-items:center;background:#cdfee1;color:#0c5132 !important;border-radius:8px;padding:4px 10px;font-size:13px !important;font-weight:650;margin-top:0 !important}
.tr-crow--center{align-items:center}
.tr-pill--warn{background:#ffe3a3 !important;color:#5e4200 !important}
.tr-cmeta{font-size:14px;color:#616161}
.tr-ccard{display:grid;gap:16px}
.tr-ccode{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end}
.tr-cnote{margin:4px 0 0;font-size:14px;color:#616161}
`;

function CollectReviews({ shop, max, openPicker, onPickerOpened }) {
  const fetcher = useFetcher();
  const [items, setItems] = useState([]);
  const [sheetBusy, setSheetBusy] = useState(false);
  const restored = useRef(false);
  const busy = fetcher.state !== "idle";

  // Bring back the products picked last time (codes are made again).
  useEffect(() => {
    if (restored.current || !shop) return;
    restored.current = true;
    const ids = readSaved(shop, max);
    if (ids.length) {
      const body = new FormData();
      body.set("intent", "qr");
      for (const id of ids) body.append("productId", id);
      fetcher.submit(body, { method: "POST" });
    }
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok) setItems((prev) => mergeQrItems(prev, fetcher.data.items));
    else notify(fetcher.data.error || "Something went wrong.", { isError: true });
  }, [fetcher.data]);

  useEffect(() => {
    if (!shop || !restored.current) return;
    try {
      window.localStorage.setItem(`${STORAGE_KEY}:${shop}`, JSON.stringify(items.map((it) => it.productId)));
    } catch {
      /* storage blocked: the list just isn't remembered */
    }
  }, [items, shop]);

  const chooseProducts = async () => {
    const picker = window.shopify?.resourcePicker;
    if (!picker) {
      notify("The product picker isn't available here. Open the app from your Shopify admin.", { isError: true });
      return;
    }
    const room = max - items.length;
    if (room <= 0) {
      notify(`You can have up to ${max} QR codes here. Remove some to add others.`, { isError: true });
      return;
    }
    const picked = await picker({ type: "product", multiple: room, action: "select" });
    const have = new Set(items.map((it) => it.productId));
    const ids = (picked || []).map((p) => p?.id).filter((id) => id && !have.has(id)).slice(0, room);
    if (!ids.length) return;
    const body = new FormData();
    body.set("intent", "qr");
    for (const id of ids) body.append("productId", id);
    fetcher.submit(body, { method: "POST" });
  };

  // "Choose products" in the hub card opens the picker right away.
  useEffect(() => {
    if (openPicker) { onPickerOpened?.(); chooseProducts(); }
  }, [openPicker]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = (productId) => setItems((prev) => prev.filter((it) => it.productId !== productId));

  const copyLink = async (item) => {
    try {
      await navigator.clipboard.writeText(item.url);
      notify("Link copied");
    } catch {
      notify("Couldn't copy. Select the link and copy it instead.", { isError: true });
    }
  };

  const downloadPng = async (item) => {
    try {
      downloadBlob(await svgToPng(item.svg), `review-qr-${slug(item.title)}.png`);
    } catch {
      notify("Couldn't make the PNG. Try the SVG download.", { isError: true });
    }
  };

  const ready = items.filter((it) => !it.error);
  const downloadSheets = async () => {
    setSheetBusy(true);
    try {
      const pages = await drawQrSheets(ready);
      pages.forEach((blob, i) => {
        setTimeout(() => downloadBlob(blob, pages.length > 1 ? `review-qr-sheet-${i + 1}.png` : "review-qr-sheet.png"), i * 400);
      });
      notify(pages.length > 1 ? `${pages.length} sheets downloaded` : "Sheet downloaded");
    } catch {
      notify("Couldn't make the sheet. Try downloading the codes one by one.", { isError: true });
    } finally {
      setSheetBusy(false);
    }
  };

  return (
    <>
      <Card
        title="QR codes for in-store reviews"
        note="Print QR codes for your products and place them at your counter, on packaging or on receipts. Customers scan one with their phone and land on the product page with the review form already open. Pick several products at once and download them all as printable sheets (12 codes per A4 page)."
        action={
          <s-stack {...row} gap="small-200">
            {ready.length > 0 && <s-button onClick={downloadSheets} loading={flag(sheetBusy)}>{`Download all as sheet (${ready.length})`}</s-button>}
            <s-button variant="primary" onClick={chooseProducts} loading={flag(busy)}>{items.length ? "Add products" : "Choose products"}</s-button>
          </s-stack>
        }
      >
        {items.length > 0 ? (
          <s-grid gridTemplateColumns="repeat(auto-fill, minmax(230px, 1fr))" gap="base">
            {items.map((item) => (
              <ReviewQrResult
                key={item.productId}
                item={item}
                onDownloadPng={() => downloadPng(item)}
                onDownloadSvg={() => downloadBlob(new Blob([item.svg], { type: "image/svg+xml" }), `review-qr-${slug(item.title)}.svg`)}
                onCopy={() => copyLink(item)}
                onRemove={() => remove(item.productId)}
              />
            ))}
          </s-grid>
        ) : (
          <Steps items={[`Choose one or more products (up to ${max}).`, "Download each code, or all of them as printable sheets.", "Test one with your phone before printing many copies."]} />
        )}
        <s-divider />
        <Sub>Show the codes to every customer who bought the product, not only the happy ones, and don&apos;t offer a reward only for positive reviews. Shopify and review platforms don&apos;t allow selective asking. The form needs the &quot;Reviews + Write a Review&quot; block on your product page.</Sub>
      </Card>
    </>
  );
}
