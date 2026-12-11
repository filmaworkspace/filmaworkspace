// ─── Hoja de rodaje en PDF ───────────────────────────────────────────────────
// A4 vertical con el orden de una hoja clásica: cabecera negra con el día,
// la fecha y los horarios; localizaciones; secuencias; reparto y equipo con
// su citación; lo que hay que tener preparado; notas y avance del día
// siguiente. Tablas compactas que siguen en otra página si no caben.

import jsPDF from "jspdf";
import { logoPng } from "@/lib/slate/pdfAssets";
import { longDate, type CallSheet } from "@/lib/slate/callSheet";

type RGB = [number, number, number];
const INK: RGB = [29, 32, 31], TEXT: RGB = [75, 85, 99], MUTED: RGB = [156, 163, 175], RULE: RGB = [229, 231, 235], HEAD: RGB = [244, 244, 242];
const ORANGE: RGB = [238, 154, 94];
const W = 210, H = 297, M = 12, CW = W - 2 * M, BOTTOM = H - 16;

interface Col { label: string; w: number; align?: "right" }

function label(pdf: jsPDF, t: string, x: number, y: number, color: RGB = MUTED) {
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.4); pdf.setTextColor(...color);
  pdf.text(t.toUpperCase(), x, y, { charSpace: 0.35 });
}

function section(pdf: jsPDF, y: number, title: string, need = 16) {
  if (y + need > BOTTOM) { pdf.addPage(); y = M + 4; }
  label(pdf, title, M, y, INK);
  return y + 2.5;
}

/** Tabla compacta con cabecera gris; filas con varias líneas; salto de página repitiendo la cabecera. */
function table(pdf: jsPDF, y: number, cols: Col[], rows: { cells: string[]; group?: string }[]) {
  const total = cols.reduce((s, c) => s + c.w, 0);
  const ws = cols.map((c) => (c.w / total) * CW);
  const head = () => {
    pdf.setFillColor(...HEAD); pdf.rect(M, y, CW, 5.4, "F");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.6); pdf.setTextColor(...TEXT);
    let x = M;
    cols.forEach((c, i) => { pdf.text(c.label, c.align === "right" ? x + ws[i] - 1.6 : x + 1.6, y + 3.6, c.align === "right" ? { align: "right" } : undefined); x += ws[i]; });
    y += 5.4;
  };
  head();
  for (const r of rows) {
    if (r.group) {
      if (y + 10 > BOTTOM) { pdf.addPage(); y = M + 4; head(); }
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(...INK);
      pdf.text(r.group, M + 1.6, y + 3.7);
      y += 5;
      continue;
    }
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
    const lines = r.cells.map((t, i) => pdf.splitTextToSize(t || "", ws[i] - 3.2) as string[]);
    const h = Math.max(...lines.map((l) => l.length), 1) * 3.5 + 2.2;
    if (y + h > BOTTOM) { pdf.addPage(); y = M + 4; head(); }
    let x = M;
    lines.forEach((l, i) => {
      pdf.setFont("helvetica", i === 0 ? "bold" : "normal"); pdf.setFontSize(8); pdf.setTextColor(...INK);
      pdf.text(l, cols[i].align === "right" ? x + ws[i] - 1.6 : x + 1.6, y + 3.6, cols[i].align === "right" ? { align: "right" } : undefined);
      x += ws[i];
    });
    y += h;
    pdf.setDrawColor(...RULE); pdf.setLineWidth(0.2); pdf.line(M, y, M + CW, y);
  }
  return y + 5;
}

function paragraph(pdf: jsPDF, y: number, text: string) {
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(...INK);
  for (const line of pdf.splitTextToSize(text, CW) as string[]) {
    if (y + 4 > BOTTOM) { pdf.addPage(); y = M + 4; }
    pdf.text(line, M, y + 3); y += 3.9;
  }
  return y + 4;
}

