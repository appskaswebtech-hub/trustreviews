// Page Builder editor (My Custom Design): blocks on the left, the real
// design in the middle, settings on the right. Saves the same `blocks` JSON
// the storefront renderer (custom-template.js) already reads, so designs
// saved before this editor keep working.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BLOCK_DEFS, PALETTE_GROUPS, SPACING_DEF, STYLE_DEF, TYPO_DEF, WIDGET_BLOCKS } from "../../utils/builderBlocks";
import { confirmDialog, notify } from "../../utils/dialogs";
import BlockView, { BuilderDataContext, DeviceContext, ListStateProvider, WidgetsContext } from "./BlockView";
import { TrCards } from "./trCards";
import { Color, Field, PropControl, Range, Select, TextArea, Toggle } from "./Fields";
import { BUILDER_CSS } from "./builderCss";
import { TrDesign } from "./trDesign";
import PreviewFrame from "./PreviewFrame";

const DEVICES = [
  { key: "desktop", label: "Desktop", width: 1000, hide: "hideDesktop" },
  { key: "tablet", label: "Tablet", width: 768, hide: "hideTablet" },
  { key: "mobile", label: "Mobile", width: 390, hide: "hideMobile" },
];
const ZOOMS = [50, 67, 80, 90, 100, 110, 125];
const SAVED_KEY = "trustReviews.builder.savedBlocks";
const STYLE_KEYS = [...Object.keys(SPACING_DEF), ...Object.keys(STYLE_DEF), ...Object.keys(TYPO_DEF)];

let seq = 0;
const newId = () => `b${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function makeBlock(type) {
  const def = BLOCK_DEFS[type];
  const block = { id: newId(), type, settings: { ...SPACING_DEF, ...STYLE_DEF, ...def.defaults } };
  if (def.isContainer) block.columns = Array.from({ length: def.colCount }, () => []);
  return block;
}

// Same block with new ids (for duplicate, paste and saved blocks).
function cloneBlock(b) {
  return { ...b, id: newId(), settings: { ...b.settings }, ...(b.columns ? { columns: b.columns.map((c) => c.map(cloneBlock)) } : {}) };
}

function blockWith(type, settings = {}, columns) {
  const b = makeBlock(type);
  Object.assign(b.settings, settings);
  if (columns) b.columns = columns;
  return b;
}

// Starting points in the Saved tab.
const TEMPLATES = [
  {
    id: "product", name: "Product page", description: "Summary, filters and a card grid",
    build: () => [
      blockWith("heading", { text: "Customer reviews" }),
      blockWith("two_col", {}, [[makeBlock("summary")], [makeBlock("progress_bars")]]),
      blockWith("two_col", { alignItems: "center" }, [[makeBlock("filter")], [blockWith("sort", { align: "right" })]]),
      makeBlock("review_list"),
      blockWith("write_review", { align: "center" }),
    ],
  },
  {
    id: "slider", name: "Homepage slider", description: "Centred heading with a slider",
    build: () => [
      blockWith("heading", { text: "What our customers say", textAlign: "center" }),
      blockWith("summary", { align: "center", style: "badge" }),
      makeBlock("slider"),
    ],
  },
  {
    id: "proof", name: "Social proof", description: "Stats, one big quote and photos",
    build: () => [
      makeBlock("stats_row"),
      makeBlock("testimonial"),
      makeBlock("photo_grid"),
      blockWith("button_group", { align: "center" }),
    ],
  },
  {
    id: "faq", name: "Reviews and FAQ", description: "Reviews beside common questions",
    build: () => [
      blockWith("two_col", { gap: 32 }, [
        [blockWith("heading", { text: "Reviews", fontSize: 22 }), makeBlock("summary"), blockWith("review_list", { columns: 1, perPage: 3 })],
        [blockWith("heading", { text: "Questions", fontSize: 22 }), makeBlock("accordion")],
      ]),
    ],
  },
];

const defaultBlocks = () => TEMPLATES[0].build();

// Style and Advanced edits made on tablet or mobile are kept for that size
// only (settings.responsive). These always apply to every size.
const ALL_SIZES_KEYS = ["hideDesktop", "hideTablet", "hideMobile", "customCss", "hover", "responsive"];

// ── Tree helpers. A location is { parentId, colIdx, index }; parentId null = top level.
function locate(blocks, id) {
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].id === id) return { parentId: null, colIdx: null, index: i };
    const cols = blocks[i].columns || [];
    for (let c = 0; c < cols.length; c++) {
      const j = cols[c].findIndex((x) => x.id === id);
      if (j >= 0) return { parentId: blocks[i].id, colIdx: c, index: j };
    }
  }
  return null;
}
function findBlock(blocks, id) {
  for (const b of blocks) {
    if (b.id === id) return b;
    for (const col of b.columns || []) { const f = col.find((x) => x.id === id); if (f) return f; }
  }
  return null;
}
function listAt(blocks, parentId, colIdx) {
  if (!parentId) return blocks;
  const p = blocks.find((b) => b.id === parentId);
  return p?.columns?.[colIdx] || null;
}
function withList(blocks, parentId, colIdx, fn) {
  if (!parentId) return fn([...blocks]);
  return blocks.map((b) => (b.id !== parentId ? b : { ...b, columns: b.columns.map((c, i) => (i === colIdx ? fn([...c]) : c)) }));
}
function removeBlock(blocks, id) {
  const loc = locate(blocks, id);
  if (!loc) return blocks;
  return withList(blocks, loc.parentId, loc.colIdx, (l) => { l.splice(loc.index, 1); return l; });
}
function insertBlock(blocks, at, block) {
  if (at.parentId && BLOCK_DEFS[block.type]?.isContainer) at = { parentId: null, index: blocks.findIndex((b) => b.id === at.parentId) + 1 };
  return withList(blocks, at.parentId, at.colIdx, (l) => { l.splice(Math.max(0, Math.min(at.index ?? l.length, l.length)), 0, block); return l; });
}
function replaceBlock(blocks, id, fn) {
  const loc = locate(blocks, id);
  if (!loc) return blocks;
  return withList(blocks, loc.parentId, loc.colIdx, (l) => { l[loc.index] = fn(l[loc.index]); return l; });
}
function moveBlockTo(blocks, id, at) {
  const block = findBlock(blocks, id);
  const from = locate(blocks, id);
  if (!block || !from) return blocks;
  if (at.parentId === id) return blocks;
  if (at.parentId && BLOCK_DEFS[block.type]?.isContainer) return blocks;
  let index = at.index;
  if (from.parentId === (at.parentId || null) && from.colIdx === (at.colIdx ?? null) && from.index < index) index -= 1;
  return insertBlock(removeBlock(blocks, id), { ...at, index }, block);
}
function forEachBlock(blocks, fn) {
  blocks.forEach((b) => { fn(b); (b.columns || []).forEach((c) => c.forEach(fn)); });
}

function readSaved() {
  try { const v = JSON.parse(window.localStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

const Icon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  back: <path d="M12 4l-6 6 6 6" />,
  left: <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M8 4v12" /></>,
  right: <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M12 4v12" /></>,
  desktop: <><rect x="3" y="4" width="14" height="9" rx="1.5" /><path d="M7 16h6M10 13v3" /></>,
  tablet: <><rect x="5" y="3" width="10" height="14" rx="1.5" /><path d="M9 14.5h2" /></>,
  mobile: <><rect x="6.5" y="3" width="7" height="14" rx="1.5" /><path d="M9.3 14.5h1.4" /></>,
  undo: <path d="M7 6L4 9l3 3M4 9h8a4 4 0 010 8h-2" />,
  redo: <path d="M13 6l3 3-3 3M16 9H8a4 4 0 000 8h2" />,
  code: <path d="M7 6l-4 4 4 4M13 6l4 4-4 4" />,
  up: <path d="M10 15V5M6 9l4-4 4 4" />,
  down: <path d="M10 5v10M6 11l4 4 4-4" />,
  plus: <path d="M10 4v12M4 10h12" />,
  copy: <><rect x="7" y="7" width="9" height="9" rx="1.5" /><path d="M4 13V5.5A1.5 1.5 0 015.5 4H13" /></>,
  trash: <path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" />,
  more: <><circle cx="5" cy="10" r=".8" fill="currentColor" /><circle cx="10" cy="10" r=".8" fill="currentColor" /><circle cx="15" cy="10" r=".8" fill="currentColor" /></>,
  eye: <><path d="M2.5 10S5.5 4.5 10 4.5 17.5 10 17.5 10 14.5 15.5 10 15.5 2.5 10 2.5 10z" /><circle cx="10" cy="10" r="2.3" /></>,
  eyeOff: <><path d="M3 3l14 14M8.3 5A7.7 7.7 0 0110 4.5c4.5 0 7.5 5.5 7.5 5.5a13 13 0 01-2.2 2.8M5.6 6.6A12.6 12.6 0 002.5 10s3 5.5 7.5 5.5a7 7 0 003-.7" /></>,
  drag: <><circle cx="7.5" cy="5" r=".9" fill="currentColor" /><circle cx="12.5" cy="5" r=".9" fill="currentColor" /><circle cx="7.5" cy="10" r=".9" fill="currentColor" /><circle cx="12.5" cy="10" r=".9" fill="currentColor" /><circle cx="7.5" cy="15" r=".9" fill="currentColor" /><circle cx="12.5" cy="15" r=".9" fill="currentColor" /></>,
};

// Line icons for the block tiles and layers.
const BLOCK_ICON_PATHS = {
  section: <rect x="3" y="4" width="14" height="12" rx="2" />,
  two_col: <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M10 4v12" /></>,
  three_col: <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M7.7 4v12M12.3 4v12" /></>,
  spacer: <path d="M10 3v14M7 6l3-3 3 3M7 14l3 3 3-3" />,
  divider: <path d="M3 10h14" />,
  heading: <path d="M5.5 4v12M14.5 4v12M5.5 10h9" />,
  paragraph: <path d="M4 5h12M4 9h12M4 13h8" />,
  button: <rect x="3" y="7" width="14" height="6" rx="3" />,
  image: <><rect x="3" y="4" width="14" height="12" rx="1.5" /><circle cx="7.5" cy="8.5" r="1.3" /><path d="M4 15l4-4 3 3 2-2 3 3" /></>,
  video: <><rect x="3" y="5" width="14" height="10" rx="1.5" /><path d="M8.8 8v4l3.4-2z" /></>,
  accordion: <><rect x="3" y="3.5" width="14" height="5" rx="1.2" /><rect x="3" y="11.5" width="14" height="5" rx="1.2" /></>,
  popup: <><rect x="3" y="4" width="14" height="12" rx="1.5" /><rect x="6.5" y="7.5" width="7" height="5" rx="1" /></>,
  custom_html: <path d="M7 6l-4 4 4 4M13 6l4 4-4 4" />,
  summary: <path d="M10 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.2l5-.7z" />,
  progress_bars: <path d="M4 6h12M4 10h8M4 14h5" />,
  stats_row: <path d="M5 16V10M10 16V5M15 16v-4" />,
  review_list: <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>,
  slider: <><rect x="6" y="5" width="8" height="10" rx="1.5" /><path d="M3 8v4M17 8v4" /></>,
  testimonial: <path d="M4 14V10a4 4 0 014-4M11 14V10a4 4 0 014-4M4 14h3v-3H4M11 14h3v-3h-3" />,
  photo_grid: <><rect x="3" y="3" width="4" height="4" rx=".6" /><rect x="8" y="3" width="4" height="4" rx=".6" /><rect x="13" y="3" width="4" height="4" rx=".6" /><rect x="3" y="8" width="4" height="4" rx=".6" /><rect x="8" y="8" width="4" height="4" rx=".6" /><rect x="13" y="8" width="4" height="4" rx=".6" /></>,
  filter: <path d="M3 5h14l-5.5 6v5l-3-1.5V11z" />,
  sort: <path d="M6 4v12M3 13l3 3 3-3M14 16V4M11 7l3-3 3 3" />,
  search: <><circle cx="9" cy="9" r="5" /><path d="M13 13l4 4" /></>,
  write_review: <path d="M4 16l1-4 8-8 3 3-8 8zM11 6l3 3" />,
  button_group: <><rect x="2" y="7" width="7" height="6" rx="2" /><rect x="11" y="7" width="7" height="6" rx="2" /></>,
  trust_badge: <path d="M10 3l6 2v5c0 4-3 6-6 7-3-1-6-3-6-7V5zM7.5 10l2 2 3.5-3.5" />,
  widget: <><rect x="3" y="3" width="14" height="14" rx="3" /><path d="M10 6.5l1.1 2.2 2.4.4-1.7 1.7.4 2.4-2.2-1.2-2.2 1.2.4-2.4-1.7-1.7 2.4-.4z" /></>,
};
const BlockIcon = ({ type, size = 16 }) => <Icon d={BLOCK_ICON_PATHS[type] || BLOCK_ICON_PATHS.section} size={size} />;

function useNarrow(limit = 1100) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${limit}px)`);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [limit]);
  return narrow;
}

