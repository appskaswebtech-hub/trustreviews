import { useLoaderData, useSubmit, useFetcher, useActionData } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useState, useEffect, useRef } from "react";
import { useAdminT } from "../utils/adminTranslations";
import { hasAdvancedAccess } from "../utils/planGuard.server";
import AdvancedPaywall from "../components/AdvancedPaywall";
import { BRAND } from "../utils/brand";
import { confirmDialog } from "../utils/dialogs";
import { useActionFeedback } from "../utils/useActionFeedback";
import { PSearchField, PTextField } from "../components/PolarisFields";
import { Card, Empty, SettingsPage, Strong, Sub, flag, row } from "../components/SettingsParts";


export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const isPro = await hasAdvancedAccess(session.shop);
  const store = await db.store.findUnique({ where: { shop: session.shop }, select: { id: true } });
  if (!store) return { groups: [], isPro };

  const groups = await db.productGroup.findMany({
    where: { storeId: store.id },
    include: { products: true },
    orderBy: { createdAt: "desc" },
  });

  const allShopifyIds = [
    ...new Set(groups.flatMap((g) => g.products.map((p) => p.shopifyProductId)).filter((id) => /^\d+$/.test(id))),
  ];

  const titleMap = Object.fromEntries(
    (await Promise.all(
      allShopifyIds.map(async (shopifyProductId) => {
        try {
          const res = await admin.graphql(
            `{ product(id:"gid://shopify/Product/${shopifyProductId}"){title featuredImage{url}} }`,
          );
          const data = await res.json();
          const product = data?.data?.product;
          return [shopifyProductId, product ? { title: product.title, image: product.featuredImage?.url } : null];
        } catch {
          return [shopifyProductId, null];
        }
      }),
    )).filter(([, v]) => v),
  );

  const enrich = (p, index) => ({
    dbId: p.id,
    shopifyProductId: p.shopifyProductId,
    title: titleMap[p.shopifyProductId]?.title || `Product ${p.shopifyProductId}`,
    image: titleMap[p.shopifyProductId]?.image || null,
    isPrimary: index === 0,
  });

  return {
    isPro,
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      products: g.products.map((p, i) => enrich(p, i)),
    })),
  };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);

  const isPro = await hasAdvancedAccess(session.shop);
  if (!isPro) return { ok: false, message: "Product Grouping requires the Advanced plan." };

  const formData = await request.formData();
  const actionType = formData.get("actionType");

  const store = await db.store.upsert({
    where: { shop: session.shop },
    update: {},
    create: { shop: session.shop },
    select: { id: true },
  });

  if (actionType === "createGroup") {
    const name = String(formData.get("name") || "").trim();
    if (!name) return { ok: false, message: "Enter a group name." };
    await db.productGroup.create({ data: { storeId: store.id, name } });
    return { ok: true, message: `Group "${name}" created` };
  }

  if (actionType === "renameGroup") {
    const groupId = Number(formData.get("groupId"));
    const name    = String(formData.get("name") || "").trim();
    if (!name) return { ok: false, message: "Group name can't be empty." };
    await db.productGroup.updateMany({ where: { id: groupId, storeId: store.id }, data: { name } });
    return { ok: true, message: "Group renamed" };
  }

  if (actionType === "deleteGroup") {
    const groupId = Number(formData.get("groupId"));
    await db.productGroup.deleteMany({ where: { id: groupId, storeId: store.id } });
    return { ok: true, message: "Group deleted" };
  }

  if (actionType === "addShopifyProduct") {
    const groupId         = Number(formData.get("groupId"));
    const shopifyProductId = String(formData.get("shopifyProductId"));
    await db.product.upsert({
      where:  { storeId_shopifyProductId: { storeId: store.id, shopifyProductId } },
      update: { groupId },
      create: { storeId: store.id, shopifyProductId, groupId },
    });
    return { ok: true, message: "Product added to group" };
  }

  if (actionType === "removeFromGroup") {
    const productDbId = Number(formData.get("productDbId"));
    await db.product.updateMany({ where: { id: productDbId, storeId: store.id }, data: { groupId: null } });
    return { ok: true, message: "Product removed from group" };
  }

  return { ok: true };
}

