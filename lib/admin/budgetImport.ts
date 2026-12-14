// ─── Importar presupuestos de cualquier Excel (lógica pura) ──────────────────
// El presupuesto llega como lo entrega la producción, no con la plantilla de
// Filma. Pasos:
//   1. guessMapping: localiza la fila de cabecera y propone qué es cada columna.
//   2. parseBudget: con el mapeo (corregido por el admin), arma cuentas y
//      subcuentas. La jerarquía sale de los códigos (01 · 01-01 · 01-01-001)
//      o de dos columnas CUENTA / SUBCUENTA (plantilla de Filma).
//   3. Valida: códigos repetidos, subtotales que no cuadran, filas sin código…
// En Filma el presupuesto tiene dos niveles: cuenta y subcuenta. Los niveles
// intermedios de otros programas (capítulo › cuenta › partida) se usan solo
// para comprobar subtotales; las partidas finales son las subcuentas.

import { cellText, type Cell } from "./sheet";

export type ColumnRole = "ignore" | "account" | "subaccount" | "code" | "description" | "amount" | "quantity" | "units" | "price";

export const COLUMN_ROLE_LABEL: Record<ColumnRole, string> = {
  ignore: "No usar", account: "Cuenta", subaccount: "Subcuenta", code: "Código", description: "Descripción",
  amount: "Importe total", quantity: "Cantidad", units: "Unidades / días", price: "Precio",
};

export interface Mapping {
  /** Fila de cabecera (0 = primera). Los datos empiezan en la siguiente. */
  headerRow: number;
  /** Papel de cada columna, por índice. */
  columns: ColumnRole[];
  /** Códigos sin separador (010101): cuántos dígitos son la cuenta. */
  accountDigits: number;
}

export interface ImportSub { code: string; description: string; budgeted: number; row: number }
export interface ImportAccount { code: string; description: string; statedTotal: number | null; subs: ImportSub[]; synthetic?: boolean }
export interface Issue { level: "error" | "warning" | "info"; row?: number; code?: string; message: string }
export interface ParsedBudget { accounts: ImportAccount[]; issues: Issue[]; total: number; subCount: number; skippedRows: number }

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const KEYWORDS: [ColumnRole, RegExp][] = [
  ["subaccount", /^(sub ?cuenta|subcta|sub account|subaccount)$/],
  ["account", /^(cuenta|cta|capitulo|account|chapter)$/],
  ["code", /^(cod|codigo|code|n|num|numero|partida|ref|referencia|acct|account no|account number|nº)$/],
  ["description", /^(descripcion|concepto|description|detalle|nombre|desc|item|titulo)$/],
  ["amount", /^(total|importe|presupuesto|budget|amount|subtotal|total eur|total euros|importe total|presupuestado)$/],
  ["quantity", /^(cantidad|cant|qty|quantity|amount qty)$/],
  ["units", /^(unidades|uds|ud|units|dias|semanas|x|fringe)$/],
  ["price", /^(precio|tarifa|price|rate|coste unitario|unitario|p unit|precio unitario)$/],
];

function roleOfHeader(h: string): ColumnRole {
  const n = norm(h);
  if (!n) return "ignore";
  for (const [role, re] of KEYWORDS) if (re.test(n)) return role;
  // Coincidencias parciales, en orden de prioridad.
  if (/sub ?cuenta|subaccount/.test(n)) return "subaccount";
  if (/descrip|concepto|detalle/.test(n)) return "description";
  if (/codigo|^cod |code/.test(n)) return "code";
  if (/presupuest|importe|total|budget/.test(n)) return "amount";
  if (/precio|tarifa|rate|price/.test(n)) return "price";
  if (/cantidad|qty/.test(n)) return "quantity";
  if (/cuenta|account/.test(n)) return "account";
  return "ignore";
}

