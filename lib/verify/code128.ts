// ─── Código de barras Code 128 (juego B) ─────────────────────────────────────
// Sin dependencias: devuelve la secuencia de anchos de barras y espacios y la
// dibuja con rectángulos en jsPDF, así sale nítido a cualquier tamaño.

import type { jsPDF } from "jspdf";

const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232",
];
const STOP = "2331112";
const START_B = 104;

/** Anchos (en módulos) alternando barra, espacio, barra… sin márgenes. */
export function code128Widths(text: string): number[] {
  const values: number[] = [START_B];
  for (const ch of text) {
    const v = ch.charCodeAt(0) - 32;
    if (v < 0 || v > 94) throw new Error(`Carácter no válido para Code 128: ${ch}`);
    values.push(v);
  }
  let sum = START_B;
  for (let i = 1; i < values.length; i++) sum += i * values[i];
  values.push(sum % 103);
  const s = values.map((v) => PATTERNS[v]).join("") + STOP;
  return [...s].map(Number);
}

/** Módulos totales (sin márgenes). */
export const code128Modules = (text: string) => code128Widths(text).reduce((a, b) => a + b, 0);

/** Dibuja el código en (x, y) con ancho w y alto h (mm), en negro. Deja tú los márgenes blancos alrededor. */
export function drawCode128(pdf: jsPDF, text: string, x: number, y: number, w: number, h: number) {
  const widths = code128Widths(text);
  const unit = w / widths.reduce((a, b) => a + b, 0);
  pdf.setFillColor(0, 0, 0);
  let cx = x;
  widths.forEach((m, i) => {
    if (i % 2 === 0) pdf.rect(cx, y, m * unit, h, "F");
    cx += m * unit;
  });
}
