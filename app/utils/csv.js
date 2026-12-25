// CSV helpers shared by the reviews export and the analytics export.

// A cell that starts with = + - @ (or a tab / CR) can run as a formula when
// the CSV is opened in Excel, so it gets a leading apostrophe. Plain numbers
// such as -5 are left alone.
export const toCSVCell = (value) => {
  let s = String(value ?? "");
  if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s))) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

// [[header...], [row...], ...] -> CSV text (with a trailing newline).
export const toCSV = (rows) => rows.map((row) => row.map(toCSVCell).join(",")).join("\n") + "\n";

export const csvResponse = (csv, filename) =>
  new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${String(filename).replace(/[^\w.-]/g, "_")}"`,
    },
  });