/** "10.000,50" · "10,000.50" · "1.234" · "(1.000)" · "€ 300" → número; vacío o texto → null. */
export function parseAmount(c: Cell | undefined): number | null {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  let s = cellText(c);
  if (!s || s === "-" || s === "—") return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[€$£\s ]|eur|euros/gi, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // El separador que va al final es el decimal.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    // Solo comas: decimal si hay una y no son 3 cifras detrás ("1,5"); si no, millares.
    const parts = s.split(",");
    s = parts.length === 2 && parts[1].length !== 3 ? parts.join(".") : parts.join("");
  } else if (lastDot >= 0) {
    // Solo puntos: millares si todos los grupos tras el primero tienen 3 cifras ("1.234", "1.234.567").
    const parts = s.split(".");
    s = parts.length > 1 && parts.slice(1).every((p) => p.length === 3) ? parts.join("") : s;
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Propone la fila de cabecera y el papel de cada columna. */
export function guessMapping(rows: Cell[][]): Mapping {
  let best = { row: 0, score: -1, roles: [] as ColumnRole[] };
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const roles = (rows[r] || []).map((c) => (typeof c === "string" ? roleOfHeader(c) : "ignore"));
    const set = new Set(roles.filter((x) => x !== "ignore"));
    const score = set.size + (set.has("description") ? 1 : 0) + (set.has("amount") || set.has("price") ? 1 : 0);
    if (score > best.score) best = { row: r, score, roles };
  }
  const roles = [...best.roles];
  // Un mismo papel en dos columnas: se queda la primera (salvo "importe": la última suele ser el total).
  const seen = new Set<ColumnRole>();
  const order = roles.map((_, i) => i);
  for (const i of order) {
    const r = roles[i];
    if (r === "ignore" || r === "amount") continue;
    if (seen.has(r)) roles[i] = "ignore"; else seen.add(r);
  }
  const amounts = roles.map((r, i) => (r === "amount" ? i : -1)).filter((i) => i >= 0);
  amounts.slice(0, -1).forEach((i) => { roles[i] = "ignore"; });
  // Sin cabecera reconocible: código en la primera columna con datos, descripción en la siguiente, importe en la última numérica.
  if (best.score <= 0) {
    const sample = rows.slice(0, 40);
    const width = Math.max(0, ...sample.map((r) => r.length));
    const numeric = Array.from({ length: width }, (_, i) => sample.filter((r) => parseAmount(r[i]) !== null && typeof r[i] !== "string").length);
    const lastNum = numeric.lastIndexOf(Math.max(...numeric, 0));
    const out: ColumnRole[] = Array.from({ length: width }, () => "ignore");
    if (width > 0) out[0] = "code";
    if (width > 1) out[1] = "description";
    if (lastNum > 1) out[lastNum] = "amount";
    return { headerRow: -1, columns: out, accountDigits: 2 };
  }
  // Si hay "cuenta" y "subcuenta", es la plantilla de Filma; si solo hay "cuenta", es el código.
  if (roles.includes("account") && !roles.includes("subaccount") && !roles.includes("code")) {
    roles[roles.indexOf("account")] = "code";
  }
  return { headerRow: best.row, columns: roles, accountDigits: 2 };
}

// ─── Códigos ─────────────────────────────────────────────────────────────────

const SEP = /[.\-/_\s]+/;
export const codeSegments = (code: string) => code.split(SEP).filter(Boolean);

/** Los n primeros segmentos de un código, con sus separadores originales ("01-02-003", 2 → "01-02"). */
export function codePrefix(code: string, n: number): string {
  const re = /[^.\-/_\s]+/g;
  let m: RegExpExecArray | null, count = 0, end = 0;
  while ((m = re.exec(code))) { count++; end = m.index + m[0].length; if (count === n) break; }
  return code.slice(0, end);
}