// ── Searchable product picker ────────────────────────────────────────────────
const PLACEHOLDER = "https://cdn.shopify.com/s/files/1/0533/2089/files/placeholder-images-product-1_large.png";

function ProductPicker({ existingIds, onAdd }) {
  const fetcher = useFetcher();
  const [query, setQuery] = useState("");
  const t = useAdminT();
  const timerRef = useRef(null);

  useEffect(() => {
    clearTimeout(timerRef.current);
    if (!query.trim()) return undefined;
    timerRef.current = setTimeout(() => {
      fetcher.load(`/app/product-search?q=${encodeURIComponent(query)}`);
    }, 280);
    return () => clearTimeout(timerRef.current);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = (fetcher.data?.products || []).filter((p) => !existingIds.includes(p.id));
  const loading = fetcher.state === "loading";

  return (
    <s-stack gap="small-200">
      <PSearchField label={t.searchProducts} placeholder={t.searchProducts} value={query} onInput={setQuery} />
      {query.trim() && (
        <s-box border="base" borderRadius="base" padding="small-200">
          {loading && !results.length && <Sub>Searching…</Sub>}
          {!loading && results.length === 0 && <Sub>No products found. Try a different name.</Sub>}
          {results.map((p) => (
            <s-clickable key={p.id} padding="small-200" borderRadius="base" onClick={() => { onAdd(p.id, p.title, p.image); setQuery(""); }}>
              <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200" alignItems="center">
                <s-thumbnail src={p.image || PLACEHOLDER} alt="" size="small" />
                <s-text type="strong">{p.title}</s-text>
                <s-icon type="plus" />
              </s-grid>
            </s-clickable>
          ))}
        </s-box>
      )}
    </s-stack>
  );
}

// ── Product inside a group card ──────────────────────────────────────────────
function ProductChip({ product, onRemove }) {
  const t = useAdminT();
  return (
    <s-box border="base" borderRadius="base" padding="small-200">
      <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200" alignItems="center">
        <s-thumbnail src={product.image || PLACEHOLDER} alt="" size="small" />
        <s-stack gap="small-400">
          <s-stack {...row} gap="small-300"><Strong>{product.title}</Strong>{product.isPrimary && <s-badge tone="info">{t.primary}</s-badge>}</s-stack>
          <Sub>ID: {product.shopifyProductId}</Sub>
        </s-stack>
        <s-button variant="tertiary" tone="critical" icon="x" accessibilityLabel={`Remove ${product.title} from group`} onClick={onRemove} />
      </s-grid>
    </s-box>
  );
}

// ── Group card ────────────────────────────────────────────────────────────────
function GroupCard({ group, onAddProduct, onRemoveProduct, onDeleteGroup, onRename }) {
  const [renaming, setRenaming] = useState(false);
  const [nameVal, setNameVal] = useState(group.name);
  const t = useAdminT();
  const existingIds = group.products.map((p) => p.shopifyProductId);

  const submitRename = (value = nameVal) => {
    if (value.trim() && value.trim() !== group.name) onRename(value.trim());
    setRenaming(false);
  };

  return (
    <s-section accessibilityLabel={group.name}>
      <s-stack gap="base">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
          {renaming ? (
            <s-stack {...row} gap="small-200">
              <PTextField label="Group name" hideLabel value={nameVal} onInput={setNameVal} onEnter={submitRename} focusOnMount />
              <s-button variant="primary" onClick={() => submitRename()}>Save</s-button>
              <s-button variant="tertiary" onClick={() => { setNameVal(group.name); setRenaming(false); }}>Cancel</s-button>
            </s-stack>
          ) : (
            <s-stack {...row} gap="small-200">
              <s-heading>{group.name}</s-heading>
              <s-badge>{group.products.length} {group.products.length === 1 ? "product" : "products"}</s-badge>
            </s-stack>
          )}
          <s-stack {...row} gap="small-200">
            {!renaming && <s-button variant="tertiary" onClick={() => setRenaming(true)}>Rename</s-button>}
            <s-button tone="critical" onClick={onDeleteGroup}>{t.deleteGroup}</s-button>
          </s-stack>
        </s-grid>
        {group.products.length === 0 ? (
          <Sub>No products yet. Search below to add your first product.</Sub>
        ) : (
          <s-grid gridTemplateColumns="repeat(auto-fill, minmax(240px, 1fr))" gap="small-200">
            {group.products.map((p) => <ProductChip key={p.dbId} product={p} onRemove={() => onRemoveProduct(p.dbId)} />)}
          </s-grid>
        )}
        <ProductPicker existingIds={existingIds} onAdd={(shopifyProductId) => onAddProduct(shopifyProductId)} />
        <Sub>All products in this group share the same pool of reviews across your storefront.</Sub>
      </s-stack>
    </s-section>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function ReviewGroupsPage() {
  const { groups, isPro } = useLoaderData();
  const submit = useSubmit();
  const actionData = useActionData();
  const [newGroupName, setNewGroupName] = useState("");
  const t = useAdminT();
  useActionFeedback(actionData);

  const createGroup = () => {
    if (!newGroupName.trim()) return;
    const fd = new FormData();
    fd.append("actionType", "createGroup");
    fd.append("name", newGroupName.trim());
    submit(fd, { method: "post" });
    setNewGroupName("");
  };

  const addShopifyProduct = (groupId, shopifyProductId) => {
    const fd = new FormData();
    fd.append("actionType", "addShopifyProduct");
    fd.append("groupId", groupId);
    fd.append("shopifyProductId", shopifyProductId);
    submit(fd, { method: "post" });
  };

  const removeFromGroup = (productDbId) => {
    const fd = new FormData();
    fd.append("actionType", "removeFromGroup");
    fd.append("productDbId", productDbId);
    submit(fd, { method: "post" });
  };

  const deleteGroup = async (groupId) => {
    if (!(await confirmDialog("Products will become ungrouped but their reviews are kept.", { title: "Delete this group?", confirmLabel: "Delete", destructive: true }))) return;
    const fd = new FormData();
    fd.append("actionType", "deleteGroup");
    fd.append("groupId", groupId);
    submit(fd, { method: "post" });
  };

  const renameGroup = (groupId, name) => {
    const fd = new FormData();
    fd.append("actionType", "renameGroup");
    fd.append("groupId", groupId);
    fd.append("name", name);
    submit(fd, { method: "post" });
  };

  const paywall = (
    <AdvancedPaywall
      title="Product Grouping — Advanced Plan"
      description="Group products that belong together (variants, duplicate listings, bundles) so they share the same pool of reviews."
      features={[
        "Combine variants & duplicate listings",
        "Shared reviews across grouped products",
        "Unlimited groups",
        "Everything else in Advanced",
      ]}
      accentColor={BRAND.blue}
    />
  );
  if (!isPro) return paywall;

  return (
    <SettingsPage
      title="Product groups"
      advanced
      intro="Group products that belong together (variants, duplicate listings, bundles) so they share the same pool of reviews. Customers on any grouped product page see all reviews."
    >
      <Card title="Create a group" note="Create a group, then search and add any products from your Shopify store. Reviews left on any product in the group will appear on all of them. The first product added is marked Primary.">
        <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="end">
          <PTextField label={t.groupName} placeholder={t.groupNamePlaceholder} value={newGroupName} onInput={setNewGroupName} onEnter={createGroup} />
          <s-button variant="primary" icon="plus" disabled={flag(!newGroupName.trim())} onClick={createGroup}>{t.createGroup.replace(/^\+\s*/, "")}</s-button>
        </s-grid>
      </Card>
      {groups.length === 0 ? (
        <Card title="Your groups"><Empty title="No groups yet">{t.noGroups}</Empty></Card>
      ) : (
        groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            onAddProduct={(shopifyProductId) => addShopifyProduct(g.id, shopifyProductId)}
            onRemoveProduct={removeFromGroup}
            onDeleteGroup={() => deleteGroup(g.id)}
            onRename={(name) => renameGroup(g.id, name)}
          />
        ))
      )}
    </SettingsPage>
  );
}
