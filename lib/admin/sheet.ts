// ─── Leer hojas de cálculo (Excel .xlsx y CSV) ───────────────────────────────
// Sin librerías pesadas: un .xlsx es un zip de XML (fflate, como en
// Informes). Devuelve todas las hojas con sus filas; las celdas numéricas
// llegan como número (así "1.234" de un CSV y 1.234 de Excel no se confunden).

import { strFromU8, unzipSync } from "fflate";

export type Cell = string | number;
export interface Sheet { name: string; rows: Cell[][] }

const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    out.push([...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => unescape(t[1])).join(""));
  }
  return out;
}

function sheetRows(xml: string, ss: string[]): Cell[][] {
  const rows: Cell[][] = [];
  // Primero la fila vacía autocerrada (<row r="3"/>), si no se comería la siguiente.
  for (const rm of xml.matchAll(/<row\b([^>]*?)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const attrs = rm[1] ?? rm[2] ?? "";
    const rIdx = Number((attrs.match(/\br="(\d+)"/) || [])[1] || rows.length + 1) - 1;
    const cells: Cell[] = [];
    const body = rm[3] || "";
    let next = 0;
    for (const cm of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1];
      const inner = cm[2] || "";
      const ref = (a.match(/\br="([A-Z]+)\d+"/) || [])[1];
      const col = ref ? colIndex(ref) : next;
      next = col + 1;
      const t = (a.match(/\bt="(\w+)"/) || [])[1];
      let v: Cell = "";
      if (t === "s") {
        const i = (inner.match(/<v>(\d+)<\/v>/) || [])[1];
        v = i !== undefined ? ss[Number(i)] ?? "" : "";
      } else if (t === "inlineStr") {
        v = [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((x) => unescape(x[1])).join("");
      } else if (t === "str" || t === "e") {
        v = unescape((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || "");
      } else if (t === "b") {
        v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1] === "1" ? "VERDADERO" : "FALSO";
      } else {
        const raw = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        v = raw === undefined || raw === "" ? "" : Number(raw);
        if (typeof v === "number" && Number.isNaN(v)) v = raw || "";
      }
      while (cells.length < col) cells.push("");
      cells[col] = v;
    }
    while (rows.length < rIdx) rows.push([]);
    rows[rIdx] = cells;
  }
  return rows;
}

export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes);
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : "");
  const ss = sharedStrings(text("xl/sharedStrings.xml"));
  const wb = text("xl/workbook.xml");
  const rels = text("xl/_rels/workbook.xml.rels");
  const relTarget = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = (m[1].match(/\bId="([^"]+)"/) || [])[1];
    const target = (m[1].match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) relTarget.set(id, target.replace(/^\/?xl\//, "").replace(/^\//, ""));
  }
  const sheets: Sheet[] = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = unescape((m[1].match(/\bname="([^"]*)"/) || [])[1] || `Hoja ${sheets.length + 1}`);
    const rid = (m[1].match(/\br:id="([^"]+)"/) || [])[1];
    const target = rid ? relTarget.get(rid) : undefined;
    const xml = text(`xl/${target || `worksheets/sheet${sheets.length + 1}.xml`}`);
    if (xml) sheets.push({ name, rows: sheetRows(xml, ss) });
  }
  if (!sheets.length && files["xl/worksheets/sheet1.xml"]) sheets.push({ name: "Hoja 1", rows: sheetRows(text("xl/worksheets/sheet1.xml"), ss) });
  return sheets;
}

/** CSV con ; , o tabulador (se detecta) y comillas. Todo llega como texto. */
export function readCsv(text: string): Sheet[] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] || "";
  const counts = { ";": (firstLine.match(/;/g) || []).length, ",": (firstLine.match(/,/g) || []).length, "\t": (firstLine.match(/\t/g) || []).length };
  const sep = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ";") as string;
  const rows: Cell[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"' && clean[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return [{ name: "CSV", rows }];
}

export function readSheetFile(name: string, bytes: Uint8Array): Sheet[] {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
    // Windows-1252 es habitual en CSV de Excel en español.
    let text = new TextDecoder("utf-8").decode(bytes);
    if (text.includes("�")) { try { text = new TextDecoder("windows-1252").decode(bytes); } catch { /* sin ese decodificador */ } }
    return readCsv(text);
  }
  if (lower.endsWith(".xls")) throw new Error("El formato .xls antiguo no se puede leer: guárdalo como .xlsx o .csv desde Excel.");
  return readXlsx(bytes);
}

export const cellText = (c: Cell | undefined) => (c === undefined || c === null ? "" : typeof c === "number" ? String(c) : c.trim());