export async function callSheetPdf(s: CallSheet): Promise<jsPDF> {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Cabecera
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(...TEXT);
  pdf.text(s.project, M, M + 3);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.4); pdf.setTextColor(...MUTED);
  pdf.text("ORDEN DE RODAJE", W - M, M + 3, { align: "right", charSpace: 0.35 });

  const top = M + 6, hh = 30;
  pdf.setFillColor(18, 18, 18); pdf.rect(M, top, CW, hh, "F");
  pdf.setFillColor(...ORANGE); pdf.rect(M, top + hh - 0.8, CW, 0.8, "F");
  label(pdf, `Día de rodaje`, M + 6, top + 7, [170, 170, 170]);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(26); pdf.setTextColor(...ORANGE);
  pdf.text(String(s.dayNumber), M + 6, top + 19);
  const nw = pdf.getTextWidth(String(s.dayNumber));
  pdf.setFontSize(11); pdf.setTextColor(150, 150, 150);
  pdf.text(`de ${s.totalDays}`, M + 8 + nw, top + 19);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(255, 255, 255);
  pdf.text(longDate(s.date) || "Sin fecha", M + 6, top + 25.5);

  // Horarios a la derecha
  const facts: [string, string][] = [["Citación", s.callTime || "—"], ["Fin", s.wrapTime || "—"], ["Páginas", s.pages]];
  if (s.sun) facts.push(["Luz", `${s.sun.sunrise} – ${s.sun.sunset}`]);
  let fx = W - M - 6;
  for (const [l, v] of [...facts].reverse()) {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(l === "Citación" ? 15 : 11);
    const w = Math.max(pdf.getTextWidth(v), 12);
    fx -= w;
    pdf.setTextColor(255, 255, 255); pdf.text(v, fx, top + 19);
    label(pdf, l, fx, top + 12.5, [170, 170, 170]);
    fx -= 9;
  }

  let y = top + hh + 8;

  // Lugar y localizaciones
  if (s.place || s.locations.length) {
    y = section(pdf, y, "Dónde");
    const rows = [
      ...(s.place ? [{ cells: ["Citación", s.place, "", ""] }] : []),
      ...s.locations.map((l) => ({ cells: [l.name, l.address || "—", l.parking || "—", l.hospital || "—"] })),
    ];
    y = table(pdf, y, [{ label: "Lugar", w: 22 }, { label: "Dirección", w: 34 }, { label: "Aparcamiento", w: 22 }, { label: "Hospital más cercano", w: 22 }], rows);
  }

  // Secuencias
  y = section(pdf, y, `Secuencias · ${s.pages} págs.`);
  y = table(pdf, y,
    [{ label: "Sec.", w: 7 }, { label: "Decorado", w: 26 }, { label: "Momento", w: 14 }, { label: "Día h.", w: 7 }, { label: "Págs.", w: 7, align: "right" }, { label: "Reparto", w: 12 }, { label: "Resumen", w: 37 }],
    s.scenes.map((x) => ({ cells: [x.code, `${x.setting}. ${x.location}`, x.time, x.storyDay || "", x.pages, x.cast.join(", "), x.summary] })));

  // Reparto
  if (s.cast.length) {
    y = section(pdf, y, "Reparto");
    y = table(pdf, y, [{ label: "Nº", w: 5 }, { label: "Personaje", w: 22 }, { label: "Intérprete", w: 24 }, { label: "Citación", w: 10 }, { label: "Teléfono", w: 16 }],
      s.cast.map((c) => ({ cells: [c.number ? String(c.number) : "", c.name, c.actor || "Por decidir", c.call || "—", c.phone] })));
  }

  // Equipo por departamento
  if (s.crew.length) {
    y = section(pdf, y, "Equipo");
    const rows: { cells: string[]; group?: string }[] = [];
    let dept = "";
    for (const c of s.crew) {
      if (c.department !== dept) { dept = c.department; rows.push({ cells: [], group: dept }); }
      rows.push({ cells: [c.position || "—", c.name, c.call || "—", c.phone] });
    }
    y = table(pdf, y, [{ label: "Puesto", w: 24 }, { label: "Nombre", w: 28 }, { label: "Citación", w: 10 }, { label: "Teléfono", w: 16 }], rows);
  }

  // Necesidades
  if (s.needs.length) {
    y = section(pdf, y, "Preparado para el día");
    y = table(pdf, y, [{ label: "Departamento", w: 22 }, { label: "Elementos", w: 78 }], s.needs.map((n) => ({ cells: [n.label, n.items.join(", ")] })));
  }

  if (s.notes.trim()) { y = section(pdf, y, "Notas"); y = paragraph(pdf, y + 1, s.notes); }

  if (s.next) {
    y = section(pdf, y, `Avance · día ${s.next.dayNumber}${s.next.date ? ` · ${longDate(s.next.date)}` : ""}`);
    y = s.next.scenes.length
      ? table(pdf, y, [{ label: "Sec.", w: 8 }, { label: "Decorado", w: 80 }, { label: "Págs.", w: 10, align: "right" }], s.next.scenes.map((x) => ({ cells: [x.code, x.heading, x.pages] })))
      : paragraph(pdf, y + 1, "Sin secuencias todavía.");
  }

  // Pie: número de página y logo en la última
  const pages = pdf.getNumberOfPages();
  const logo = await logoPng("/logo-slate-full.svg", 683, 151);
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(...MUTED);
    pdf.text(`${s.project} · Día ${s.dayNumber} · ${p}/${pages}`, M, H - 8);
    if (p === pages && logo) pdf.addImage(logo, "PNG", W - M - 20, H - 11.2, 20, 20 * 151 / 683);
  }
  return pdf;
}