/** ¿b cuelga de a? (por segmentos, o por dígitos si no hay separadores) */
function isDescendant(a: string, b: string): boolean {
  if (a === b) return false;
  const sa = codeSegments(a), sb = codeSegments(b);
  if (sa.length > 1 || sb.length > 1) return sb.length > sa.length && sa.every((x, i) => x === sb[i]);
  return b.startsWith(a) && b.length > a.length;
}

// ─── Armar el presupuesto ────────────────────────────────────────────────────

interface Row { row: number; code: string; account: string; sub: string; description: string; amount: number | null }

export function parseBudget(rows: Cell[][], mapping: Mapping): ParsedBudget {
  const issues: Issue[] = [];
  const col = (role: ColumnRole) => mapping.columns.indexOf(role);
  const cCode = col("code"), cAcc = col("account"), cSub = col("subaccount"), cDesc = col("description");
  const cAmt = col("amount"), cQty = col("quantity"), cUnits = col("units"), cPrice = col("price");
  const twoColumns = cAcc >= 0 && cSub >= 0;
  if (cCode < 0 && !twoColumns) {
    return { accounts: [], issues: [{ level: "error", message: "Indica qué columna es el código (o las columnas Cuenta y Subcuenta)" }], total: 0, subCount: 0, skippedRows: 0 };
  }
  if (cAmt < 0 && cPrice < 0) issues.push({ level: "warning", message: "No hay columna de importe ni de precio: todas las subcuentas irán a 0" });

  const amountOf = (r: Cell[]): number | null => {
    if (cAmt >= 0) { const a = parseAmount(r[cAmt]); if (a !== null) return a; }
    if (cPrice >= 0) {
      const p = parseAmount(r[cPrice]);
      if (p === null) return null;
      const q = cQty >= 0 ? parseAmount(r[cQty]) ?? 1 : 1;
      const u = cUnits >= 0 ? parseAmount(r[cUnits]) ?? 1 : 1;
      return Math.round(p * q * u * 100) / 100;
    }
    return null;
  };

  const data: Row[] = [];
  let skippedRows = 0;
  rows.forEach((r, i) => {
    if (i <= mapping.headerRow || !r) return;
    const description = cDesc >= 0 ? cellText(r[cDesc]) : "";
    const amount = amountOf(r);
    const code = cCode >= 0 ? cellText(r[cCode]) : "";
    const account = twoColumns ? cellText(r[cAcc]) : "";
    const sub = twoColumns ? cellText(r[cSub]) : "";
    if (!code && !account && !sub) {
      if (!description) return; // fila vacía
      if (/^(total|subtotal|suma)\b/i.test(norm(description))) { skippedRows++; return; }
      if (amount) issues.push({ level: "warning", row: i + 1, message: `Fila ${i + 1} sin código ("${description.slice(0, 40)}", ${amount}): no se importa` });
      skippedRows++;
      return;
    }
    // Filas de total con la palabra en la columna del código ("TOTAL", "Suma").
    if (/^(total|subtotal|suma)\b/i.test(norm(code || account))) { skippedRows++; return; }
    data.push({ row: i + 1, code, account, sub, description, amount });
  });

  const accounts = new Map<string, ImportAccount>();
  const ensureAccount = (code: string, description: string | null, row?: number, stated?: number | null) => {
    let a = accounts.get(code);
    if (!a) {
      a = { code, description: description || `Cuenta ${code}`, statedTotal: stated ?? null, subs: [], synthetic: description === null };
      accounts.set(code, a);
    } else if (description !== null) {
      if (a.synthetic) { a.description = description; a.synthetic = false; }
      else if (description && a.description !== description) issues.push({ level: "info", row, code, message: `La cuenta ${code} aparece dos veces con nombres distintos; se usa "${a.description}"` });
      if (stated != null && a.statedTotal == null) a.statedTotal = stated;
    }
    return a;
  };
  const subCodes = new Set<string>();
  const addSub = (accCode: string, r: Row, code: string) => {
    if (subCodes.has(code)) { issues.push({ level: "error", row: r.row, code, message: `Código repetido ${code} (fila ${r.row}): se ignora la segunda` }); return; }
    subCodes.add(code);
    const a = accounts.get(accCode) || ensureAccount(accCode, null);
    a.subs.push({ code, description: r.description || code, budgeted: Math.round((r.amount ?? 0) * 100) / 100, row: r.row });
  };

  if (twoColumns) {
    for (const r of data) {
      if (!r.sub) ensureAccount(r.account || r.code, r.description || null, r.row, r.amount);
      else if (!r.account) issues.push({ level: "warning", row: r.row, code: r.sub, message: `Subcuenta ${r.sub} (fila ${r.row}) sin cuenta: no se importa` });
      else addSub(r.account, r, r.sub);
    }
  } else {
    const codes = data.map((r) => r.code);
    const noSeparators = codes.every((c) => codeSegments(c).length === 1);
    const levels = codes.map((c) => (noSeparators ? (c.length <= mapping.accountDigits ? 1 : 2) : codeSegments(c).length));
    const minLevel = levels.length ? Math.min(...levels) : 1;
    // Todas las filas al mismo nivel ("01.01", "01.02", "02.01"): no hay filas
    // de cuenta; la cuenta es el primer segmento y todas son subcuentas.
    const accountLevel = new Set(levels).size === 1 && minLevel > 1 ? 1 : minLevel;
    const accountCodeOf = (c: string): string => {
      if (noSeparators) return c.slice(0, Math.max(1, mapping.accountDigits));
      return codePrefix(c, accountLevel);
    };
    data.forEach((r, i) => {
      const isAccount = levels[i] === accountLevel && (noSeparators ? r.code.length <= mapping.accountDigits : true);
      const hasChildren = data.some((o) => isDescendant(r.code, o.code));
      if (isAccount) {
        ensureAccount(r.code, r.description || null, r.row, r.amount);
        if (!hasChildren && r.amount) {
          const subCode = `${r.code}-00`;
          issues.push({ level: "warning", row: r.row, code: r.code, message: `La cuenta ${r.code} no tiene subcuentas: se crea la subcuenta ${subCode} con su importe` });
          addSub(r.code, { ...r }, subCode);
        }
        return;
      }
      if (hasChildren) return; // nivel intermedio: su importe es un subtotal
      addSub(accountCodeOf(r.code), r, r.code);
    });
  }

  const list = [...accounts.values()];
  for (const a of list) {
    if (a.synthetic) issues.push({ level: "warning", code: a.code, message: `La cuenta ${a.code} no tiene fila propia: se crea como "${a.description}"` });
    const sum = a.subs.reduce((t, s) => t + s.budgeted, 0);
    if (a.statedTotal !== null && a.subs.length && Math.abs(a.statedTotal - sum) > 0.5) {
      issues.push({ level: "warning", code: a.code, message: `La cuenta ${a.code} dice ${fmt(a.statedTotal)} pero sus subcuentas suman ${fmt(sum)} (diferencia ${fmt(a.statedTotal - sum)})` });
    }
    a.subs.filter((s) => s.budgeted < 0).forEach((s) => issues.push({ level: "warning", row: s.row, code: s.code, message: `Importe negativo en ${s.code}: ${fmt(s.budgeted)}` }));
  }
  const empty = list.filter((a) => !a.subs.length);
  if (empty.length) issues.push({ level: "info", message: `${empty.length} cuenta${empty.length === 1 ? "" : "s"} sin subcuentas (se crean vacías): ${empty.slice(0, 6).map((a) => a.code).join(", ")}${empty.length > 6 ? "…" : ""}` });
  const zero = list.reduce((t, a) => t + a.subs.filter((s) => s.budgeted === 0).length, 0);
  if (zero) issues.push({ level: "info", message: `${zero} subcuenta${zero === 1 ? "" : "s"} con importe 0` });
  const subCount = list.reduce((t, a) => t + a.subs.length, 0);
  if (!subCount) issues.unshift({ level: "error", message: "No se ha encontrado ninguna subcuenta: revisa el mapeo de columnas" });

  list.sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }));
  list.forEach((a) => a.subs.sort((x, y) => x.code.localeCompare(y.code, "es", { numeric: true })));
  const total = Math.round(list.reduce((t, a) => t + a.subs.reduce((u, s) => u + s.budgeted, 0), 0) * 100) / 100;
  return { accounts: list, issues, total, subCount, skippedRows };
}

