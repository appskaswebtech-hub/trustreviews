// QR codes that open a product's "Write a review" form on the storefront
// (review.js opens the form for ?tr_write=1). The link is always built from
// the store's own primary domain and the product's handle, read from Shopify —
// never from a URL sent by the browser.
import QRCode from "qrcode";

const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d{1,20}$/;

export class ReviewQrError extends Error {}

export function isProductGid(value) {
  return PRODUCT_GID.test(String(value || ""));
}

// https://store.com + "classic-tee" -> https://store.com/products/classic-tee?tr_write=1
export function buildReviewLink(domainUrl, handle) {
  let origin;
  try {
    const u = new URL(String(domainUrl || ""));
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("bad protocol");
    origin = `https://${u.host}`;
  } catch {
    throw new ReviewQrError("Your store's web address could not be read.");
  }
  const h = String(handle || "").trim();
  if (!h || h.length > 255 || /[/?#\s]/.test(h)) throw new ReviewQrError("This product has no web address yet.");
  return `${origin}/products/${encodeURIComponent(h)}?tr_write=1`;
}

export async function reviewQrSvg(url) {
  return QRCode.toString(url, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#ffffff" },
  });
}

export const MAX_QR_PRODUCTS = 25;

function warningFor(product) {
  if (product.status && product.status !== "ACTIVE") {
    return "This product isn't active, so customers who scan the code won't be able to open it yet.";
  }
  if (!product.onlineStoreUrl) {
    return "This product isn't on your Online Store sales channel, so the link won't open for customers yet.";
  }
  return null;
}

// QR codes for several products in one Shopify request.
// Returns [{ productId, title, url, svg, warning } | { productId, error }],
// in the order asked for (duplicates removed).
export async function productReviewQrs(admin, productGids) {
  const ids = [...new Set((productGids || []).map(String))];
  if (!ids.length || ids.some((id) => !isProductGid(id))) throw new ReviewQrError("Choose a product first.");
  if (ids.length > MAX_QR_PRODUCTS) throw new ReviewQrError(`Choose up to ${MAX_QR_PRODUCTS} products at a time.`);

  let data;
  try {
    const res = await admin.graphql(
      `query ($ids: [ID!]!) {
        shop { primaryDomain { url } }
        nodes(ids: $ids) { ... on Product { id title handle status onlineStoreUrl } }
      }`,
      { variables: { ids } },
    );
    data = (await res.json())?.data;
  } catch {
    throw new ReviewQrError("Shopify didn't respond. Please try again.");
  }
  if (!data) throw new ReviewQrError("Shopify didn't respond. Please try again.");

  const byId = new Map((data.nodes || []).filter((n) => n?.id).map((n) => [n.id, n]));
  const domain = data.shop?.primaryDomain?.url;
  return Promise.all(ids.map(async (productId) => {
    const product = byId.get(productId);
    if (!product) return { productId, error: "This product wasn't found in your store." };
    try {
      const url = buildReviewLink(domain, product.handle);
      return { productId, title: product.title, url, svg: await reviewQrSvg(url), warning: warningFor(product) };
    } catch (e) {
      if (e instanceof ReviewQrError) return { productId, title: product.title, error: e.message };
      throw e;
    }
  }));
}
