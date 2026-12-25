// Product titles from Shopify for a list of numeric product ids, 250 per
// request (the nodes() limit). Returns { [id]: title }, or null when Shopify
// can't be reached so callers can say "title unavailable" instead of
// wrongly reporting the product as deleted.
export async function productTitles(admin, shopifyIds) {
  const ids = [...new Set(shopifyIds.filter((id) => /^\d+$/.test(String(id || ""))).map(String))];
  if (!ids.length) return {};
  const out = {};
  try {
    for (let i = 0; i < ids.length; i += 250) {
      const res = await admin.graphql(
        `query ($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title } } }`,
        { variables: { ids: ids.slice(i, i + 250).map((id) => `gid://shopify/Product/${id}`) } },
      );
      const json = await res.json();
      for (const node of json?.data?.nodes || []) {
        if (node?.id && node.title) out[node.id.split("/").pop()] = node.title;
      }
    }
    return out;
  } catch {
    return null;
  }
}

// Title for one product given the map above.
export function titleFor(titles, shopifyProductId) {
  if (titles === null) return "Product title unavailable";
  return (shopifyProductId && titles[shopifyProductId]) || "Product no longer in your store";
}
