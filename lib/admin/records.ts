// ─── Importar proveedores y equipo (lógica pura) ─────────────────────────────
// Mismo camino que el presupuesto: archivo → mapeo de columnas → registros →
// avisos. El servidor (lib/server/admin/records) los cruza con lo que ya hay.

import { cellText, type Cell } from "./sheet";
import { parseAmount } from "./budgetImport";

export type RecordKind = "suppliers" | "crew";

export const FIELDS: Record<RecordKind, { key: string; label: string; aliases: RegExp }[]> = {
  suppliers: [
    { key: "fiscalName", label: "Nombre fiscal", aliases: /^(nombre fiscal|razon social|proveedor|nombre|fiscal name|empresa|denominacion)$/ },
    { key: "commercialName", label: "Nombre comercial", aliases: /^(nombre comercial|comercial|marca|commercial name)$/ },
    { key: "taxId", label: "NIF / CIF", aliases: /^(nif|cif|nif cif|cif nif|dni|vat|tax id|nie|identificacion fiscal)$/ },
    { key: "country", label: "País", aliases: /^(pais|country)$/ },
    { key: "street", label: "Dirección", aliases: /^(direccion|calle|domicilio|address|street)$/ },
    { key: "number", label: "Número", aliases: /^(numero|n|num|no)$/ },
    { key: "postalCode", label: "C. postal", aliases: /^(cp|codigo postal|c postal|postal code|zip)$/ },
    { key: "city", label: "Ciudad", aliases: /^(ciudad|poblacion|localidad|municipio|city)$/ },
    { key: "province", label: "Provincia", aliases: /^(provincia|province|region)$/ },
    { key: "contactName", label: "Contacto", aliases: /^(contacto|persona de contacto|persona contacto|contact)$/ },
    { key: "email", label: "Email", aliases: /^(email|e mail|correo|mail|correo electronico)$/ },
    { key: "phone", label: "Teléfono", aliases: /^(telefono|tel|movil|phone|tlf)$/ },
    { key: "iban", label: "IBAN", aliases: /^(iban|cuenta bancaria|cuenta|ccc|bank account)$/ },
    { key: "bic", label: "BIC", aliases: /^(bic|swift|bic swift)$/ },
    { key: "paymentMethod", label: "Forma de pago", aliases: /^(forma de pago|metodo de pago|pago|payment method)$/ },
  ],
  crew: [
    { key: "fullName", label: "Nombre completo", aliases: /^(nombre completo|nombre y apellidos|full name|persona)$/ },
    { key: "firstName", label: "Nombre", aliases: /^(nombre|first name|name)$/ },
    { key: "lastName1", label: "Primer apellido", aliases: /^(apellido|apellido 1|primer apellido|apellidos|last name|surname)$/ },
    { key: "lastName2", label: "Segundo apellido", aliases: /^(apellido 2|segundo apellido)$/ },
    { key: "role", label: "Cargo", aliases: /^(cargo|puesto|rol|role|position|funcion)$/ },
    { key: "department", label: "Departamento", aliases: /^(departamento|dpto|depto|department|seccion equipo)$/ },
    { key: "section", label: "Tipo (técnico / reparto)", aliases: /^(tipo|seccion|section|categoria)$/ },
    { key: "email", label: "Email", aliases: /^(email|e mail|correo|mail)$/ },
    { key: "phone", label: "Teléfono", aliases: /^(telefono|tel|movil|phone)$/ },
    { key: "company", label: "Empresa", aliases: /^(empresa|company|productora)$/ },
    { key: "character", label: "Personaje", aliases: /^(personaje|character|papel)$/ },
    { key: "startDate", label: "Fecha de inicio", aliases: /^(inicio|fecha inicio|fecha de inicio|alta|start date|start)$/ },
    { key: "salaryAmount", label: "Salario bruto", aliases: /^(salario|sueldo|bruto|salario bruto|salary)$/ },
  ],
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export interface RecordMapping { headerRow: number; columns: string[] }

export function guessRecordMapping(kind: RecordKind, rows: Cell[][]): RecordMapping {
  let best = { row: 0, score: -1, cols: [] as string[] };
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const used = new Set<string>();
    const cols = (rows[r] || []).map((c) => {
      if (typeof c !== "string") return "";
      const n = norm(c);
      const f = FIELDS[kind].find((x) => x.aliases.test(n) && !used.has(x.key));
      if (f) used.add(f.key);
      return f?.key || "";
    });
    if (used.size > best.score) best = { row: r, score: used.size, cols };
  }
  return { headerRow: best.row, columns: best.cols };
}

export function validateSpanishTaxId(taxId: string): boolean {
  const clean = taxId.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 9) return false;
  const letters = "TRWAGMYFPDXBNJZSQVHLCKE";
  const first = clean.charAt(0);
  if (/^[0-9XYZ]/.test(first)) {
    let num = clean.slice(0, 8);
    if (first === "X") num = "0" + num.slice(1);
    else if (first === "Y") num = "1" + num.slice(1);
    else if (first === "Z") num = "2" + num.slice(1);
    return clean.charAt(8) === letters[parseInt(num, 10) % 23];
  }
  return /^[ABCDEFGHJKLMNPQRSUVW][0-9]{7}[0-9A-J]$/.test(clean);
}