// Settings a new app-widget block starts with (Customer Quotes Slider: its small line).
const widgetStart = (widgetKey) => (widgetKey === "quote_cards_slider" ? { widgetKey, subheading: "Real customers" } : { widgetKey });

export default function BuilderEditor({ template, onSave, onBack, previewData, widgets = {}, saveError, saving }) {
  const [blocks, setBlocksRaw] = useState(() => {
    const ex = template?.blocks;
    return Array.isArray(ex) && ex.length ? ex.map((b) => ({ ...b, id: b.id || newId() })) : defaultBlocks();
  });
  const [name, setName] = useState(template?.name || "My design");
  const [css, setCss] = useState(template?.customCss || "");
  const [js, setJs] = useState(template?.customJs || "");
  const [codeTab, setCodeTab] = useState("css");
  const [jsErrors, setJsErrors] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [device, setDevice] = useState("desktop");
  const [zoom, setZoom] = useState(80);
  const [leftTab, setLeftTab] = useState("blocks");
  const [rightTab, setRightTab] = useState("content");
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [menu, setMenu] = useState(null); // { x, y, id }
  const [query, setQuery] = useState("");
  const [savedBlocks, setSavedBlocks] = useState([]);
  const [clip, setClip] = useState(null);
  const [styleClip, setStyleClip] = useState(null);
  const [editingText, setEditingText] = useState(null);
  const [dropAt, setDropAt] = useState(null); // location key while dragging
  const narrow = useNarrow();

  // Undo / redo. Edits within 600ms of each other (typing, sliders) are one step.
  const past = useRef([]);
  const future = useRef([]);
  const lastPush = useRef(0);
  const [, force] = useState(0);
  const setBlocks = useCallback((next, { group = false } = {}) => {
    setBlocksRaw((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      if (value === prev) return prev;
      const now = Date.now();
      if (!(group && now - lastPush.current < 600)) {
        past.current.push(prev);
        if (past.current.length > 80) past.current.shift();
      }
      lastPush.current = group ? now : 0;
      future.current = [];
      return value;
    });
    force((n) => n + 1);
  }, []);
  const undo = () => { if (!past.current.length) return; setBlocksRaw((cur) => { future.current.push(cur); return past.current.pop(); }); lastPush.current = 0; force((n) => n + 1); };
  const redo = () => { if (!future.current.length) return; setBlocksRaw((cur) => { past.current.push(cur); return future.current.pop(); }); lastPush.current = 0; force((n) => n + 1); };

  const savedSnap = useRef(null);
  if (savedSnap.current === null) savedSnap.current = JSON.stringify({ name, blocks, css, js });
  const dirty = JSON.stringify({ name, blocks, css, js }) !== savedSnap.current;

  useEffect(() => { setSavedBlocks(readSaved()); }, []);
  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const selected = selectedId ? findBlock(blocks, selectedId) : null;
  const deviceInfo = DEVICES.find((d) => d.key === device);

  // ── Actions
  function addBlock(type, at, preset) {
    const b = makeBlock(type);
    if (preset) Object.assign(b.settings, preset);
    let target = at;
    if (!target) {
      const sel = selected && locate(blocks, selected.id);
      if (selected && BLOCK_DEFS[selected.type]?.isContainer && !BLOCK_DEFS[type].isContainer) target = { parentId: selected.id, colIdx: 0, index: (selected.columns?.[0] || []).length };
      else if (sel) target = { ...sel, index: sel.index + 1 };
      else target = { parentId: null, index: blocks.length };
    }
    setBlocks((prev) => insertBlock(prev, target, b));
    setSelectedId(b.id);
    if (narrow) setLeftTab("settings");
  }
  function insertCopy(block, afterId) {
    const copy = cloneBlock(block);
    setBlocks((prev) => {
      const loc = afterId && locate(prev, afterId);
      return insertBlock(prev, loc ? { ...loc, index: loc.index + 1 } : { parentId: null, index: prev.length }, copy);
    });
    setSelectedId(copy.id);
  }
  function del(id) { setBlocks((prev) => removeBlock(prev, id)); if (selectedId === id) setSelectedId(null); }
  function move(id, dir) {
    setBlocks((prev) => {
      const loc = locate(prev, id);
      if (!loc) return prev;
      const list = listAt(prev, loc.parentId, loc.colIdx);
      const to = loc.index + dir;
      if (to < 0 || to >= list.length) return prev;
      return withList(prev, loc.parentId, loc.colIdx, (l) => { const [m] = l.splice(loc.index, 1); l.splice(to, 0, m); return l; });
    });
  }
  // device: "tablet" or "mobile" keeps the change for that screen size only.
  function patch(id, values, group = true, device) {
    setBlocks((prev) => replaceBlock(prev, id, (b) => {
      const st = { ...b.settings };
      const forSize = device && device !== "desktop" ? {} : null;
      Object.entries(values).forEach(([k, v]) => {
        if (forSize && !ALL_SIZES_KEYS.includes(k)) forSize[k] = v;
        else st[k] = v;
      });
      if (forSize && Object.keys(forSize).length) {
        const r = { ...(st.responsive || {}) };
        r[device] = { ...(r[device] || {}), ...forSize };
        st.responsive = r;
      }
      return { ...b, settings: st };
    }), { group });
  }
  function resetSize(id, device) {
    setBlocks((prev) => replaceBlock(prev, id, (b) => {
      const r = { ...(b.settings?.responsive || {}) };
      delete r[device];
      return { ...b, settings: { ...b.settings, responsive: Object.keys(r).length ? r : undefined } };
    }));
  }
  function toggleHidden(id, key = deviceInfo.hide) {
    const b = findBlock(blocks, id);
    if (b) patch(id, { [key]: !b.settings?.[key] }, false);
  }
  function copyStyle(id) {
    const b = findBlock(blocks, id);
    if (!b) return;
    const s = {};
    [...STYLE_KEYS, "hover", "responsive", "customCss"].forEach((k) => { if (b.settings[k] !== undefined) s[k] = b.settings[k]; });
    setStyleClip(s);
    notify("Style copied");
  }
  function resetStyle(id) {
    const b = findBlock(blocks, id);
    if (!b) return;
    const base = { ...SPACING_DEF, ...STYLE_DEF, ...BLOCK_DEFS[b.type].defaults };
    const s = { hover: undefined, responsive: undefined, customCss: undefined };
    STYLE_KEYS.forEach((k) => { s[k] = base[k]; });
    patch(id, s, false);
  }
  function saveReusable(id) {
    const b = findBlock(blocks, id);
    if (!b) return;
    const list = [{ key: newId(), name: BLOCK_DEFS[b.type]?.label || b.type, block: b }, ...readSaved()].slice(0, 40);
    try { window.localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { notify("Could not save the block in this browser.", { isError: true }); return; }
    setSavedBlocks(list);
    notify("Saved. Find it in the Saved tab.");
  }
  function removeReusable(key) {
    const list = readSaved().filter((x) => x.key !== key);
    try { window.localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
    setSavedBlocks(list);
  }
  async function applyTemplate(t) {
    if (blocks.length && !(await confirmDialog(`Replace the current blocks with "${t.name}"? Undo brings them back.`, { title: "Use template?", confirmLabel: "Replace" }))) return;
    setBlocks(t.build().map((b) => ({ ...b, id: b.id || newId() })));
    setSelectedId(null);
  }
  function applyTheme(kind, value) {
    setBlocks((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      forEachBlock(next, (b) => {
        const s = b.settings || (b.settings = {});
        if (kind === "star" && "accentColor" in (BLOCK_DEFS[b.type]?.defaults || {}) && ["summary", "progress_bars", "review_list", "slider", "filter"].includes(b.type)) s.accentColor = value;
        if (kind === "button") {
          if (b.type === "write_review" || b.type === "button") s.bg = value;
          if (b.type === "button_group") { s.btn1Bg = value; s.btn2Border = value; s.btn2Color = value; }
          if (b.type === "popup") s.triggerBg = value;
        }
        if (kind === "font" && BLOCK_DEFS[b.type]?.hasTypo) s.fontFamily = value;
        if (kind === "text" && BLOCK_DEFS[b.type]?.hasTypo) s.color = value;
      });
      return next;
    });
  }
  function save(publish) {
    onSave(name, blocks, { publish, css, js });
    savedSnap.current = JSON.stringify({ name, blocks, css, js });
    force((n) => n + 1);
  }
  async function back() {
    if (dirty && !(await confirmDialog("You have unsaved changes. Leave without saving?", { title: "Unsaved changes", confirmLabel: "Leave", destructive: true }))) return;
    onBack();
  }

  // Keyboard: undo/redo, copy/paste/duplicate/delete the selected block.
  useEffect(() => {
    function onKey(e) {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (e.key === "Escape") { setMenu(null); if (previewing) setPreviewing(false); return; }
      if (!selected || previewing) return;
      if (mod && e.key.toLowerCase() === "c") { setClip(selected); notify("Copied"); }
      else if (mod && e.key.toLowerCase() === "v" && clip) { e.preventDefault(); insertCopy(clip, selected.id); }
      else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); insertCopy(selected, selected.id); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); del(selected.id); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Drag and drop. Data: "tr/new" = block type, "tr/move" = block id, "tr/saved" = saved key.
  function onDragOverAt(e, at) {
    e.preventDefault();
    e.stopPropagation();
    const key = `${at.parentId || "top"}:${at.colIdx ?? ""}:${at.index}`;
    if (dropAt?.key !== key) setDropAt({ key, at });
  }
  function onDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    const at = dropAt?.at;
    setDropAt(null);
    if (!at) return;
    const type = e.dataTransfer.getData("tr/new");
    const widgetKey = e.dataTransfer.getData("tr/widget");
    if (widgetKey) { addBlock("widget", at, widgetStart(widgetKey)); return; }
    const moveId = e.dataTransfer.getData("tr/move");
    const savedKey = e.dataTransfer.getData("tr/saved");
    if (type && BLOCK_DEFS[type]) addBlock(type, at);
    else if (moveId) setBlocks((prev) => moveBlockTo(prev, moveId, at));
    else if (savedKey) {
      const s = savedBlocks.find((x) => x.key === savedKey);
      if (s) { const c = cloneBlock(s.block); setBlocks((prev) => insertBlock(prev, at, c)); setSelectedId(c.id); }
    }
  }
  function openPreview() { setJsErrors([]); setPreviewing(true); setMenu(null); setSelectedId(null); }
  const canvasCtx = {
    selectedId, deviceInfo, editingText, dropKey: dropAt?.key,
    select(id) { setSelectedId(id); setMenu(null); if (narrow) setLeftTab("settings"); },
    openBlocks(id) { if (id) setSelectedId(id); setLeftTab("blocks"); setShowLeft(true); },
    startText(id) { setSelectedId(id); setEditingText(id); },
    endText(block, text) { setEditingText(null); if (text !== block.settings.text) patch(block.id, { text }, false); },
    openMenu(x, y, id) { setSelectedId(id); setMenu({ x, y, id }); },
    onDragOverAt, onDrop, move, insertCopy, del, clearDrop: () => setDropAt(null),
  };

  // ── Left panel tabs
  const blocksTab = (
    <div className="tr-pb-pane">
      <input className="tr-pb-input" type="search" placeholder="Search blocks" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search blocks" />
      {selected && BLOCK_DEFS[selected.type]?.isContainer && <div className="tr-pb-note">New blocks go inside the selected {BLOCK_DEFS[selected.type].label.toLowerCase()}.</div>}
      {PALETTE_GROUPS.map((g) => {
        if (g.widgets) {
          const ws = g.widgets.filter((w) => !query || w.label.toLowerCase().includes(query.toLowerCase()) || "widget".includes(query.toLowerCase()));
          if (!ws.length) return null;
          return (
            <div key={g.label} className="tr-pb-group tr-pb-widgets">
              <div className="tr-pb-group-title">{g.label}</div>
              <div className="tr-pb-muted" style={{ marginBottom: 8 }}>Shows the widget with the design saved on its Widgets page.</div>
              <div className="tr-pb-grid">
                {ws.map((w) => (
                  <button key={w.key} type="button" className="tr-pb-tile" title={w.label} draggable
                    onDragStart={(e) => { e.dataTransfer.setData("tr/widget", w.key); e.dataTransfer.effectAllowed = "copy"; }}
                    onDragEnd={() => setDropAt(null)}
                    onClick={() => addBlock("widget", undefined, widgetStart(w.key))}>
                    <span className="tr-pb-tile-icon"><BlockIcon type="widget" /></span>
                    <span>{w.label}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        }
        const types = g.types.filter((t) => !query || `${BLOCK_DEFS[t].label} ${BLOCK_DEFS[t].desc}`.toLowerCase().includes(query.toLowerCase()));
        if (!types.length) return null;
        return (
          <div key={g.label} className="tr-pb-group">
            <div className="tr-pb-group-title">{g.label}</div>
            <div className="tr-pb-grid">
              {types.map((t) => (
                <button key={t} type="button" className="tr-pb-tile" title={BLOCK_DEFS[t].desc} draggable
                  onDragStart={(e) => { e.dataTransfer.setData("tr/new", t); e.dataTransfer.effectAllowed = "copy"; }}
                  onDragEnd={() => setDropAt(null)}
                  onClick={() => addBlock(t)}>
                  <span className="tr-pb-tile-icon"><BlockIcon type={t} /></span>
                  <span>{BLOCK_DEFS[t].label}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  const layerRow = (b, depth) => {
    const def = BLOCK_DEFS[b.type];
    const hidden = !!b.settings?.[deviceInfo.hide];
    const label = b.type === "heading" || b.type === "paragraph" ? `${def.label}: ${b.settings?.text || ""}`
      : b.type === "widget" ? `Widget: ${WIDGET_BLOCKS.find((w) => w.key === b.settings?.widgetKey)?.label || ""}` : def?.label || b.type;
    return (
      <div key={b.id}>
        <div className={`tr-pb-layer${selectedId === b.id ? " is-sel" : ""}${hidden ? " is-hidden" : ""}`} style={{ paddingLeft: 8 + depth * 16 }}>
          <button type="button" className="tr-pb-layer-name" onClick={() => setSelectedId(b.id)} title={label}>
            <span className="tr-pb-layer-icon"><BlockIcon type={b.type} size={14} /></span><span className="tr-pb-ellipsis">{label}</span>
          </button>
          <button type="button" className="tr-pb-icon-btn" onClick={() => toggleHidden(b.id)} title={hidden ? `Show on ${deviceInfo.label.toLowerCase()}` : `Hide on ${deviceInfo.label.toLowerCase()}`} aria-label={hidden ? "Show" : "Hide"}>
            <Icon d={hidden ? I.eyeOff : I.eye} size={14} />
          </button>
        </div>
        {(b.columns || []).map((col) => col.map((c) => layerRow(c, depth + 1)))}
      </div>
    );
  };
  const layersTab = (
    <div className="tr-pb-pane">
      <div className="tr-pb-note">The eye hides a block on {deviceInfo.label.toLowerCase()} only. Switch screen size at the top.</div>
      {blocks.length ? blocks.map((b) => layerRow(b, 0)) : <div className="tr-pb-muted">No blocks yet.</div>}
    </div>
  );

  const savedTab = (
    <div className="tr-pb-pane">
      <div className="tr-pb-group-title">Your blocks</div>
      {savedBlocks.length ? savedBlocks.map((s) => (
        <div key={s.key} className="tr-pb-saved" draggable onDragStart={(e) => e.dataTransfer.setData("tr/saved", s.key)}>
          <button type="button" className="tr-pb-saved-name" onClick={() => { const c = cloneBlock(s.block); setBlocks((prev) => insertBlock(prev, { parentId: null, index: prev.length }, c)); setSelectedId(c.id); }}>
            <span className="tr-pb-layer-icon"><BlockIcon type={s.block.type} size={14} /></span>{s.name}
          </button>
          <button type="button" className="tr-pb-icon-btn" aria-label={`Remove ${s.name}`} title="Remove" onClick={() => removeReusable(s.key)}><Icon d={I.trash} size={14} /></button>
        </div>
      )) : <div className="tr-pb-muted">Right-click a block and choose Save as reusable block. Saved blocks stay in this browser.</div>}
      <div className="tr-pb-group-title" style={{ marginTop: 18 }}>Templates</div>
      <div className="tr-pb-muted" style={{ marginBottom: 8 }}>Replaces the current blocks. Undo brings them back.</div>
      {TEMPLATES.map((t) => (
        <button key={t.id} type="button" className="tr-pb-template" onClick={() => applyTemplate(t)}>
          <strong>{t.name}</strong><span>{t.description}</span>
        </button>
      ))}
      <button type="button" className="tr-pb-template" onClick={async () => { if (await confirmDialog("Remove every block? Undo brings them back.", { title: "Start blank?", confirmLabel: "Remove all", destructive: true })) { setBlocks([]); setSelectedId(null); } }}>
        <strong>Blank</strong><span>Start from nothing</span>
      </button>
    </div>
  );

  const [theme, setTheme] = useState({ star: "#E0A100", button: "#1a1a1a", text: "#1a1a1a", font: "inherit" });
  const themeTab = (
    <div className="tr-pb-pane">
      <div className="tr-pb-muted" style={{ marginBottom: 12 }}>Sets one value on every matching block. You can still change single blocks after.</div>
      {[["star", "Star and bar colour"], ["button", "Button colour"], ["text", "Text colour"]].map(([k, l]) => (
        <Field key={k} label={l}>
          <div className="tr-pb-row">
            <Color value={theme[k]} onChange={(v) => setTheme((x) => ({ ...x, [k]: v }))} />
            <button type="button" className="tr-pb-btn" onClick={() => applyTheme(k, theme[k])}>Apply</button>
          </div>
        </Field>
      ))}
      <Field label="Font">
        <div className="tr-pb-row">
          <Select value={theme.font} onChange={(v) => setTheme((x) => ({ ...x, font: v }))} options={FONTS} />
          <button type="button" className="tr-pb-btn" onClick={() => applyTheme("font", theme.font)}>Apply</button>
        </div>
      </Field>
    </div>
  );

  const settingsPanel = (
    <SettingsPanel block={selected} tab={rightTab} setTab={setRightTab} device={deviceInfo}
      onPatch={(values, group, forSize) => selected && patch(selected.id, values, group, forSize ? device : undefined)}
      onResetSize={() => selected && resetSize(selected.id, device)} />
  );

  const leftTabs = [["blocks", "Blocks"], ["layers", "Layers"], ["saved", "Saved"], ["theme", "Theme"], ...(narrow ? [["settings", "Settings"]] : [])];
  const leftBody = { blocks: blocksTab, layers: layersTab, saved: savedTab, theme: themeTab, settings: settingsPanel }[leftTab] || blocksTab;
  const menuBlock = menu ? findBlock(blocks, menu.id) : null;

  const stage = (interactive) => (
    <BuilderDataContext.Provider value={previewData}>
      <WidgetsContext.Provider value={widgets}>
      <DeviceContext.Provider value={device}>
        <ListStateProvider>
          <CanvasContext.Provider value={canvasCtx}>
          <div className="tr-pb-page" style={{ width: deviceInfo.width, zoom: zoom / 100 }}>
            <style>{TrDesign.buildCss(blocks, css, ".tr-pb-page")}</style>
            {interactive ? null : (
              <div onDragOver={(e) => { if (!blocks.length) onDragOverAt(e, { parentId: null, index: 0 }); }} onDrop={onDrop}>
                {blocks.map((b, i) => (
                  <div key={b.id}>
                    <DropLine at={{ parentId: null, index: i }} />
                    <CanvasBlock block={b} at={{ parentId: null, colIdx: null, index: i }} />
                  </div>
                ))}
                <DropLine at={{ parentId: null, index: blocks.length }} />
                {!blocks.length && <div className="tr-pb-empty">Drag a block here, or click one on the left.</div>}
              </div>
            )}
          </div>
          </CanvasContext.Provider>
        </ListStateProvider>
      </DeviceContext.Provider>
      </WidgetsContext.Provider>
    </BuilderDataContext.Provider>
  );

  const status = saving ? "Saving…" : saveError ? "Not saved" : dirty ? "Unsaved changes" : "All changes saved";
  const deviceSwitch = (
    <div className="tr-pb-seg tr-pb-devices" role="group" aria-label="Screen size">
      {DEVICES.map((d) => (
        <button key={d.key} type="button" className={device === d.key ? "is-on" : ""} aria-pressed={device === d.key} title={d.label} aria-label={d.label} onClick={() => setDevice(d.key)}><Icon d={I[d.key]} /></button>
      ))}
    </div>
  );
  const zoomSelect = (
    <select className="tr-pb-zoom" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom">
      {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
    </select>
  );

  return (
    <div className="tr-pb" onClick={() => setMenu(null)}>
      <style>{BUILDER_CSS}</style>
      <style>{TrCards.css}</style>
      <div className="tr-pb-top">
        <button type="button" className="tr-pb-icon-btn" onClick={previewing ? () => setPreviewing(false) : back} aria-label="Back" title="Back"><Icon d={I.back} /></button>
        <input className="tr-pb-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Design name" maxLength={80} />
        {!previewing && (
          <>
            <button type="button" className={`tr-pb-icon-btn tr-hide-sm${showLeft ? " is-on" : ""}`} onClick={() => setShowLeft((v) => !v)} aria-label="Show or hide the blocks panel" title="Blocks panel"><Icon d={I.left} /></button>
            {!narrow && <button type="button" className={`tr-pb-icon-btn${showRight ? " is-on" : ""}`} onClick={() => setShowRight((v) => !v)} aria-label="Show or hide the settings panel" title="Settings panel"><Icon d={I.right} /></button>}
          </>
        )}
        {deviceSwitch}
        {!previewing && (
          <>
            <button type="button" className="tr-pb-icon-btn" onClick={undo} disabled={!past.current.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon d={I.undo} /></button>
            <button type="button" className="tr-pb-icon-btn" onClick={redo} disabled={!future.current.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon d={I.redo} /></button>
          </>
        )}
        {zoomSelect}
        <span className="tr-pb-spacer" />
        <span className={`tr-pb-status${saveError ? " is-error" : ""}`}>{status}</span>
        {previewing ? (
          <button type="button" className="tr-pb-btn" onClick={() => setPreviewing(false)}>Back to editing</button>
        ) : (
          <>
            <button type="button" className={`tr-pb-icon-btn${codeOpen ? " is-on" : ""}`} onClick={() => setCodeOpen((v) => !v)} aria-label="CSS, JavaScript and JSON" title="CSS, JavaScript and JSON"><Icon d={I.code} /></button>
            <button type="button" className="tr-pb-btn" onClick={openPreview}>Preview</button>
            <button type="button" className="tr-pb-btn" onClick={() => save(false)} disabled={saving}>Save</button>
            <button type="button" className="tr-pb-btn is-primary" onClick={() => save(true)} disabled={saving} title="Save and show this design on your store">Publish</button>
          </>
        )}
      </div>
      {saveError && <div className="tr-pb-error" role="alert">{saveError}</div>}

      {previewing ? (
        <div className="tr-pb-stage is-preview">
          <PreviewFrame blocks={blocks} css={css} js={js} width={deviceInfo.width} zoom={zoom} data={previewData} widgets={widgets}
            onError={(m) => setJsErrors((x) => (x.includes(m) ? x : [...x, m].slice(-5)))} />
          {jsErrors.length > 0 && (
            <div className="tr-pb-preview-err" role="alert">
              <strong>JavaScript error</strong>
              {jsErrors.map((m) => <div key={m}>{m}</div>)}
            </div>
          )}
        </div>
      ) : (
        <div className="tr-pb-body">
          {showLeft && (
            <aside className="tr-pb-left" aria-label="Blocks">
              <div className="tr-pb-tabs" role="tablist">
                {leftTabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={leftTab === k} className={leftTab === k ? "is-on" : ""} onClick={() => setLeftTab(k)}>{l}</button>)}
              </div>
              <div className="tr-pb-scroll">{leftBody}</div>
            </aside>
          )}
          <main className="tr-pb-center">
            <div className="tr-pb-stage" onClick={() => { setSelectedId(null); setEditingText(null); }}>{stage(false)}</div>
            {codeOpen && (
              <CodePanel tab={codeTab} setTab={setCodeTab} blocks={blocks} css={css} js={js} errors={jsErrors}
                onCss={setCss} onJs={(v) => { setJs(v); setJsErrors([]); }} onRun={openPreview}
                onApply={(next) => { setBlocks(next); setSelectedId(null); }} onClose={() => setCodeOpen(false)} />
            )}
          </main>
          {showRight && !narrow && <aside className="tr-pb-right" aria-label="Settings"><div className="tr-pb-scroll">{settingsPanel}</div></aside>}
        </div>
      )}

      {menu && menuBlock && (
        <div className="tr-pb-menu" style={{ left: Math.min(menu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 220), top: Math.min(menu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 330) }} onClick={(e) => e.stopPropagation()} role="menu">
          {[
            ["Copy", "Ctrl+C", () => { setClip(menuBlock); notify("Copied"); }],
            ["Paste below", "Ctrl+V", clip ? () => insertCopy(clip, menuBlock.id) : null],
            ["Duplicate", "Ctrl+D", () => insertCopy(menuBlock, menuBlock.id)],
            null,
            ["Copy style", "", () => copyStyle(menuBlock.id)],
            ["Paste style", "", styleClip ? () => patch(menuBlock.id, styleClip, false) : null],
            ["Reset style", "", () => resetStyle(menuBlock.id)],
            null,
            [menuBlock.settings?.[deviceInfo.hide] ? `Show on ${deviceInfo.label.toLowerCase()}` : `Hide on ${deviceInfo.label.toLowerCase()}`, "", () => toggleHidden(menuBlock.id)],
            ["Save as reusable block", "", () => saveReusable(menuBlock.id)],
            null,
            ["Delete", "Del", () => del(menuBlock.id), true],
          ].map((item, i) => item === null
            ? <div key={i} className="tr-pb-menu-sep" />
            : <button key={item[0]} type="button" role="menuitem" disabled={!item[2]} className={item[3] ? "is-danger" : ""} onClick={() => { item[2]?.(); setMenu(null); }}><span>{item[0]}</span><kbd>{item[1]}</kbd></button>)}
        </div>
      )}
    </div>
  );
}


const CanvasContext = createContext(null);
const dropKeyOf = (at) => `${at.parentId || "top"}:${at.colIdx ?? ""}:${at.index}`;

function DropLine({ at }) {
  const c = useContext(CanvasContext);
  return <div className={`tr-pb-drop${c.dropKey === dropKeyOf(at) ? " is-on" : ""}`} onDragOver={(e) => c.onDragOverAt(e, at)} onDrop={c.onDrop} />;
}

// One block on the canvas: outline, toolbar, drag, right-click, inline text.
function CanvasBlock({ block, at }) {
  const c = useContext(CanvasContext);
  const def = BLOCK_DEFS[block.type];
  // Drawn with the settings of the screen size being edited.
  const view = useMemo(() => ({ ...block, settings: TrDesign.effective(block.settings, c.deviceInfo.key) }), [block, c.deviceInfo.key]);
  const isSel = c.selectedId === block.id;
  const hidden = !!block.settings?.[c.deviceInfo.hide];
  const textKind = block.type === "heading" || block.type === "paragraph";
  const renderColumn = def?.isContainer
    ? (ci) => {
      const kids = block.columns?.[ci] || [];
      return (
        <div className={`tr-pb-col${kids.length ? "" : " is-empty"}`}
          onDragOver={(e) => c.onDragOverAt(e, { parentId: block.id, colIdx: ci, index: kids.length })} onDrop={c.onDrop}>
          {kids.map((child, i) => (
            <div key={child.id}>
              <DropLine at={{ parentId: block.id, colIdx: ci, index: i }} />
              <CanvasBlock block={child} at={{ parentId: block.id, colIdx: ci, index: i }} />
            </div>
          ))}
          <DropLine at={{ parentId: block.id, colIdx: ci, index: kids.length }} />
          {!kids.length && (
            <button type="button" className="tr-pb-col-add" onClick={(e) => { e.stopPropagation(); c.openBlocks(block.id); }}>
              Drop a block here, or select this {def.label.toLowerCase()} and click a block
            </button>
          )}
        </div>
      );
    }
    : undefined;

  return (
    <div className={`tr-pb-node${isSel ? " is-sel" : ""}${hidden ? " is-hidden" : ""}`} data-label={def?.label || block.type}
      draggable={c.editingText !== block.id}
      onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData("tr/move", block.id); e.dataTransfer.effectAllowed = "move"; }}
      onDragEnd={c.clearDrop}
      onDragOver={(e) => {
        // Only the innermost block under the pointer decides the drop line.
        if (e.target.closest(".tr-pb-node") !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        c.onDragOverAt(e, { ...at, index: e.clientY - r.top > r.height / 2 ? at.index + 1 : at.index });
      }}
      onDrop={c.onDrop}
      onClick={(e) => { e.stopPropagation(); c.select(block.id); }}
      onDoubleClick={(e) => { if (textKind) { e.stopPropagation(); c.startText(block.id); } }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); c.openMenu(e.clientX, e.clientY, block.id); }}>
      {isSel && (
        <div className="tr-pb-toolbar" onClick={(e) => e.stopPropagation()}>
          <span className="tr-pb-toolbar-name"><Icon d={I.drag} size={13} />{block.type === "widget" ? WIDGET_BLOCKS.find((w) => w.key === block.settings?.widgetKey)?.label || def.label : def?.label}</span>
          <button type="button" title="Move up" aria-label="Move up" onClick={() => c.move(block.id, -1)}><Icon d={I.up} size={14} /></button>
          <button type="button" title="Move down" aria-label="Move down" onClick={() => c.move(block.id, 1)}><Icon d={I.down} size={14} /></button>
          <button type="button" title="Add a block below" aria-label="Add a block below" onClick={() => c.openBlocks()}><Icon d={I.plus} size={14} /></button>
          <button type="button" title="Duplicate" aria-label="Duplicate" onClick={() => c.insertCopy(block, block.id)}><Icon d={I.copy} size={14} /></button>
          <button type="button" title="Delete" aria-label="Delete" onClick={() => c.del(block.id)}><Icon d={I.trash} size={14} /></button>
          <button type="button" title="More actions" aria-label="More actions" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); c.openMenu(r.left, r.bottom + 4, block.id); }}><Icon d={I.more} size={14} /></button>
        </div>
      )}
      {hidden && <div className="tr-pb-hidden-note">Hidden on {c.deviceInfo.label.toLowerCase()}</div>}
      {c.editingText === block.id ? (
        <InlineText block={view} onDone={(text) => c.endText(block, text)} />
      ) : (
        <BlockView block={view} renderColumn={renderColumn} />
      )}
    </div>
  );
}

function InlineText({ block, onDone }) {
  const ref = useRef(null);
  const st = block.settings || {};
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }, []);
  const Tag = block.type === "heading" ? (["h1", "h2", "h3", "h4", "p"].includes(st.level) ? st.level : "h2") : "p";
  return (
    <Tag ref={ref} contentEditable suppressContentEditableWarning className="tr-pb-inline-edit"
      style={{ fontSize: st.fontSize || (block.type === "heading" ? 28 : 16), fontWeight: st.fontWeight || (block.type === "heading" ? 800 : 400), color: st.color || "#1a1a1a", textAlign: st.textAlign || "left", lineHeight: st.lineHeight || 1.4, fontFamily: st.fontFamily && st.fontFamily !== "inherit" ? st.fontFamily : undefined, margin: 0, whiteSpace: "pre-wrap" }}
      onBlur={(e) => onDone(e.currentTarget.innerText.replace(/\n+$/, ""))}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && block.type === "heading")) { e.preventDefault(); e.currentTarget.blur(); }
      }}>
      {st.text || ""}
    </Tag>
  );
}

const FONTS = [
  { value: "inherit", label: "Store font" }, { value: "Arial, sans-serif", label: "Arial" },
  { value: "'Helvetica Neue', Helvetica, sans-serif", label: "Helvetica" }, { value: "Georgia, serif", label: "Georgia" },
  { value: "'Times New Roman', serif", label: "Times New Roman" }, { value: "Verdana, sans-serif", label: "Verdana" },
  { value: "monospace", label: "Monospace" },
];

// "Star Color" → "Star colour", "HTML Tag" → "HTML tag".
const sentence = (label) => String(label || "").split(" ").map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(" ").replace(/\bColor\b/g, "Colour").replace(/\bcolor\b/g, "colour");

const isStyleProp = (p) => p.type === "color" || /color|bg$|Bg$|Border$|shadow|radius|Radius/i.test(p.key) && p.type !== "text";

const SIZE_NOTE = {
  desktop: "Desktop. Smaller screens follow these values.",
  tablet: "Tablet only. Desktop stays as it is. Mobile follows tablet.",
  mobile: "Mobile only. Larger screens stay as they are.",
};
const HOVER_TARGET_LABEL = {
  review_list: "each review card", slider: "each review card", button: "the button", write_review: "the button",
  button_group: "each button", popup: "the button", filter: "each filter chip", photo_grid: "each photo",
};

function SettingsPanel({ block, tab, setTab, device, onPatch, onResetSize }) {
  const [state, setState] = useState("normal");
  if (!block) {
    return (
      <div className="tr-pb-pane">
        <div className="tr-pb-group-title">Nothing selected</div>
        <div className="tr-pb-muted">Click a block to edit it. Double-click text on the canvas to type directly. Right-click a block for more actions.</div>
      </div>
    );
  }
  const def = BLOCK_DEFS[block.type];
  const st = TrDesign.effective(block.settings || {}, device.key);
  const own = block.settings?.responsive?.[device.key];
  const hover = block.settings?.hover || {};
  const set = (key) => (v) => onPatch({ [key]: v }, true);
  // Style and Advanced: kept for the screen size being edited.
  const setS = (key) => (v) => onPatch({ [key]: v }, true, true);
  const setHover = (key) => (v) => onPatch({ hover: { ...hover, [key]: v } }, true);
  const props = (def.props || []).filter((p) => p.type !== "freeform");
  const contentProps = props.filter((p) => !isStyleProp(p));
  const styleProps = props.filter(isStyleProp);
  const side = (prefix, label) => (
    <Field label={label}>
      <div className="tr-pb-four">
        {["T", "R", "B", "L"].map((x) => (
          <label key={x}><span>{{ T: "Top", R: "Right", B: "Bottom", L: "Left" }[x]}</span>
            <input className="tr-pb-input" type="number" min={-200} max={400} value={st[prefix + x] ?? 0} onChange={(e) => onPatch({ [prefix + x]: Number(e.target.value) || 0 }, true, true)} />
          </label>
        ))}
      </div>
    </Field>
  );
  const fieldFor = (p, forSize) => {
    const onChange = forSize ? setS(p.key) : set(p.key);
    return p.type === "toggle"
      ? <div key={p.key} className="tr-pb-field"><PropControl prop={{ ...p, label: sentence(p.label) }} value={st[p.key]} onChange={onChange} /></div>
      : <Field key={p.key} label={sentence(p.label)}><PropControl prop={{ ...p, label: sentence(p.label) }} value={st[p.key]} onChange={onChange} /></Field>;
  };
  const sizeNote = (
    <div className="tr-pb-size-note">
      <span>{SIZE_NOTE[device.key]}</span>
      {device.key !== "desktop" && own && Object.keys(own).length > 0 && (
        <button type="button" className="tr-pb-link" onClick={onResetSize}>Reset {device.label.toLowerCase()} changes</button>
      )}
    </div>
  );

  return (
    <div>
      <div className="tr-pb-tabs" role="tablist">
        {[["content", "Content"], ["style", "Style"], ["advanced", "Advanced"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div className="tr-pb-pane">
        <div className="tr-pb-group-title">{def.label}</div>
        {tab === "content" && (
          <>
            {contentProps.length ? contentProps.map((p) => fieldFor(p, false)) : <div className="tr-pb-muted">This block has no content settings. See Style and Advanced.</div>}
            {block.type === "custom_html" && <div className="tr-pb-hint">Add a &lt;style&gt; tag for CSS. Scripts run on your store only, not in this editor.</div>}
            {def.isContainer && <div className="tr-pb-hint">Drag blocks into this {def.label.toLowerCase()} on the canvas, or keep it selected and click a block on the left.</div>}
          </>
        )}
        {tab === "style" && (
          <>
            <div className="tr-pb-seg tr-pb-seg-full" role="group" aria-label="State">
              {[["normal", "Normal"], ["hover", "On hover"]].map(([k, l]) => (
                <button key={k} type="button" className={state === k ? "is-on" : ""} aria-pressed={state === k} onClick={() => setState(k)}>{l}</button>
              ))}
            </div>
            {state === "normal" ? (
              <>
                {sizeNote}
                {styleProps.map((p) => fieldFor(p, true))}
                {def.hasTypo && (
                  <>
                    <div className="tr-pb-subtitle">Text</div>
                    <Field label="Font"><Select value={st.fontFamily || "inherit"} onChange={setS("fontFamily")} options={FONTS} /></Field>
                    <Field label="Font size"><Range value={st.fontSize} onChange={setS("fontSize")} min={10} max={80} unit="px" /></Field>
                    <Field label="Weight"><Select value={String(st.fontWeight || "")} onChange={setS("fontWeight")} options={[["", "Default"], ["300", "Light"], ["400", "Regular"], ["500", "Medium"], ["600", "Semi bold"], ["700", "Bold"], ["800", "Extra bold"], ["900", "Black"]].map(([value, label]) => ({ value, label }))} /></Field>
                    <Field label="Line height"><Range value={st.lineHeight} onChange={setS("lineHeight")} min={1} max={3} step={0.1} /></Field>
                    <Field label="Letter spacing"><Range value={st.letterSpacing} onChange={setS("letterSpacing")} min={-2} max={10} step={0.5} unit="px" /></Field>
                    <Field label="Letter case"><Select value={st.textTransform || "none"} onChange={setS("textTransform")} options={[{ value: "none", label: "Default" }, { value: "uppercase", label: "UPPERCASE" }, { value: "lowercase", label: "lowercase" }, { value: "capitalize", label: "Capitalize" }]} /></Field>
                    <Field label="Alignment"><Select value={st.textAlign || "left"} onChange={setS("textAlign")} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} /></Field>
                  </>
                )}
                <div className="tr-pb-subtitle">Colours</div>
                {def.hasTypo && <Field label="Text"><Color value={st.color} onChange={setS("color")} /></Field>}
                <Field label="Background"><Color value={st.bgColor} onChange={setS("bgColor")} placeholder="None" /></Field>
                <div className="tr-pb-subtitle">Box</div>
                <Field label="Corner radius"><Range value={st.radius} onChange={setS("radius")} min={0} max={60} unit="px" /></Field>
                <Field label="Border width"><Range value={st.borderW} onChange={setS("borderW")} min={0} max={10} unit="px" /></Field>
                {Number(st.borderW) > 0 && (
                  <>
                    <Field label="Border style"><Select value={st.borderStyle || "solid"} onChange={setS("borderStyle")} options={["solid", "dashed", "dotted", "double"]} /></Field>
                    <Field label="Border colour"><Color value={st.borderColor} onChange={setS("borderColor")} /></Field>
                  </>
                )}
                <Field label="Shadow"><Select value={st.shadow || "none"} onChange={setS("shadow")} options={[{ value: "none", label: "None" }, { value: "soft", label: "Soft" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong" }]} /></Field>
              </>
            ) : (
              <>
                <div className="tr-pb-size-note"><span>When a shopper points at {HOVER_TARGET_LABEL[block.type] || "this block"}. All screen sizes.</span></div>
                <Field label="Background"><Color value={hover.bgColor} onChange={setHover("bgColor")} placeholder="No change" /></Field>
                <Field label="Text colour"><Color value={hover.color} onChange={setHover("color")} placeholder="No change" /></Field>
                <Field label="Border colour"><Color value={hover.borderColor} onChange={setHover("borderColor")} placeholder="No change" /></Field>
                <Field label="Shadow"><Select value={hover.shadow || ""} onChange={setHover("shadow")} options={[{ value: "", label: "No change" }, { value: "soft", label: "Soft" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong" }]} /></Field>
                <Field label="Lift"><Range value={hover.lift} onChange={setHover("lift")} min={0} max={20} unit="px" /></Field>
                <Field label="Grow"><Range value={hover.scale} onChange={setHover("scale")} min={90} max={115} unit="%" /></Field>
                <Field label="Opacity"><Range value={hover.opacity} onChange={setHover("opacity")} min={20} max={100} unit="%" /></Field>
                <Field label="Speed"><Range value={hover.duration} onChange={setHover("duration")} min={0} max={1000} unit="ms" /></Field>
                {Object.values(hover).some((v) => v !== "" && v != null) && (
                  <button type="button" className="tr-pb-link" onClick={() => onPatch({ hover: undefined }, false)}>Remove hover style</button>
                )}
              </>
            )}
          </>
        )}
        {tab === "advanced" && (
          <>
            {sizeNote}
            {side("padding", "Padding (px)")}
            {side("margin", "Margin (px)")}
            <Field label="Width">
              <div className="tr-pb-row">
                <input className="tr-pb-input" type="number" min={1} max={2000} value={st.widthVal ?? 100} onChange={(e) => onPatch({ widthVal: Number(e.target.value) || 100 }, true, true)} />
                <Select value={st.widthUnit || "%"} onChange={setS("widthUnit")} options={[{ value: "%", label: "%" }, { value: "px", label: "px" }]} />
              </div>
            </Field>
            <Field label="Position when narrower"><Select value={st.alignSelf || "stretch"} onChange={setS("alignSelf")} options={[{ value: "stretch", label: "Left" }, { value: "center", label: "Centre" }, { value: "flex-end", label: "Right" }]} /></Field>
            <Field label="Minimum height"><Range value={st.minH} onChange={setS("minH")} min={0} max={800} unit="px" /></Field>
            <div className="tr-pb-subtitle">Show on</div>
            {[["hideDesktop", "Desktop"], ["hideTablet", "Tablet"], ["hideMobile", "Mobile"]].map(([k, l]) => (
              <div key={k} className="tr-pb-field"><Toggle value={!block.settings?.[k]} onChange={(v) => onPatch({ [k]: !v }, false)} label={l} /></div>
            ))}
            <div className="tr-pb-subtitle">Block CSS</div>
            <TextArea value={block.settings?.customCss || ""} onChange={set("customCss")} rows={6} mono />
            <div className="tr-pb-hint">Applies to this block only. Write properties (color: red;) or rules, where &amp; is the block: <code>&amp; .tr-card {"{ }"}</code></div>
          </>
        )}
      </div>
    </div>
  );
}

const CSS_CHIPS = [".tr-heading", ".tr-text", ".tr-card", ".tr-avatar", ".tr-stars", ".tr-btn", ".tr-chip", ".tr-input", ".tr-summary", ".tr-bar"];

// Code editor with line numbers. Tab inserts two spaces.
function CodeEditor({ value, onChange, placeholder, label, editorRef }) {
  const gutter = useRef(null);
  const lines = Math.max(1, String(value || "").split("\n").length);
  return (
    <div className="tr-pb-code-edit">
      <div className="tr-pb-code-gutter" ref={gutter} aria-hidden="true">{Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}</div>
      <textarea ref={editorRef} value={value} placeholder={placeholder} spellCheck={false} aria-label={label}
        onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
        onKeyDown={(e) => {
          if (e.key !== "Tab" || e.shiftKey) return;
          e.preventDefault();
          const el = e.currentTarget;
          const a = el.selectionStart;
          const next = `${el.value.slice(0, a)}  ${el.value.slice(el.selectionEnd)}`;
          onChange(next);
          requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + 2; });
        }}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function CodePanel({ tab, setTab, blocks, css, js, errors, onCss, onJs, onRun, onApply, onClose }) {
  const json = useMemo(() => JSON.stringify(blocks, null, 2), [blocks]);
  const [draft, setDraft] = useState(json);
  const [err, setErr] = useState("");
  const cssRef = useRef(null);
  useEffect(() => { setDraft(json); setErr(""); }, [json]);
  function apply() {
    try {
      const v = JSON.parse(draft);
      if (!Array.isArray(v) || v.some((b) => !b || !BLOCK_DEFS[b.type])) throw new Error("Each item needs a known block type.");
      onApply(v.map((b) => ({ ...b, id: b.id || newId(), settings: b.settings || {} })));
      setErr("");
      notify("Design updated");
    } catch (e) {
      setErr(e.message || "This is not valid JSON.");
    }
  }
  function insert(sel) {
    const el = cssRef.current;
    const text = `${sel} {\n  \n}\n`;
    const a = el ? el.selectionStart : css.length;
    const b = el ? el.selectionEnd : css.length;
    const before = css.slice(0, a);
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    onCss(before + lead + text + css.slice(b));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = a + lead.length + sel.length + 5;
    });
  }
  const copyText = tab === "css" ? css : tab === "js" ? js : draft;
  return (
    <div className="tr-pb-code" onClick={(e) => e.stopPropagation()}>
      <div className="tr-pb-code-bar">
        <div className="tr-pb-code-tabs" role="tablist">
          {[["css", "CSS"], ["js", "JavaScript"], ["json", "JSON"]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <span className="tr-pb-spacer" />
        {tab === "json" && <button type="button" onClick={apply}>Apply</button>}
        {tab !== "json" && <button type="button" onClick={onRun}>Run in preview</button>}
        <button type="button" onClick={() => navigator.clipboard?.writeText(copyText || "").then(() => notify("Copied"))}>Copy</button>
        <button type="button" onClick={onClose}>Close</button>
      </div>
      {tab === "css" && (
        <>
          <CodeEditor value={css} onChange={onCss} editorRef={cssRef} label="Design CSS" placeholder={"/* Applies to this widget only */\n.tr-card:hover {\n  transform: translateY(-4px);\n}"} />
          <div className="tr-pb-code-chips">
            <span>Insert</span>
            {CSS_CHIPS.map((c) => <button key={c} type="button" onClick={() => insert(c)}>{c}</button>)}
          </div>
        </>
      )}
      {tab === "js" && (
        <>
          <CodeEditor value={js} onChange={onJs} label="Design JavaScript" placeholder={"// Runs after the design is drawn. `root` is this widget.\n// In the editor it runs only in Preview.\nroot.querySelectorAll('.tr-card').forEach(function (card) {\n  card.title = 'Verified review';\n});"} />
          <div className="tr-pb-code-foot">
            {errors.length
              ? errors.map((m) => <div key={m} className="tr-pb-code-err" role="alert">Error: {m}</div>)
              : <span>Runs on your store after the design is drawn, and in Preview here (in a sandboxed frame). Errors show here.</span>}
          </div>
        </>
      )}
      {tab === "json" && (
        <>
          <CodeEditor value={draft} onChange={setDraft} label="Design JSON" />
          {err && <div className="tr-pb-code-err" role="alert">{err}</div>}
        </>
      )}
    </div>
  );
}
