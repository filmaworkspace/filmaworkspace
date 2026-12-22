// ─── Cómputo de horas del control horario ───────────────────────────────────
// Jornada de referencia del proyecto (p. ej. 9 h al día, 5 días a la semana =
// 45 h) y totales por día, semana y mes con la diferencia frente a esa
// referencia. Lo usan el formulario público (horas de más del día) y la
// exportación a Excel.
//
// Referencia de un período = horas por día × días laborables del período
// (lunes a viernes, o a sábado con semana de 6 días). Las ausencias de día
// completo y los festivos no trabajados en un día laborable restan su jornada
// de la referencia.

import { strToU8, zipSync } from "fflate";
import { ausenciaTexto, type Ausencia } from "@/lib/ausencias";

export interface HoursConfig {
  /** Minutos de jornada diaria. */
  dayMinutes: number;
  /** Días laborables por semana (5 = L a V, 6 = L a S). */
  weekDays: 5 | 6;
}

export const DEFAULT_HOURS: HoursConfig = { dayMinutes: 9 * 60, weekDays: 5 };

export function readHoursConfig(raw: any): HoursConfig {
  const m = Number(raw?.dayMinutes);
  return {
    dayMinutes: Number.isFinite(m) && m > 0 ? Math.round(m) : DEFAULT_HOURS.dayMinutes,
    weekDays: raw?.weekDays === 6 ? 6 : 5,
  };
}

// ── Formato ─────────────────────────────────────────────────────────────────

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };

