// Storefront widget views and clicks (sent by extensions/.../tr-track.js
// through the app proxy). Stored as one row per shop, widget and day — counts
// only, nothing about the shopper.
import db from "../db.server";
import { WIDGETS } from "./widgetCatalog";

const EXTRA_LABELS = { product_reviews: "Product page reviews" };
export const WIDGET_LABELS = {
  ...Object.fromEntries(WIDGETS.map((w) => [w.key, w.title])),
  ...EXTRA_LABELS,
};
const TRACKED = new Set(Object.keys(WIDGET_LABELS));
const MAX_EVENTS = 20;
const MAX_PER_WIDGET = 5; // per request: a page rarely shows one widget more often
const DAY_MS = 24 * 60 * 60 * 1000;

export const utcDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

// events: [[widgetKey, "v" | "c", abTestId?, "a" | "b"?], ...]. Unknown
// widgets and kinds are ignored. The optional A/B part adds the event to
// that design test's counts (only while the test is running).
export async function recordWidgetEvents(shop, events, now = new Date()) {
  if (!shop || !Array.isArray(events)) return { saved: 0 };
  const counts = new Map();
  const abCounts = new Map();
  const bump = (map, key, kind) => {
    const c = map.get(key) || { views: 0, clicks: 0 };
    if (kind === "v" && c.views < MAX_PER_WIDGET) c.views++;
    if (kind === "c" && c.clicks < MAX_PER_WIDGET) c.clicks++;
    map.set(key, c);
  };
  for (const ev of events.slice(0, MAX_EVENTS)) {
    if (!Array.isArray(ev)) continue;
    const [key, kind, abId, arm] = ev;
    if (typeof key !== "string" || !TRACKED.has(key) || (kind !== "v" && kind !== "c")) continue;
    bump(counts, key, kind);
    if (Number.isInteger(abId) && abId > 0 && (arm === "a" || arm === "b")) bump(abCounts, `${abId}:${arm}`, kind);
  }
  for (const [ref, c] of abCounts) {
    const [id, arm] = ref.split(":");
    const data = arm === "b"
      ? { viewsB: { increment: c.views }, clicksB: { increment: c.clicks } }
      : { viewsA: { increment: c.views }, clicksA: { increment: c.clicks } };
    try {
      await db.widgetAbTest.updateMany({ where: { id: Number(id), shop, status: "running" }, data });
    } catch {
      break; // table not created yet
    }
  }
  const day = utcDay(now);
  let saved = 0;
  for (const [widgetKey, c] of counts) {
    try {
      await db.widgetStat.upsert({
        where: { shop_widgetKey_day: { shop, widgetKey, day } },
        update: { views: { increment: c.views }, clicks: { increment: c.clicks } },
        create: { shop, widgetKey, day, views: c.views, clicks: c.clicks },
      });
      saved++;
    } catch {
      return { saved }; // table not created yet (before `prisma db push`): counting is optional
    }
  }
  return { saved };
}

const rate = (clicks, views) => (views ? Math.round((clicks / views) * 1000) / 10 : null);

// Views, clicks and click rate per widget for the last `days` days
// (today included) and the same number of days before that.
export async function getWidgetStats(shop, { days = 30, now = new Date() } = {}) {
  const since = new Date(utcDay(now).getTime() - (days - 1) * DAY_MS);
  const prevSince = new Date(since.getTime() - days * DAY_MS);
  let rows;
  try {
    rows = await db.widgetStat.findMany({
      where: { shop, day: { gte: prevSince } },
      select: { widgetKey: true, day: true, views: true, clicks: true },
    });
  } catch {
    return { available: false, widgets: [], totals: null };
  }
  const byKey = new Map();
  for (const r of rows) {
    const w = byKey.get(r.widgetKey) || { widgetKey: r.widgetKey, views: 0, clicks: 0, prevViews: 0, prevClicks: 0 };
    if (new Date(r.day) >= since) {
      w.views += r.views;
      w.clicks += r.clicks;
    } else {
      w.prevViews += r.views;
      w.prevClicks += r.clicks;
    }
    byKey.set(r.widgetKey, w);
  }
  const widgets = [...byKey.values()]
    .filter((w) => w.views || w.clicks || w.prevViews || w.prevClicks)
    .map((w) => ({
      ...w,
      label: WIDGET_LABELS[w.widgetKey] || w.widgetKey,
      clickRate: rate(w.clicks, w.views),
      prevClickRate: rate(w.prevClicks, w.prevViews),
    }))
    .sort((a, b) => b.views - a.views || b.clicks - a.clicks || a.label.localeCompare(b.label));
  const sum = (k) => widgets.reduce((n, w) => n + w[k], 0);
  const totals = { views: sum("views"), clicks: sum("clicks"), prevViews: sum("prevViews"), prevClicks: sum("prevClicks") };
  totals.clickRate = rate(totals.clicks, totals.views);
  totals.prevClickRate = rate(totals.prevClicks, totals.prevViews);
  return { available: true, widgets, totals };
}

