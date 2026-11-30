// ─── Lectura de tickets y facturas de caja ───────────────────────────────────
// Del texto de un ticket (OCR local) a una propuesta: CIF, nombre del
// establecimiento, nº, fecha, total, desglose de IVA por tipos y la tarjeta
// usada. Se apoya en la lectura de facturas de Codificar y añade lo propio de
// los tickets. Solo propone: quien revisa confirma o escribe a mano.

import { datesIn, parseAmount, parseInvoiceText, validTaxId } from "@/lib/ocr/parseInvoice";

export interface VatLine { rate: number; base: number; vat: number }

export interface TicketRead {
  supplierTaxId: string;
  supplierName: string;
  number: string;
  date: string;          // AAAA-MM-DD
  total: number | null;
  base: number | null;
  vatLines: VatLine[];
  irpfRate: number;
  irpfAmount: number;
  cardLast4: string;
  currency: string;      // EUR, USD, GBP…
  /** Factura completa (con datos del cliente) o factura simplificada / ticket. */
  documentType: "ticket" | "invoice";
  /** Otros NIF leídos (p. ej. el del cliente en una factura). */
  otherTaxIds: string[];
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const VAT_RATES = [0, 4, 5, 10, 21];

const NOISE = /^(factura|ticket|simplificada|fecha|hora|nif|cif|tel|telf|telefono|c\/|calle|avda|avenida|www\.|http|cliente|mesa|camarero|caja|op\b|n[ºo°]|copia|gracias|iva|total|base|tarjeta|\*|-{3,}|={3,})/;

/** Nombre del establecimiento: primera línea con letras de la cabecera que no sea ruido. */
function merchantName(lines: string[]): string {
  for (const l of lines.slice(0, 8)) {
    const n = norm(l).trim();
    if (n.length < 3 || NOISE.test(n)) continue;
    if (!/[a-z]{3,}/.test(n)) continue;
    if (datesIn(l).length || /\d{5,}/.test(l)) continue;
    return l.replace(/[^\p{L}\p{N}&.,'\- ]/gu, "").replace(/\s+/g, " ").trim();
  }
  return "";
}

/** Desglose de IVA: líneas con un tipo (21 %, 10 %…) y uno o dos importes (base y cuota). */
function vatBreakdown(lines: string[]): VatLine[] {
  const out: VatLine[] = [];
  for (const l of lines) {
    const n = norm(l);
    if (/irpf|retencion/.test(n)) continue;
    const pm = l.match(/(\d{1,2}(?:[.,]0{1,2})?)\s*%/);
    if (!pm) continue;
    const rate = parseAmount(pm[1]);
    if (rate === null || !VAT_RATES.includes(rate)) continue;
    const rest = l.replace(pm[0], " ");
    const amounts = (rest.match(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[.,]\d{2}/g) || []).map((a) => parseAmount(a)!).filter((a) => a !== null);
    if (amounts.length >= 2) {
      // Base y cuota en cualquier orden: la cuota es la que cuadra con el tipo.
      const [a, b] = amounts.slice(-2);
      const fitsAB = Math.abs(r2(a * rate / 100) - b) <= 0.02;
      const fitsBA = Math.abs(r2(b * rate / 100) - a) <= 0.02;
      if (fitsAB) out.push({ rate, base: a, vat: b });
      else if (fitsBA) out.push({ rate, base: b, vat: a });
      else if (amounts.length >= 3) {
        // "21% 10,00 2,10 12,10": base, cuota, total
        const [x, y] = amounts.slice(-3);
        if (Math.abs(r2(x * rate / 100) - y) <= 0.02) out.push({ rate, base: x, vat: y });
      }
    } else if (amounts.length === 1 && /cuota|iva/.test(n)) {
      const vat = amounts[0];
      out.push({ rate, base: rate ? r2(vat * 100 / rate) : 0, vat });
    }
  }
  // Sin duplicados por tipo (la misma línea repetida en el ticket).
  const seen = new Set<string>();
  return out.filter((v) => { const k = `${v.rate}|${v.base}|${v.vat}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

function totalOf(lines: string[]): number | null {
  const pick = (re: RegExp, not?: RegExp) => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const n = norm(lines[i]);
      if (!re.test(n) || (not && not.test(n))) continue;
      const amounts = (lines[i].replace(/\d+(?:[.,]\d+)?\s*%/g, " ").match(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[.,]\d{2}/g) || []).map((a) => parseAmount(a)).filter((a): a is number => a !== null);
      if (amounts.length) return amounts[amounts.length - 1];
      const next = (lines[i + 1] || "").match(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[.,]\d{2}/g);
      if (next?.length) return parseAmount(next[next.length - 1]);
    }
    return null;
  };
  return pick(/total\s*(?:a pagar|eur|€|factura|ticket)|importe total|a pagar|total\b/, /subtotal|base|total iva|total cuota|sin iva/)
    ?? pick(/importe|venta|tarjeta|efectivo|entregado/, /cambio|devolver/);
}

export function parseTicketText(text: string, opts: { exclude?: string[] } = {}): TicketRead {
  // Números partidos por el PDF o el OCR ("T-2026-  0381").
  text = text.replace(/([\-\/])[ \t]+(?=\d)/g, "$1");
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const all = lines.join("\n");
  const n = norm(all);
  const props = parseInvoiceText(text, opts);
  const get = (f: string) => props.find((p) => p.field === f);

  const tax = get("supplierTaxId");
  const supplierTaxId = tax ? String(tax.value) : "";
  const otherTaxIds = (tax?.alternatives || []).map(String);

  // Nº: ticket o factura simplificada
  let number = get("supplierNumber") ? String(get("supplierNumber")!.value) : "";
  if (!number) {
    const m = all.match(/(?:ticket|tiquet|n[ºo°]\s*(?:de\s*)?(?:ticket|operaci[oó]n|doc(?:umento)?)|fra\.?\s*simpl\w*|factura simplificada)\s*(?:n[ºo°.]*)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-\/._]{2,20})/i);
    if (m && /\d/.test(m[1]) && !validTaxId(m[1])) number = m[1].replace(/[.,;:]+$/, "");
  }

  const date = get("invoiceDate") ? String(get("invoiceDate")!.value) : (datesIn(all)[0]?.value || "");

  const vatLines = vatBreakdown(lines);
  let total = totalOf(lines);
  const propTotal = get("totalAmount");
  if (total === null && propTotal) total = Number(propTotal.value);
  let base: number | null = vatLines.length ? r2(vatLines.reduce((s, v) => s + v.base, 0)) : (get("baseAmount") ? Number(get("baseAmount")!.value) : null);

  const irpfRate = get("irpfRate") ? Number(get("irpfRate")!.value) : 0;
  const irpfAmount = get("irpfAmount") ? Number(get("irpfAmount")!.value) : 0;

  // Un solo tipo sin desglose: se deduce la base del total.
  if (!vatLines.length && total !== null) {
    const rate = get("vatRate") ? Number(get("vatRate")!.value) : null;
    if (rate !== null) {
      const b = r2(total / (1 + rate / 100 - irpfRate / 100));
      vatLines.push({ rate, base: b, vat: r2(b * rate / 100) });
      base = b;
    }
  }

  const card = all.match(/(?:\*{2,}|x{2,}|•{2,})\s?(\d{4})\b/i) || all.match(/tarjeta[^\n]{0,30}?(\d{4})\b/i);
  const currency = /\$|usd\b/.test(n) ? "USD" : /£|gbp\b/.test(n) ? "GBP" : /\bchf\b/.test(n) ? "CHF" : /\bmxn\b/.test(n) ? "MXN" : "EUR";
  const fullInvoice = /factura/.test(n) && !/simplificada/.test(n) && otherTaxIds.length > 0;

  return {
    supplierTaxId,
    supplierName: merchantName(lines),
    number,
    date,
    total,
    base,
    vatLines,
    irpfRate,
    irpfAmount,
    cardLast4: card ? card[1] : "",
    currency,
    documentType: fullInvoice ? "invoice" : "ticket",
    otherTaxIds,
  };
}

/** CIF/NIF español con su dígito o letra de control correctos. */
export const isValidTaxId = (s: string) => validTaxId(s);
export const cleanTaxId = (s: string) => s.toUpperCase().replace(/[\s\-.]/g, "").replace(/^ES(?=[A-Z0-9]{9}$)/, "");
/** Persona física o profesional (DNI/NIE): a sus facturas se les retiene IRPF. */
export const isPersonTaxId = (s: string) => /^(\d{8}[A-Z]|[XYZ]\d{7}[A-Z]|[KLM]\d{7}[A-Z0-9])$/.test(cleanTaxId(s));
/** NIF extranjero (VAT de otro país de la UE u otro formato). */
export const isForeignTaxId = (s: string) => { const t = s.toUpperCase().replace(/[\s\-.]/g, ""); return /^[A-Z]{2}[A-Z0-9]{5,14}$/.test(t) && !t.startsWith("ES") && !validTaxId(t); };
