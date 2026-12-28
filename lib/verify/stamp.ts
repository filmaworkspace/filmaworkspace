// ─── Sello de verificación en el PDF ─────────────────────────────────────────
// Código de barras con el número de control y, debajo, el número en texto y
// dónde comprobarlo. Sin dependencias del navegador: lo usan también los PDF
// que se generan en el servidor (Filma Sign).

import type { jsPDF } from "jspdf";
import { drawCode128 } from "./code128";
import { formatVerifyCode } from "./code";

export const VERIFY_PATH = "/verificar";

/** Dominio que se imprime ("filmaworkspace.com/verificar"). */
export function verifyHost(): string {
  const env = process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "";
  const origin = env || (typeof window !== "undefined" ? window.location.origin : "https://filmaworkspace.com");
  return origin.replace(/^https?:\/\//, "").replace(/\/$/, "") + VERIFY_PATH;
}

/** Alto que ocupa el sello (mm) para un ancho dado. */
export const stampHeight = (w = 36) => w * 0.16 + 5.2;

/**
 * Dibuja el sello con la esquina superior izquierda en (x, y) y ancho w (mm).
 * Deja libre alrededor unos 2 mm (margen blanco que necesita el lector).
 * `tone`: "dark" sobre fondo blanco (lo normal) o "light" si hay que poner
 * una caja blanca detrás (portadas a sangre).
 */
export function drawVerifyStamp(pdf: jsPDF, code: string, x: number, y: number, w = 36, opts: { align?: "left" | "center" | "right"; box?: boolean } = {}) {
  const barH = w * 0.16;
  const h = stampHeight(w);
  const prev = { font: pdf.getFont(), size: pdf.getFontSize(), color: pdf.getTextColor() };
  if (opts.box) { pdf.setFillColor(255, 255, 255); pdf.roundedRect(x - 2.5, y - 1.8, w + 5, h + 2.6, 1, 1, "F"); }
  drawCode128(pdf, code, x, y, w, barH);
  const cx = opts.align === "left" ? x : opts.align === "right" ? x + w : x + w / 2;
  const align = opts.align || "center";
  pdf.setTextColor(30, 34, 44);
  pdf.setFont("courier", "bold"); pdf.setFontSize(6.6);
  pdf.text(`Nº control ${formatVerifyCode(code)}`, cx, y + barH + 2.5, { align });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(5);
  pdf.setTextColor(120, 126, 140);
  pdf.text(`Verifica en ${verifyHost()}`, cx, y + barH + 4.7, { align });
  pdf.setFont(prev.font.fontName, prev.font.fontStyle); pdf.setFontSize(prev.size); pdf.setTextColor(prev.color);
  return h;
}
