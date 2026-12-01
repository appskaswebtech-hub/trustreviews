// app/routes/api.admin-customer-reviews.jsx
// Backend for the "Customer reviews" admin block (extensions/customer-reviews),
// shown on the customer details page in Shopify admin. The block sends the
// customer's id; this looks up their email and returns the reviews left under
// it. Requires the read_customers scope. Authenticated with the admin session
// token the extension's fetch() carries; cors() lets the extension read it.
import { authenticate } from "../shopify.server";
import db from "../db.server";

const CUSTOMER_GID = /^gid:\/\/shopify\/Customer\/\d+$/;
const LIMIT = 20;

export async function loader({ request }) {
  const { admin, session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));

  const customerId = new URL(request.url).searchParams.get("customerId") || "";
  if (!CUSTOMER_GID.test(customerId)) return json({ error: "That customer couldn't be found." }, 400);

  let email = null;
  try {
    const res = await admin.graphql(`#graphql
      query TrustReviewsCustomer($id: ID!) { customer(id: $id) { email } }`, { variables: { id: customerId } });
    const body = await res.json();
    if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
    email = body.data?.customer?.email || null;
  } catch (err) {
    console.error("[admin-customer-reviews] customer lookup failed:", err?.message || err);
    return json({ error: "Reviews couldn't be loaded because customer access isn't available for this app yet." });
  }

  // No email on the customer means nothing to match reviews against.
  if (!email) return json({ reviews: [], total: 0 });

  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) return json({ reviews: [], total: 0 });

  const where = { storeId: store.id, email };
  const [rows, total] = await Promise.all([
    db.review.findMany({
      where,
      include: { product: { select: { shopifyProductId: true } } },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
    db.review.count({ where }),
  ]);

  // Product names for the list (one request for all of them).
  const gids = [...new Set(rows.map((r) => r.product?.shopifyProductId).filter((id) => id && /^\d+$/.test(id)))]
    .map((id) => `gid://shopify/Product/${id}`);
  const titles = {};
  if (gids.length) {
    try {
      const res = await admin.graphql(`#graphql
        query TrustReviewsProducts($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title } } }`, { variables: { ids: gids } });
      const body = await res.json();
      (body.data?.nodes || []).forEach((n) => { if (n?.id) titles[n.id.split("/").pop()] = n.title; });
    } catch { /* names are a nicety; fall back to a generic label below */ }
  }

  return json({
    total,
    reviews: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title || "",
      comment: (r.comment || "").slice(0, 280),
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      productTitle: titles[r.product?.shopifyProductId] || "Product",
    })),
  });
}
