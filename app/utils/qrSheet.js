// Printable sheets of review QR codes (Collect reviews page), drawn in the
// browser. A sheet is an A4 page at 150 dpi with 3 x 4 codes, each with the
// product name and a short "scan to review" line under it.

export const SHEET = { width: 1240, height: 1754, cols: 3, rows: 4, margin: 70, qr: 300 };

// Pages of cells: [[{ index, x, y, w, h }, ...], ...] for `count` codes.
export function sheetLayout(count, sheet = SHEET) {
  const perPage = sheet.cols * sheet.rows;
  const cellW = (sheet.width - sheet.margin * 2) / sheet.cols;
  const cellH = (sheet.height - sheet.margin * 2) / sheet.rows;
  const pages = [];
  for (let i = 0; i < count; i += 1) {
    const page = Math.floor(i / perPage);
    const pos = i % perPage;
    if (!pages[page]) pages[page] = [];
    pages[page].push({
      index: i,
      x: Math.round(sheet.margin + (pos % sheet.cols) * cellW),
      y: Math.round(sheet.margin + Math.floor(pos / sheet.cols) * cellH),
      w: Math.round(cellW),
      h: Math.round(cellH),
    });
  }
  return pages;
}

// Shortens text with "…" so it fits `maxWidth` (measure: text -> px).
export function fitText(text, maxWidth, measure) {
  const s = String(text || "");
  if (measure(s) <= maxWidth) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${s.slice(0, mid)}…`) <= maxWidth) lo = mid; else hi = mid - 1;
  }
  return `${s.slice(0, lo)}…`;
}

function loadSvg(svg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

// items: [{ title, svg }] -> [Blob] (one PNG per page). Browser only.
export async function drawQrSheets(items, { caption = "Scan to write a review" } = {}) {
  const images = await Promise.all(items.map((it) => loadSvg(it.svg)));
  const blobs = [];
  for (const cells of sheetLayout(items.length)) {
    const canvas = document.createElement("canvas");
    canvas.width = SHEET.width;
    canvas.height = SHEET.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SHEET.width, SHEET.height);
    ctx.imageSmoothingEnabled = false;
    ctx.textAlign = "center";
    for (const cell of cells) {
      const cx = cell.x + cell.w / 2;
      const top = cell.y + 20;
      ctx.drawImage(images[cell.index], cx - SHEET.qr / 2, top, SHEET.qr, SHEET.qr);
      ctx.fillStyle = "#111111";
      ctx.font = "bold 26px Arial, sans-serif";
      ctx.fillText(fitText(items[cell.index].title, cell.w - 30, (t) => ctx.measureText(t).width), cx, top + SHEET.qr + 40);
      ctx.fillStyle = "#555555";
      ctx.font = "20px Arial, sans-serif";
      ctx.fillText(caption, cx, top + SHEET.qr + 72);
    }
    blobs.push(await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png")));
  }
  return blobs;
}

// The page's list of codes: new items replace old ones for the same
// product; existing ones keep their place.
export function mergeQrItems(existing, incoming) {
  const byId = new Map(existing.map((it) => [it.productId, it]));
  for (const it of incoming) byId.set(it.productId, it);
  return [...byId.values()];
}
