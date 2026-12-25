// In-memory stand-in for the Prisma models used by the Google Business
// Profile code. Supports only the query shapes that code uses: equality,
// { lt }, { gt }, { not }, { in }, { notIn }, OR, orderBy (one field),
// skip, take, select, and the compound unique `shop_reviewId`.

function matchValue(value, cond) {
  if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
    if ("lt" in cond && !(value != null && value < cond.lt)) return false;
    if ("gt" in cond && !(value != null && value > cond.gt)) return false;
    if ("lte" in cond && !(value != null && value <= cond.lte)) return false;
    if ("gte" in cond && !(value != null && value >= cond.gte)) return false;
    // MySQL's default collation compares case-insensitively.
    if ("contains" in cond && !(value != null && String(value).toLowerCase().includes(String(cond.contains).toLowerCase()))) return false;
    if ("startsWith" in cond && !(value != null && String(value).toLowerCase().startsWith(String(cond.startsWith).toLowerCase()))) return false;
    if ("not" in cond && (cond.not === null ? value == null : value === cond.not)) return false;
    if ("in" in cond && !cond.in.includes(value)) return false;
    if ("notIn" in cond && cond.notIn.includes(value)) return false;
    return true;
  }
  return value === cond;
}

function matches(row, where = {}) {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "OR") return cond.some((w) => matches(row, w));
    if (key === "AND") return cond.every((w) => matches(row, w));
    // Compound unique keys like shop_widgetKey_day: { shop, widgetKey, day }.
    if (key.includes("_") && !(key in row) && cond && typeof cond === "object" && !(cond instanceof Date)) {
      return Object.entries(cond).every(([k, v]) => (v instanceof Date ? +row[k] === +v : row[k] === v));
    }
    return matchValue(row[key], cond);
  });
}

function project(row, select) {
  if (!row || !select) return row ? { ...row } : row;
  return Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, row[k]]));
}

// Prisma-style writes: { field: { increment: n } } adds to the current value.
function applyData(row, data) {
  for (const [k, v] of Object.entries(data)) {
    row[k] = v !== null && typeof v === "object" && "increment" in v ? (row[k] || 0) + v.increment : v;
  }
  return row;
}

function model(name, { defaults = () => ({}), failCreate } = {}) {
  let rows = [];
  let nextId = 1;
  const api = {
    _rows: () => rows,
    _reset: () => { rows = []; nextId = 1; },
    _seed: (list) => { rows = list.map((r) => ({ id: nextId++, ...defaults(), ...r })); },
    async findUnique({ where, select }) {
      return project(rows.find((r) => matches(r, where)) || null, select);
    },
    async findMany({ where, orderBy, skip = 0, take, select } = {}) {
      let list = rows.filter((r) => matches(r, where));
      if (orderBy) {
        const [field, dir] = Object.entries(orderBy)[0];
        list = [...list].sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : a.id - b.id) * (dir === "desc" ? -1 : 1));
      }
      list = list.slice(skip, take != null ? skip + take : undefined);
      return list.map((r) => project(r, select));
    },
    async findFirst({ where, select } = {}) {
      return project(rows.find((r) => matches(r, where)) || null, select);
    },
    async updateMany({ where, data }) {
      const list = rows.filter((r) => matches(r, where));
      list.forEach((r) => Object.assign(applyData(r, data), { updatedAt: new Date() }));
      return { count: list.length };
    },
    async createMany({ data }) {
      if (failCreate?.()) throw new Error(`Table ${name} does not exist`);
      data.forEach((d) => rows.push({ id: nextId++, ...defaults(), ...d }));
      return { count: data.length };
    },
    async groupBy({ by, where, _count }) {
      const groups = new Map();
      for (const r of rows.filter((x) => matches(x, where))) {
        const key = JSON.stringify(by.map((b) => r[b]));
        if (!groups.has(key)) groups.set(key, { ...Object.fromEntries(by.map((b) => [b, r[b]])), _count: Object.fromEntries(Object.keys(_count || {}).map((k) => [k, 0])) });
        const g = groups.get(key);
        for (const k of Object.keys(_count || {})) g._count[k] += 1;
      }
      return [...groups.values()];
    },
    async count({ where } = {}) {
      return rows.filter((r) => matches(r, where)).length;
    },
    async create({ data }) {
      if (failCreate?.()) throw new Error(`Table ${name} does not exist`);
      const row = { id: nextId++, ...defaults(), ...data };
      rows.push(row);
      return { ...row };
    },
    async update({ where, data }) {
      const row = rows.find((r) => matches(r, where));
      if (!row) throw new Error(`${name}.update: record not found`);
      Object.assign(row, data);
      return { ...row };
    },
    async upsert({ where, update, create }) {
      const row = rows.find((r) => matches(r, where));
      if (row) {
        applyData(row, update);
        return { ...row };
      }
      return api.create({ data: create });
    },
    async delete({ where }) {
      const row = rows.find((r) => matches(r, where));
      if (!row) throw new Error(`${name}.delete: record not found`);
      rows = rows.filter((r) => r !== row);
      return row;
    },
    async deleteMany({ where } = {}) {
      const before = rows.length;
      rows = rows.filter((r) => !matches(r, where));
      return { count: before - rows.length };
    },
  };
  return api;
}

