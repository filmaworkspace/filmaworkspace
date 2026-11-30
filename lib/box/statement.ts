// ─── Extractos de tarjeta: lectura y conciliación ────────────────────────────
// Cualquier extracto (Pleo, banco…) en CSV o Excel. Se elige qué columna es
// la fecha, el importe y el comercio (la app lo adivina y lo recuerda por
// tarjeta) y se empareja cada cargo con su ticket por importe, fecha y nombre.

import { strFromU8, unzipSync } from "fflate";
import { datesIn, parseAmount } from "@/lib/ocr/parseInvoice";

export interface StatementMapping { date: number; amount: number; merchant: number; header: boolean }
export interface Charge { row: number; date: string; amount: number; merchant: string }
export interface TicketRef { id: string; date: string; total: number; supplier: string; label: string }

export interface Reconciliation {
  matched: { charge: Charge; ticket: TicketRef; diff: number }[];
  chargesWithoutTicket: Charge[];
  ticketsWithoutCharge: TicketRef[];
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ── Lectura de archivos ──────────────────────────────────────────────────────
export function csvRows(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = [";", "\t", ","].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row.map((x) => x.trim()));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row.map((x) => x.trim()));
  return rows;
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
/** Excel serial (días desde 1899-12-30) → AAAA-MM-DD */
export const excelDate = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10);

export function xlsxRows(bytes: Uint8Array): string[][] {
  const zip = unzipSync(bytes);
  const read = (name: string) => (zip[name] ? strFromU8(zip[name]) : "");
  const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  const sheetName = Object.keys(zip).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if (!sheetName) throw new Error("No se encuentra la hoja en el Excel");
  const xml = read(sheetName);
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/r="([A-Z]+)\d+"/)?.[1];
      if (!ref) continue;
      const type = attrs.match(/t="(\w+)"/)?.[1];
      const inner = cm[2] || "";
      let v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      if (type === "s") v = shared[+v] ?? "";
      else if (type === "inlineStr") v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("");
      row[colIndex(ref)] = decode(v).trim();
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = "";
    if (row.some((x) => x)) rows.push(row);
  }
  return rows;
}

export async function fileRows(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return xlsxRows(bytes);
  let text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(bytes);
  return csvRows(text.replace(/^﻿/, ""));
}

// ── Columnas ─────────────────────────────────────────────────────────────────
const toDate = (v: string): string => {
  if (/^\d{5}(?:\.\d+)?$/.test(v)) { const n = +v; if (n > 30000 && n < 80000) return excelDate(n); }
  return datesIn(v)[0]?.value || "";
};

/** Adivina las columnas por la cabecera y, si no, por el contenido. */
export function guessMapping(rows: string[][]): StatementMapping | null {
  if (!rows.length) return null;
  const head = rows[0].map(norm);
  const find = (re: RegExp, not?: RegExp) => head.findIndex((h) => re.test(h) && !(not && not.test(h)));
  let date = find(/fecha|date/, /valor|value/);
  if (date < 0) date = find(/fecha|date/);
  let amount = find(/importe|amount|cargo|total|eur/, /original|moneda|currency|saldo|balance/);
  let merchant = find(/comercio|merchant|proveedor|concepto|descripci|establecimiento|description|vendor|detalle/);
  const header = date >= 0 || amount >= 0 || merchant >= 0;
  const body = rows.slice(header ? 1 : 0, 30);
  const score = (i: number, test: (v: string) => boolean) => body.filter((r) => test(r[i] || "")).length;
  const cols = Math.max(...rows.map((r) => r.length));
  if (date < 0) for (let i = 0; i < cols; i++) if (score(i, (v) => !!toDate(v)) > body.length / 2) { date = i; break; }
  if (amount < 0) for (let i = 0; i < cols; i++) if (i !== date && score(i, (v) => /^-?[\d.,\s]+(?:€)?$/.test(v) && parseAmount(v) !== null) > body.length / 2) { amount = i; break; }
  if (merchant < 0) for (let i = 0; i < cols; i++) if (i !== date && i !== amount && score(i, (v) => /[a-z]{3,}/i.test(v)) > body.length / 2) { merchant = i; break; }
  if (date < 0 || amount < 0) return null;
  return { date, amount, merchant: Math.max(merchant, -1), header };
}

export function parseCharges(rows: string[][], m: StatementMapping): Charge[] {
  const out: Charge[] = [];
  rows.forEach((r, i) => {
    if (m.header && i === 0) return;
    const date = toDate(r[m.date] || "");
    const raw = r[m.amount] || "";
    const amount = /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : parseAmount(raw);
    if (!date || amount === null || amount === 0) return;
    out.push({ row: i + 1, date, amount: Math.abs(Math.round(amount * 100) / 100), merchant: m.merchant >= 0 ? r[m.merchant] || "" : "" });
  });
  return out;
}

// ── Emparejado ───────────────────────────────────────────────────────────────
const dayDiff = (a: string, b: string) => Math.abs((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
const words = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !["sl", "sa", "slu", "s.l"].includes(w)));
const nameScore = (a: string, b: string) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };

/**
 * Empareja cargos y tickets. Primero exactos (mismo importe, ±3 días), luego
 * con diferencia pequeña de importe (propinas, redondeos: hasta 5 % o 3 €)
 * si además coincide el comercio o el día.
 */
export function reconcile(charges: Charge[], tickets: TicketRef[], opts: { days?: number } = {}): Reconciliation {
  const days = opts.days ?? 3;
  const freeC = new Set(charges.map((_, i) => i));
  const freeT = new Set(tickets.map((_, i) => i));
  const matched: Reconciliation["matched"] = [];
  const pass = (ok: (c: Charge, t: TicketRef) => number | null) => {
    const cands: { ci: number; ti: number; s: number }[] = [];
    for (const ci of freeC) for (const ti of freeT) { const s = ok(charges[ci], tickets[ti]); if (s !== null) cands.push({ ci, ti, s }); }
    cands.sort((a, b) => b.s - a.s);
    for (const c of cands) {
      if (!freeC.has(c.ci) || !freeT.has(c.ti)) continue;
      freeC.delete(c.ci); freeT.delete(c.ti);
      matched.push({ charge: charges[c.ci], ticket: tickets[c.ti], diff: Math.round((charges[c.ci].amount - tickets[c.ti].total) * 100) / 100 });
    }
  };
  pass((c, t) => (Math.abs(c.amount - t.total) < 0.01 && dayDiff(c.date, t.date) <= days ? 10 - dayDiff(c.date, t.date) + nameScore(c.merchant, t.supplier) : null));
  pass((c, t) => {
    const d = Math.abs(c.amount - t.total);
    if (d > Math.max(3, t.total * 0.05) || dayDiff(c.date, t.date) > days) return null;
    const ns = nameScore(c.merchant, t.supplier);
    return ns > 0 || dayDiff(c.date, t.date) === 0 ? 5 + ns - d / 10 : null;
  });
  return {
    matched: matched.sort((a, b) => a.charge.date.localeCompare(b.charge.date)),
    chargesWithoutTicket: [...freeC].map((i) => charges[i]).sort((a, b) => a.date.localeCompare(b.date)),
    ticketsWithoutCharge: [...freeT].map((i) => tickets[i]).sort((a, b) => a.date.localeCompare(b.date)),
  };
}