const fmt = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Versiones y comparación ─────────────────────────────────────────────────

/** Línea plana de presupuesto (así se guardan las versiones). */
export interface FlatLine { a: string; ad: string; c: string; d: string; b: number }

export function flatten(accounts: { code: string; description: string; subs: { code: string; description: string; budgeted: number }[] }[]): FlatLine[] {
  return accounts.flatMap((a) => (a.subs.length ? a.subs.map((s) => ({ a: a.code, ad: a.description, c: s.code, d: s.description, b: s.budgeted })) : [{ a: a.code, ad: a.description, c: "", d: "", b: 0 }]));
}

export function unflatten(lines: FlatLine[]): ImportAccount[] {
  const map = new Map<string, ImportAccount>();
  for (const l of lines) {
    let a = map.get(l.a);
    if (!a) { a = { code: l.a, description: l.ad, statedTotal: null, subs: [] }; map.set(l.a, a); }
    if (l.c) a.subs.push({ code: l.c, description: l.d, budgeted: l.b, row: 0 });
  }
  return [...map.values()];
}

export interface CompareRow { code: string; account: string; description: string; a: number | null; b: number | null; diff: number; status: "added" | "removed" | "changed" | "same" }

/** Compara dos presupuestos subcuenta a subcuenta (por código). */
export function compareBudgets(a: FlatLine[], b: FlatLine[]): { rows: CompareRow[]; totalA: number; totalB: number } {
  const A = new Map(a.filter((l) => l.c).map((l) => [l.c, l]));
  const B = new Map(b.filter((l) => l.c).map((l) => [l.c, l]));
  const codes = [...new Set([...A.keys(), ...B.keys()])].sort((x, y) => x.localeCompare(y, "es", { numeric: true }));
  const rows = codes.map((code) => {
    const x = A.get(code), y = B.get(code);
    const va = x ? x.b : null, vb = y ? y.b : null;
    const status: CompareRow["status"] = !x ? "added" : !y ? "removed" : Math.abs(x.b - y.b) > 0.004 || x.d !== y.d ? "changed" : "same";
    return { code, account: (y || x)!.a, description: (y || x)!.d, a: va, b: vb, diff: Math.round(((vb ?? 0) - (va ?? 0)) * 100) / 100, status };
  });
  const sum = (ls: FlatLine[]) => Math.round(ls.reduce((t, l) => t + (l.b || 0), 0) * 100) / 100;
  return { rows, totalA: sum(a), totalB: sum(b) };
}

/** Limpia lo que llega del navegador antes de planificar en el servidor. */
export function sanitizeAccounts(input: unknown): ImportAccount[] {
  if (!Array.isArray(input)) return [];
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
  return input.slice(0, 2000).map((a) => {
    const x = (a || {}) as Record<string, unknown>;
    const subs = Array.isArray(x.subs) ? x.subs.slice(0, 5000) : [];
    return {
      code: str(x.code, 60), description: str(x.description) || str(x.code, 60), statedTotal: null,
      subs: subs.map((s) => { const y = (s || {}) as Record<string, unknown>; return { code: str(y.code, 60), description: str(y.description) || str(y.code, 60), budgeted: num(y.budgeted), row: 0 }; }).filter((s) => s.code),
    };
  }).filter((a) => a.code);
}
