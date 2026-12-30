import { slugify, today } from "./core";

export type Cell = string | number | null | undefined;
export type Table = { title: string; subtitle?: string; head: string[]; rows: Cell[][] };

const fname = (t: string, ext: string) => `anviet-${slugify(t) || "export"}-${today()}.${ext}`;

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ---------------------------------------------------------------- CSV

export function exportCsv(t: Table) {
  const cell = (v: Cell) => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [t.head, ...t.rows].map((r) => r.map(cell).join(",")).join("\r\n");
  download(fname(t.title, "csv"), new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  const src = text.replace(/^\ufeff/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

// ---------------------------------------------------------------- XLSX write (stored zip)

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: Record<string, string>): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const head = (sig: number, size: number) => {
    const v = new DataView(new ArrayBuffer(size));
    v.setUint32(0, sig, true);
    return v;
  };
  const names = Object.keys(files);
  for (const name of names) {
    const n = enc.encode(name);
    const d = enc.encode(files[name]);
    const crc = crc32(d);
    const l = head(0x04034b50, 30);
    l.setUint16(4, 20, true); l.setUint16(12, 33, true);
    l.setUint32(14, crc, true); l.setUint32(18, d.length, true); l.setUint32(22, d.length, true); l.setUint16(26, n.length, true);
    const c = head(0x02014b50, 46);
    c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(14, 33, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    parts.push(new Uint8Array(l.buffer), n, d);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + d.length;
  }
  const size = central.reduce((a, p) => a + p.length, 0);
  const e = head(0x06054b50, 22);
  e.setUint16(8, names.length, true); e.setUint16(10, names.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)] as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function colName(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function exportXlsx(t: Table) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = "http://schemas.openxmlformats.org";
  const row = (r: Cell[], i: number) =>
    `<row r="${i + 1}">${r
      .map((v, j) => {
        const ref = `${colName(j)}${i + 1}`;
        if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        const text = esc(String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""));
        return `<c r="${ref}" t="inlineStr"${i === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${text}</t></is></c>`;
      })
      .join("")}</row>`;
  const cols = t.head
    .map((h, j) => {
      const w = Math.min(50, Math.max(10, h.length, ...t.rows.slice(0, 100).map((r) => String(r[j] ?? "").length)) + 2);
      return `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`;
    })
    .join("");
  const rel = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  download(
    fname(t.title, "xlsx"),
    zip({
      "[Content_Types].xml": `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${rel}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${rel}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${rel}.styles+xml"/></Types>`,
      "_rels/.rels": `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml": `${X}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml": `${X}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
      "xl/worksheets/sheet1.xml": `${X}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${[t.head, ...t.rows].map(row).join("")}</sheetData></worksheet>`,
    }),
  );
}

// ---------------------------------------------------------------- XLSX read

async function unzip(buf: ArrayBuffer) {
  const v = new DataView(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("This is not a valid .xlsx file");
  const count = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const entries = new Map<string, { method: number; size: number; at: number }>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const nl = v.getUint16(p + 28, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nl));
    entries.set(name, { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const read = async (name: string) => {
    const f = entries.get(name);
    if (!f) return null;
    const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const data = new Uint8Array(buf, start, f.size);
    if (f.method === 0) return dec.decode(data);
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text();
  };
  return { names: Array.from(entries.keys()), read };
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const tags = (n: Document | Element, t: string) => Array.from(n.getElementsByTagNameNS("*", t));

export async function readSheet(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an .xlsx or .csv file");
  const z = await unzip(await file.arrayBuffer());
  const shared = await z.read("xl/sharedStrings.xml");
  const strings = shared ? tags(xml(shared), "si").map((si) => tags(si, "t").map((t) => t.textContent).join("")) : [];
  const sheetName = z.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
  const sheet = sheetName && (await z.read(sheetName));
  if (!sheet) throw new Error("No worksheet found");
  return tags(xml(sheet), "row")
    .map((r) => {
      const out: string[] = [];
      tags(r, "c").forEach((c, i) => {
        const letters = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0];
        const at = letters ? letters.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : i;
        const type = c.getAttribute("t");
        const raw = tags(c, "v")[0]?.textContent ?? "";
        out[at] = type === "s" ? strings[Number(raw)] ?? "" : type === "inlineStr" ? tags(c, "t").map((t) => t.textContent).join("") : type === "b" ? (raw === "1" ? "yes" : "no") : raw;
      });
      return Array.from(out, (v) => v ?? "");
    })
    .filter((r) => r.some((v) => v.trim()));
}

// ---------------------------------------------------------------- imported dates & times

const pad = (n: number) => String(n).padStart(2, "0");
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const isSerial = (s: string) => /^\d+(\.\d+)?(e-?\d+)?$/i.test(s);
const monthOf = (s: string) => MONTH_NAMES.indexOf(s.slice(0, 3).toLowerCase()) + 1;

function ymd(y: number, m: number, d: number) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Reads an Excel serial or written date as YYYY-MM-DD. Numeric dates are day first. Returns null when unreadable. */
export function sheetDate(raw: string): string | null {
  const s = raw.trim();
  if (isSerial(s)) {
    const n = Math.floor(Number(s));
    // 61 is 1900-03-01, after Excel's leap-year bug; 2958465 is 9999-12-31.
    return n >= 61 && n <= 2958465 ? new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10) : null;
  }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]\d{1,2}:\d{2}.*)?$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?: \d{1,2}:\d{2}.*)?$/.exec(s);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(s);
  if (m && monthOf(m[2])) return ymd(+m[3], monthOf(m[2]), +m[1]);
  m = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(s);
  if (m && monthOf(m[1])) return ymd(+m[3], monthOf(m[1]), +m[2]);
  return null;
}

/** Reads an Excel time serial or written time as HH:mm. Returns null when unreadable. */
export function sheetTime(raw: string): string | null {
  const s = raw.trim();
  if (isSerial(s)) {
    const n = Number(s);
    // A whole number other than 0 is ambiguous, so only fractions and date-time serials count.
    if (n !== 0 && (Number.isInteger(n) || (n >= 1 && n < 61) || n > 2958465)) return null;
    const mins = Math.round((n % 1) * 1440) % 1440;
    return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
  }
  const m = /^(?:\d{4}-\d{2}-\d{2}[T ])?(\d{1,2})(?::(\d{2})(?::\d{2}(?:\.\d+)?)?)?\s*(?:([ap])\.?m\.?)?$/i.exec(s);
  if (!m || (m[2] === undefined && !m[3])) return null;
  let h = +m[1];
  const min = +(m[2] ?? 0);
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

// ---------------------------------------------------------------- PDF & print

/** The built-in PDF fonts only cover Latin-1. */
const latin = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").replace(/₫/g, "VND ").replace(/[–—]/g, "-").replace(/→/g, "->")
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "");

async function pdfLib() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF, autoTable };
}