export function createFakeDb() {
  const flags = { syncLogMissing: false, reviewEventMissing: false };
  const db = {
    _flags: flags,
    googleOAuthState: model("googleOAuthState", { defaults: () => ({ createdAt: new Date() }) }),
    googleBusinessConnection: model("googleBusinessConnection", {
      defaults: () => ({ connected: false, accountId: null, locationId: null, locationName: null, lastSyncedAt: null, lastSyncError: null }),
    }),
    googleFullReview: model("googleFullReview"),
    review: model("review", { defaults: () => ({ status: "pending", source: "storefront", reply: null, mediaUrl: null, mediaType: null, title: null, email: null, tags: null, hideReason: null, createdAt: new Date(), updatedAt: new Date() }) }),
    reviewEvent: model("reviewEvent", { defaults: () => ({ before: null, after: null, note: null, createdAt: new Date() }), failCreate: () => flags.reviewEventMissing }),
    widget: model("widget"),
    product: model("product"),
    store: model("store"),
    aiInsightReport: model("aiInsightReport"),
    aiTopicReport: model("aiTopicReport"),
    widgetStat: model("widgetStat", { defaults: () => ({ views: 0, clicks: 0 }) }),
    widgetSpeed: model("widgetSpeed"),
    storeLink: model("storeLink", { defaults: () => ({ publish: true, createdAt: new Date(), lastSyncedAt: null, lastResult: null }) }),
    storeLinkCode: model("storeLinkCode"),
    syncedReview: model("syncedReview"),
    widgetTemplate: model("widgetTemplate", { defaults: () => ({ isDefault: false, createdAt: new Date(), updatedAt: new Date() }) }),
    widgetAbTest: model("widgetAbTest", { defaults: () => ({ status: "running", winner: null, viewsA: 0, clicksA: 0, viewsB: 0, clicksB: 0, startedAt: new Date(), endedAt: null }) }),
    reviewRequestSetting: model("reviewRequestSetting", { defaults: () => ({ enabled: false, delayDays: 7, askForMedia: true, startedAt: null, checkedUntil: null, lastRunAt: null, lastError: null }) }),
    reviewRequest: model("reviewRequest", { defaults: () => ({ status: "pending", note: null, sentAt: null, customer: "", createdAt: new Date() }) }),
    reviewCoupon: model("reviewCoupon", { defaults: () => ({ enabled: false, code: "", message: null, mediaOnly: false }) }),
    integration: model("integration", { defaults: () => ({ connected: false }) }),
    shopPlan: model("shopPlan", { defaults: () => ({ plan: "free", status: "active", subscriptionId: null }) }),
    googleSyncLog: model("googleSyncLog", {
      defaults: () => ({ startedAt: new Date(), imported: 0, removed: 0, error: null, finishedAt: null }),
      failCreate: () => flags.syncLogMissing,
    }),
  };
  db._reset = () => {
    flags.syncLogMissing = false;
    flags.reviewEventMissing = false;
    for (const key of Object.keys(db)) if (db[key]?._reset) db[key]._reset();
  };
  return db;
}