// ── Speed (1 in 10 page views) ─────────────────────────────────────────────
const SLOW_MS = 1000;
const num = (v, max) => (Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);

// body: { api: [ms, ...], files, bytes, ms } from tr-track.js.
export async function recordWidgetSpeed(shop, body, now = new Date()) {
  if (!shop || !body || typeof body !== "object") return { saved: false };
  const api = (Array.isArray(body.api) ? body.api : []).slice(0, 10).map((v) => num(v, 60000)).filter((v) => v != null);
  const files = num(body.files, 100) || 0;
  const bytes = files ? num(body.bytes, 20 * 1024 * 1024) || 0 : 0;
  const fileMs = files ? num(body.ms, 60000) || 0 : 0;
  if (!api.length && !files) return { saved: false };
  const add = {
    samples: 1,
    apiCount: api.length,
    apiMsTotal: api.reduce((a, b) => a + b, 0),
    apiSlow: api.filter((v) => v > SLOW_MS).length,
    fileSamples: files ? 1 : 0,
    bytesTotal: bytes,
    fileMsTotal: fileMs,
  };
  const day = utcDay(now);
  try {
    await db.widgetSpeed.upsert({
      where: { shop_day: { shop, day } },
      update: Object.fromEntries(Object.entries(add).map(([k, v]) => [k, { increment: v }])),
      create: { shop, day, ...add },
    });
    return { saved: true };
  } catch {
    return { saved: false }; // table not created yet
  }
}

function speedSummary(rows) {
  const t = rows.reduce((acc, r) => {
    for (const k of ["samples", "apiCount", "apiMsTotal", "apiSlow", "fileSamples", "bytesTotal", "fileMsTotal"]) acc[k] += r[k] || 0;
    return acc;
  }, { samples: 0, apiCount: 0, apiMsTotal: 0, apiSlow: 0, fileSamples: 0, bytesTotal: 0, fileMsTotal: 0 });
  return {
    samples: t.samples,
    requests: t.apiCount,
    avgApiMs: t.apiCount ? Math.round(t.apiMsTotal / t.apiCount) : null,
    slowShare: t.apiCount ? Math.round((t.apiSlow / t.apiCount) * 1000) / 10 : null,
    avgKb: t.fileSamples ? Math.round(t.bytesTotal / t.fileSamples / 1024) : null,
    avgFileMs: t.fileSamples ? Math.round(t.fileMsTotal / t.fileSamples) : null,
  };
}

export const SPEED_MIN_SAMPLES = 20;

// Fast / OK / Slow from the average review request time and the share of
// slow ones; null until there are enough measured page views.
export function speedVerdict(s) {
  if (!s || s.samples < SPEED_MIN_SAMPLES || s.avgApiMs == null) return null;
  if (s.avgApiMs <= 600 && s.slowShare <= 5) return "fast";
  if (s.avgApiMs <= 1200 && s.slowShare <= 20) return "ok";
  return "slow";
}

export async function getWidgetSpeed(shop, { days = 30, now = new Date() } = {}) {
  const since = new Date(utcDay(now).getTime() - (days - 1) * DAY_MS);
  const prevSince = new Date(since.getTime() - days * DAY_MS);
  let rows;
  try {
    rows = await db.widgetSpeed.findMany({ where: { shop, day: { gte: prevSince } } });
  } catch {
    return { available: false };
  }
  const current = speedSummary(rows.filter((r) => new Date(r.day) >= since));
  const previous = speedSummary(rows.filter((r) => new Date(r.day) < since));
  return { available: true, current, previous, verdict: speedVerdict(current) };
}