export async function exportPdf(t: Table) {
  const { jsPDF, autoTable } = await pdfLib();
  const wide = t.head.length > 7;
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", format: t.head.length > 14 ? "a3" : "a4" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(27, 84, 38);
  doc.text("An Viet", 12, 16);
  doc.setFontSize(12); doc.setTextColor(30, 40, 35);
  doc.text(latin(t.title), 12, 24);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(100, 110, 105);
  doc.text(latin(`${t.subtitle ? t.subtitle + " | " : ""}${t.rows.length} rows | Generated ${today()}`), 12, 30);
  autoTable(doc, {
    startY: 35,
    margin: { left: 12, right: 12 },
    head: [t.head.map(latin)],
    body: t.rows.map((r) => r.map(latin)),
    styles: { fontSize: t.head.length > 12 ? 7 : 8.5, cellPadding: 1.6 },
    headStyles: { fillColor: [27, 84, 38] },
  });
  doc.save(fname(t.title, "pdf"));
}

export function printHtml(title: string, body: string) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const d = frame.contentDocument!;
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:landscape;margin:12mm} body{font-family:system-ui,sans-serif;color:#1c2a22;font-size:11px}
    h1{font-size:18px;margin:8px 0 2px} p{margin:2px 0 10px;color:#5b6b60}
    table{border-collapse:collapse;width:100%} th{background:#1b5426;color:#fff;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    th,td{border:1px solid #d5ddd7;padding:4px 6px;vertical-align:top} tr{break-inside:avoid}
  </style></head><body><img src="/brand/anviet/logo-full.png" height="48" alt="An Viet">${body}</body></html>`);
  d.close();
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60000);
  };
  const img = d.querySelector("img");
  if (img && !img.complete) { img.onload = go; img.onerror = go; } else go();
}

export function printTable(t: Table) {
  printHtml(
    t.title,
    `<h1>${esc(t.title)}</h1><p>${esc(t.subtitle ?? "")} ${t.rows.length} rows · ${today()}</p><table><thead><tr>${t.head
      .map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows
      .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  );
}

export type DocSpec = { kind: string; number: string; company: string[]; meta: [string, string][]; lines: [string, string][]; totals: [string, string][]; footer?: string };

export async function exportDocPdf(d: DocSpec) {
  const { jsPDF, autoTable } = await pdfLib();
  const doc = new jsPDF();
  doc.setFillColor(27, 84, 38); doc.rect(0, 0, 210, 34, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(20);
  doc.text(latin(d.company[0] || "An Viet"), 14, 17);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(latin(d.company.slice(1).filter(Boolean).join("  |  ")), 14, 25);
  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text(latin(d.kind.toUpperCase()), 196, 17, { align: "right" });
  doc.setTextColor(30, 40, 35); doc.setFontSize(11);
  doc.text(latin(d.number), 14, 46);
  autoTable(doc, { startY: 51, body: d.meta.map((r) => r.map(latin)), theme: "plain", styles: { fontSize: 10 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 50 } } });
  const y = (doc as any).lastAutoTable.finalY + 8;
  autoTable(doc, {
    startY: y,
    head: [["Description", "Amount"]],
    body: d.lines.map((r) => r.map(latin)),
    foot: d.totals.map((r) => r.map(latin)),
    styles: { fontSize: 10 },
    headStyles: { fillColor: [27, 84, 38] },
    footStyles: { fillColor: [240, 245, 238], textColor: [30, 40, 35] },
    columnStyles: { 1: { halign: "right" } },
  });
  if (d.footer) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(100, 110, 105);
    doc.text(doc.splitTextToSize(latin(d.footer), 180), 14, (doc as any).lastAutoTable.finalY + 12);
  }
  doc.save(`${slugify(d.kind)}-${slugify(d.number)}.pdf`);
}