/** 585 → "9:45"; con signo: "+1:30" / "-0:45". */
export function hhmm(min: number, signed = false): string {
  const r = Math.round(min);
  const a = Math.abs(r);
  const s = `${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
  if (!signed) return r < 0 ? `-${s}` : s;
  return r > 0 ? `+${s}` : r < 0 ? `-${s}` : "0:00";
}

/** Lee "9", "9:30", "8,5" u "8.5" como minutos. */
export function parseHours(v: string): number | null {
  const t = v.trim().replace(",", ".");
  if (!t) return null;
  if (t.includes(":")) { const [h, m] = t.split(":"); const n = Number(h) * 60 + Number(m || 0); return Number.isFinite(n) ? n : null; }
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 60) : null;
}

// ── Fechas ──────────────────────────────────────────────────────────────────

const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const dow = (s: string) => parse(s).getUTCDay(); // 0 = domingo
/** Lunes de la semana de la fecha. */
export const mondayOf = (s: string) => addDays(s, -((dow(s) + 6) % 7));
export const isWorkday = (s: string, c: HoursConfig) => { const w = dow(s); return w !== 0 && (c.weekDays === 6 || w !== 6); };

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTHS_LONG = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const esDate = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const shortDate = (s: string) => { const d = parse(s); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
export const monthLabel = (k: string) => { const [y, m] = k.split("-").map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; };

/** Número de semana ISO. */
export function isoWeek(s: string): number {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

// ── Cómputo ─────────────────────────────────────────────────────────────────

export interface HoursForm {
  recipientUid: string;
  recipientName: string;
  recipientRole?: string;
  date: string;
  jornada?: number;
  entrada: string | null;
  salida: string | null;
  comida: number | string | null;
  observaciones?: string;
  ausencia?: Ausencia | null;
  submittedAt: unknown;
}

/** Minutos trabajados de un parte (0 si no hay horas). */
export function workedMinutes(f: Pick<HoursForm, "entrada" | "salida" | "comida">): number {
  if (!f.entrada || !f.salida) return 0;
  let span = toMin(f.salida) - toMin(f.entrada);
  if (span <= 0) span += 1440;
  return Math.max(0, span - (Number(f.comida) || 0));
}

const fullDayAbsence = (f: HoursForm) => !!f.ausencia && !f.ausencia.parcial;

export type FestivoEstado = "trabajado" | "no_trabajado";
/** Festivos del período: fecha → estado marcado por persona (uid → estado). */
export type Festivos = Record<string, Record<string, FestivoEstado>>;

/** Estado de una persona en un festivo: el marcado o, si no, según haya fichado horas. */
export function festivoEstado(festivos: Festivos | undefined, date: string, uid: string, form?: HoursForm): FestivoEstado | null {
  const day = festivos?.[date];
  if (!day) return null;
  if (day[uid]) return day[uid];
  return form && form.submittedAt && !fullDayAbsence(form) && workedMinutes(form) > 0 ? "trabajado" : "no_trabajado";
}
export const FESTIVO_LABEL: Record<FestivoEstado, string> = { trabajado: "Festivo trabajado", no_trabajado: "Festivo no trabajado" };

export interface PeriodTotal {
  uid: string;
  name: string;
  from: string;
  to: string;
  days: number;        // días con horas fichadas
  absences: number;    // ausencias de día completo
  pending: number;     // partes enviados sin responder
  worked: number;      // minutos
  reference: number;   // minutos
  diff: number;        // worked − reference
}

/** Totales de una persona en un período (from..to, ambos incluidos). */
export function periodTotal(uid: string, name: string, forms: HoursForm[], from: string, to: string, c: HoursConfig, festivos?: Festivos): PeriodTotal {
  let workdays = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkday(d, c)) workdays++;
  let worked = 0, days = 0, absences = 0, pending = 0;
  const off = new Set<string>(); // días laborables que no cuentan para la referencia
  const mine = forms.filter((f) => f.recipientUid === uid && f.date >= from && f.date <= to);
  for (const f of mine) {
    if (!f.submittedAt) { pending++; continue; }
    if (fullDayAbsence(f)) { absences++; if (isWorkday(f.date, c)) off.add(f.date); continue; }
    const w = workedMinutes(f);
    if (w > 0) { worked += w; days++; }
  }
  for (const d of Object.keys(festivos || {})) {
    if (d < from || d > to || !isWorkday(d, c)) continue;
    if (festivoEstado(festivos, d, uid, mine.find((f) => f.date === d)) === "no_trabajado") off.add(d);
  }
  const reference = Math.max(0, workdays - off.size) * c.dayMinutes;
  return { uid, name, from, to, days, absences, pending, worked, reference, diff: worked - reference };
}

/** Semanas (lunes a domingo) que tocan el rango, recortadas a él. */
export function weeksIn(from: string, to: string): { from: string; to: string; week: number }[] {
  const out: { from: string; to: string; week: number }[] = [];
  for (let m = mondayOf(from); m <= to; m = addDays(m, 7)) {
    const s = m < from ? from : m;
    const e = addDays(m, 6) > to ? to : addDays(m, 6);
    out.push({ from: s, to: e, week: isoWeek(m) });
  }
  return out;
}

/** Meses (YYYY-MM) que tocan el rango, recortados a él. */
export function monthsIn(from: string, to: string): { key: string; from: string; to: string }[] {
  const out: { key: string; from: string; to: string }[] = [];
  let k = from.slice(0, 7);
  while (k <= to.slice(0, 7)) {
    const [y, m] = k.split("-").map(Number);
    const first = `${k}-01`, last = iso(new Date(Date.UTC(y, m, 0)));
    out.push({ key: k, from: first < from ? from : first, to: last > to ? to : last });
    k = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  return out;
}

// ── Excel ───────────────────────────────────────────────────────────────────

type Cell = string | number | { v: string | number; s: number };
interface SheetSpec { name: string; widths: number[]; rows: Cell[][]; freeze?: boolean }

// Estilos: 0 normal · 1 cabecera · 2 negrita · 3 diferencia positiva · 4 diferencia negativa · 5 gris
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FF3B6D11"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFC2364A"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F6"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i: number) => { let s = ""; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

function sheetXml(sp: SheetSpec): string {
  const rows = sp.rows.map((row, ri) => {
    const cells = row.map((cell, ci) => {
      const { v, s } = typeof cell === "object" ? cell : { v: cell, s: ri === 0 ? 1 : 0 };
      const ref = `${colName(ci)}${ri + 1}`;
      const st = s ? ` s="${s}"` : "";
      if (v === "") return `<c r="${ref}"${st}/>`;
      if (typeof v === "number") return `<c r="${ref}"${st}><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join("");
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join("");
  const cols = sp.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const pane = sp.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

export function buildWorkbook(sheets: SheetSpec[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  sheets.forEach((sp, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sp)); });
  files["xl/styles.xml"] = strToU8(STYLES);
  files["xl/workbook.xml"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sp, i) => `<sheet name="${esc(sp.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  files["xl/_rels/workbook.xml.rels"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  files["[Content_Types].xml"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  files["_rels/.rels"] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  return zipSync(files);
}

const diffCell = (m: number): Cell => ({ v: hhmm(m, true), s: m > 0 ? 3 : m < 0 ? 4 : 0 });
const num = (m: number): Cell => ({ v: hhmm(m), s: 0 });

export interface ExportPerson { uid: string; name: string; department: string; role: string }

/**
 * Libro de horas del rango: Detalle (un parte por fila), Semanas y, si el
 * rango tiene más de una semana, Mes. Personas ordenadas por departamento y nombre.
 */
export function buildHoursWorkbook(forms: HoursForm[], people: ExportPerson[], from: string, to: string, c: HoursConfig, festivos: Festivos = {}): Uint8Array {
  const order = [...people].sort((a, b) => (a.department || "zzz").localeCompare(b.department || "zzz", "es") || a.name.localeCompare(b.name, "es"));
  const byUid = Object.fromEntries(order.map((p) => [p.uid, p]));
  const sheets: SheetSpec[] = [];
  const ref = `${hhmm(c.dayMinutes)} al día · ${hhmm(c.dayMinutes * c.weekDays)} a la semana (${c.weekDays === 6 ? "L a S" : "L a V"})`;

  // Detalle
  const detail: Cell[][] = [["Persona", "Departamento", "Rol", "Fecha", "Día", "Jornada", "Entrada", "Salida", "Pausa", "Horas", "Sobre jornada", "Festivo", "Ausencia", "Observaciones", "Estado"]];
  const DOW = ["D", "L", "M", "X", "J", "V", "S"];
  const rows = forms.filter((f) => f.date >= from && f.date <= to)
    .sort((a, b) => order.findIndex((p) => p.uid === a.recipientUid) - order.findIndex((p) => p.uid === b.recipientUid) || a.date.localeCompare(b.date));
  for (const f of rows) {
    const p = byUid[f.recipientUid];
    const w = f.submittedAt && !fullDayAbsence(f) ? workedMinutes(f) : 0;
    detail.push([
      f.recipientName, p?.department || "", f.recipientRole || p?.role || "", esDate(f.date), DOW[dow(f.date)], f.jornada ?? "",
      f.submittedAt && f.entrada && !fullDayAbsence(f) ? f.entrada : "", f.submittedAt && f.salida && !fullDayAbsence(f) ? f.salida : "",
      f.submittedAt && f.comida != null && !fullDayAbsence(f) ? `${Number(f.comida)} min` : "",
      w ? num(w) : "", w ? diffCell(w - c.dayMinutes) : "",
      (() => { const e = festivoEstado(festivos, f.date, f.recipientUid, f); return e ? FESTIVO_LABEL[e] : ""; })(),
      ausenciaTexto(f.ausencia), f.observaciones || "", f.submittedAt ? "Rellenado" : "Pendiente",
    ]);
  }

  const totalsSheet = (name: string, periods: { from: string; to: string; label: string }[]): SheetSpec => {
    const t: Cell[][] = [["Persona", "Departamento", "Período", "Desde", "Hasta", "Días", "Ausencias", "Pendientes", "Horas", "Referencia", "Diferencia"]];
    for (const p of order) {
      if (!forms.some((f) => f.recipientUid === p.uid && f.date >= from && f.date <= to)) continue;
      let sw = 0, sr = 0;
      for (const per of periods) {
        const r = periodTotal(p.uid, p.name, forms, per.from, per.to, c, festivos);
        if (!r.days && !r.absences && !r.pending) continue;
        sw += r.worked; sr += r.reference;
        t.push([p.name, p.department, per.label, esDate(per.from), esDate(per.to), r.days, r.absences || "", r.pending || "", num(r.worked), num(r.reference), diffCell(r.diff)]);
      }
      if (periods.length > 1) t.push([{ v: `Total ${p.name}`, s: 2 }, "", "", "", "", "", "", "", { v: hhmm(sw), s: 2 }, { v: hhmm(sr), s: 2 }, diffCell(sw - sr)]);
    }
    t.push([]);
    t.push([{ v: `Referencia: ${ref}. Las ausencias de día completo y los festivos no trabajados restan su jornada.`, s: 5 }]);
    return { name, widths: [26, 18, 16, 11, 11, 7, 10, 10, 9, 11, 11], rows: t, freeze: true };
  };

  const weeks = weeksIn(from, to).map((w) => ({ ...w, label: `Semana ${w.week}` }));
  sheets.push(totalsSheet("Semanas", weeks));
  const months = monthsIn(from, to);
  if (weeks.length > 1) sheets.push(totalsSheet("Mes", months.map((m) => ({ ...m, label: monthLabel(m.key) }))));
  sheets.push({ name: "Detalle", widths: [26, 18, 20, 11, 5, 8, 8, 8, 8, 8, 12, 18, 30, 40, 11], rows: detail, freeze: true });
  return buildWorkbook(sheets);
}
