// /app/collect-reviews — ways to ask customers for reviews. For now: QR
// codes for products, to print and show in a physical store (POS). Scanning
// one opens the product page with the "Write a review" form already open.
// Several products can be picked at once; all codes can be downloaded as
// printable sheets. The picked products are remembered in this browser.
// Polaris web components, inside the Settings layout.
import { useEffect, useRef, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { productReviewQrs, ReviewQrError, MAX_QR_PRODUCTS } from "../utils/reviewQr.server";
import { BRAND } from "../utils/brand";
import { notify } from "../utils/dialogs";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { drawQrSheets, mergeQrItems } from "../utils/qrSheet";
import ReviewQrResult from "../components/ReviewQrResult";
import { Card, SettingsPage, Steps, Sub, flag, row } from "../components/SettingsParts";

const STORAGE_KEY = "trustreviews.qrProducts";

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  if (!(await hasAdvancedAccess(session.shop))) return { isPro: false };
  return { isPro: true, shop: session.shop, maxProducts: MAX_QR_PRODUCTS };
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
      <div>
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
      </div>
    );
  }
  return <CollectReviews shop={data.shop} max={data.maxProducts} />;
}

function CollectReviews({ shop, max }) {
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
    <SettingsPage title="Collect reviews" intro="Ways to ask your customers for honest reviews.">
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
    </SettingsPage>
  );
}