export interface RecordIssue { level: "error" | "warning"; row: number; message: string }
export interface ParsedRecords { records: Record<string, string | number>[]; issues: RecordIssue[] }

// Mismos valores que la pantalla de proveedores del proyecto.
const PAYMENT: [RegExp, string][] = [[/60/, "tb60"], [/30/, "tb30"], [/transf/, "transferencia"], [/tarjeta|card/, "tarjeta"], [/efectivo|cash/, "efectivo"]];

export function parseRecords(kind: RecordKind, rows: Cell[][], m: RecordMapping): ParsedRecords {
  const issues: RecordIssue[] = [];
  const records: Record<string, string | number>[] = [];
  const seen = new Map<string, number>();
  rows.forEach((r, i) => {
    if (i <= m.headerRow || !r || r.every((c) => !cellText(c))) return;
    const rec: Record<string, string | number> = {};
    m.columns.forEach((key, ci) => { if (key && cellText(r[ci])) rec[key] = key === "salaryAmount" ? parseAmount(r[ci]) ?? 0 : cellText(r[ci]); });
    const row = i + 1;
    if (kind === "suppliers") {
      if (!rec.fiscalName) { if (Object.keys(rec).length) issues.push({ level: "warning", row, message: `Fila ${row} sin nombre fiscal: no se importa` }); return; }
      const tax = String(rec.taxId || "").toUpperCase().replace(/[\s.\-]/g, "");
      rec.taxId = tax;
      rec.country = String(rec.country || "ES").toUpperCase().slice(0, 2) === "ES" || /espa/i.test(String(rec.country || "")) ? "ES" : String(rec.country).toUpperCase().slice(0, 2);
      if (!tax) issues.push({ level: "warning", row, message: `${rec.fiscalName}: sin NIF/CIF` });
      else if (rec.country === "ES" && !validateSpanishTaxId(tax)) issues.push({ level: "warning", row, message: `${rec.fiscalName}: el NIF/CIF ${tax} no es válido` });
      if (tax && seen.has(tax)) { issues.push({ level: "error", row, message: `NIF/CIF ${tax} repetido (filas ${seen.get(tax)} y ${row}): se ignora la segunda` }); return; }
      if (tax) seen.set(tax, row);
      if (rec.iban) rec.iban = String(rec.iban).replace(/\s/g, "").toUpperCase();
      const pm = norm(String(rec.paymentMethod || ""));
      rec.paymentMethod = PAYMENT.find(([re]) => re.test(pm))?.[1] || "transferencia";
    } else {
      if (rec.fullName && !rec.firstName) {
        const parts = String(rec.fullName).split(/\s+/);
        rec.firstName = parts[0];
        rec.lastName1 = rec.lastName1 || parts[1] || "";
        rec.lastName2 = rec.lastName2 || parts.slice(2).join(" ");
      } else if (rec.lastName1 && !rec.lastName2 && String(rec.lastName1).includes(" ")) {
        const [a, ...b] = String(rec.lastName1).split(/\s+/);
        rec.lastName1 = a; rec.lastName2 = b.join(" ");
      }
      delete rec.fullName;
      if (!rec.firstName || !rec.lastName1) { if (Object.keys(rec).length) issues.push({ level: "warning", row, message: `Fila ${row} sin nombre y apellido: no se importa` }); return; }
      if (!rec.role) issues.push({ level: "warning", row, message: `${rec.firstName} ${rec.lastName1}: sin cargo` });
      rec.section = /repart|cast|actor|actriz|especialista|figura/i.test(String(rec.section || "")) ? "cast" : "technical";
      const key = String(rec.email || `${rec.firstName} ${rec.lastName1} ${rec.lastName2 || ""}`).toLowerCase().trim();
      if (seen.has(key)) { issues.push({ level: "error", row, message: `${rec.firstName} ${rec.lastName1} repetido (filas ${seen.get(key)} y ${row}): se ignora la segunda` }); return; }
      seen.set(key, row);
    }
    rec.__row = row;
    records.push(rec);
  });
  if (!records.length) issues.unshift({ level: "error", row: 0, message: "No hay registros: revisa el mapeo de columnas" });
  return { records, issues };
}

/** Limpia registros llegados del navegador. */
export function sanitizeRecords(kind: RecordKind, input: unknown): Record<string, string | number>[] {
  if (!Array.isArray(input)) return [];
  const keys = new Set(FIELDS[kind].map((f) => f.key).concat(kind === "crew" ? ["section"] : []));
  return input.slice(0, 3000).map((r) => {
    const out: Record<string, string | number> = {};
    for (const [k, v] of Object.entries((r || {}) as Record<string, unknown>)) {
      if (!keys.has(k)) continue;
      if (typeof v === "string") out[k] = v.trim().slice(0, 300);
      else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
  }).filter((r) => (kind === "suppliers" ? !!r.fiscalName : !!r.firstName && !!r.lastName1));
}
