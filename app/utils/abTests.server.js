// Design A/B tests (see abTests.js). One running test per widget.
import db from "../db.server";
import { WIDGET_LABELS } from "./widgetStats.server";
import { AB_WIDGET_KEYS, AB_STYLES, compareArms, styleLabel } from "./abTests";

export class AbTestError extends Error {}

const AB_KEYS = new Set(AB_WIDGET_KEYS);
const STYLES = new Set(AB_STYLES.map((s) => s.value));
const MAX_RUNNING = 3;

// For the storefront (widget-defaults): the running test for this widget,
// only while the saved design is still design A. Never throws.
export async function storefrontAbTest(shop, widgetKey, savedStyle) {
  if (!AB_KEYS.has(widgetKey) || !savedStyle) return null;
  try {
    const test = await db.widgetAbTest.findFirst({
      where: { shop, widgetKey, status: "running" },
      select: { id: true, styleA: true, styleB: true },
    });
    if (!test || test.styleA !== savedStyle) return null;
    return { id: test.id, styleB: test.styleB };
  } catch {
    return null; // table not created yet
  }
}

const view = (t, savedStyles) => ({
  id: t.id,
  widgetKey: t.widgetKey,
  widgetLabel: WIDGET_LABELS[t.widgetKey] || t.widgetKey,
  styleA: t.styleA,
  styleB: t.styleB,
  styleALabel: styleLabel(t.styleA),
  styleBLabel: styleLabel(t.styleB),
  status: t.status,
  winner: t.winner,
  startedAt: t.startedAt,
  endedAt: t.endedAt,
  viewsA: t.viewsA, clicksA: t.clicksA, viewsB: t.viewsB, clicksB: t.clicksB,
  // The merchant changed the widget's saved design: storefront stopped the test.
  paused: t.status === "running" && savedStyles.get(t.widgetKey) !== t.styleA,
  result: compareArms(t),
});

// Tests for the Analytics page, plus the widgets a new test can start on.
export async function getAbTests(shop) {
  let tests;
  let widgets;
  try {
    [tests, widgets] = await Promise.all([
      db.widgetAbTest.findMany({ where: { shop }, orderBy: { startedAt: "desc" }, take: 20 }),
      db.widget.findMany({ where: { shop, widgetKey: { in: AB_WIDGET_KEYS } }, select: { widgetKey: true, defaultStyle: true } }),
    ]);
  } catch {
    return { available: false, running: [], ended: [], startable: [] };
  }
  const savedStyles = new Map(widgets.map((w) => [w.widgetKey, w.defaultStyle]));
  const running = tests.filter((t) => t.status === "running").map((t) => view(t, savedStyles));
  const ended = tests.filter((t) => t.status !== "running").slice(0, 5).map((t) => view(t, savedStyles));
  const busy = new Set(running.map((t) => t.widgetKey));
  const startable = running.length >= MAX_RUNNING ? [] : widgets
    .filter((w) => !busy.has(w.widgetKey) && w.defaultStyle)
    .map((w) => ({ key: w.widgetKey, label: WIDGET_LABELS[w.widgetKey] || w.widgetKey, style: w.defaultStyle, styleLabel: styleLabel(w.defaultStyle) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return { available: true, running, ended, startable, maxRunning: MAX_RUNNING };
}

export async function startAbTest(shop, widgetKey, styleB) {
  if (!AB_KEYS.has(widgetKey)) throw new AbTestError("This widget can't be tested.");
  if (!STYLES.has(styleB)) throw new AbTestError("Choose a design to test.");
  const widget = await db.widget.findUnique({ where: { shop_widgetKey: { shop, widgetKey } }, select: { defaultStyle: true } });
  if (!widget?.defaultStyle) throw new AbTestError("Open this widget's page in the app and save it once, then start the test.");
  if (widget.defaultStyle === styleB) throw new AbTestError("Design B must be different from the widget's current design.");
  const running = await db.widgetAbTest.findMany({ where: { shop, status: "running" }, select: { widgetKey: true } });
  if (running.some((t) => t.widgetKey === widgetKey)) throw new AbTestError("This widget already has a test running.");
  if (running.length >= MAX_RUNNING) throw new AbTestError(`Up to ${MAX_RUNNING} tests can run at once. End one first.`);
  return db.widgetAbTest.create({ data: { shop, widgetKey, styleA: widget.defaultStyle, styleB } });
}

// Ends a test; useB also saves design B as the widget's design.
export async function endAbTest(shop, id, { useB = false, now = new Date() } = {}) {
  const test = await db.widgetAbTest.findFirst({ where: { id: Number(id), shop, status: "running" } });
  if (!test) throw new AbTestError("This test has already ended.");
  if (useB) {
    await db.widget.update({ where: { shop_widgetKey: { shop, widgetKey: test.widgetKey } }, data: { defaultStyle: test.styleB } });
  }
  await db.widgetAbTest.updateMany({ where: { id: test.id, shop }, data: { status: "ended", winner: useB ? "b" : "a", endedAt: now } });
  return { ...test, status: "ended", winner: useB ? "b" : "a" };
}
