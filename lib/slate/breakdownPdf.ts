// ─── Hojas de desglose en PDF ────────────────────────────────────────────────
// Una página A4 vertical por secuencia, como las hojas clásicas: cabecera con
// número, encabezado, páginas y día de rodaje; resumen; y una rejilla de
// cajas por departamento con el color de cada uno (o grises en B/N). El logo
// de Slate va una sola vez, discreto, al pie de la última página.

import jsPDF from "jspdf";
import { logoPng } from "@/lib/slate/pdfAssets";
import {
  CAST_COLOR, ELEMENT_CATEGORIES, fmtEighths, sceneHeading,
  type CharacterItem, type DayItem, type LocationItem, type SceneItem,
} from "@/lib/slate/production";

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const INK: RGB = [29, 32, 31], TEXT: RGB = [75, 85, 99], MUTED: RGB = [156, 163, 175], RULE: RGB = [229, 231, 235];
const W = 210, H = 297, M = 12, CW = W - 2 * M;
const MO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fmtDate = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`; };

const label = (pdf: jsPDF, t: string, x: number, y: number, right = false) => {
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.4); pdf.setTextColor(...MUTED);
  const u = t.toUpperCase(), w = pdf.getTextWidth(u) + 0.35 * (u.length - 1);
  pdf.text(u, right ? x - w : x, y, { charSpace: 0.35 });
};

export async function downloadBreakdownSheets(project: string, scenes: SceneItem[], data: {
  characters: CharacterItem[]; locations: LocationItem[]; days: DayItem[];
}, opts: { bw: boolean; emptyBoxes: boolean }) {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const days = [...data.days].sort((a, b) => a.order - b.order);
  const tint = (c: string): RGB => (opts.bw ? [82, 82, 82] : hex(c));

  scenes.forEach((s, idx) => {
    if (idx) pdf.addPage();
    const loc = data.locations.find((l) => l.id === s.locationId)?.name;
    const dayIdx = days.findIndex((d) => d.id === s.dayId);
    const day = dayIdx >= 0 ? days[dayIdx] : null;

    // Cabecera
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(...TEXT);
    pdf.text(project, M, M + 3);
    label(pdf, "Hoja de desglose", W - M, M + 3, true);
    pdf.setFillColor(18, 18, 18); pdf.rect(M, M + 6, CW, 22, "F");
    pdf.setFont("courier", "bold"); pdf.setFontSize(24); pdf.setTextColor(...(opts.bw ? [255, 255, 255] as RGB : hex("#EE9A5E")));
    const num = `${s.episode ? `${s.episode}/` : ""}${s.number}`;
    pdf.text(num, M + 6, M + 21);
    const nw = pdf.getTextWidth(num);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.setTextColor(255, 255, 255);
    const head = pdf.splitTextToSize(sceneHeading(s, loc), CW - nw - 60) as string[];
    pdf.text(head.slice(0, 2), M + 12 + nw, M + 17.5 - (head.length > 1 ? 2.5 : 0));
    // Datos a la derecha
    const facts: [string, string][] = [["Págs.", fmtEighths(s.eighths) || "0"], ["Día", day ? `${dayIdx + 1}` : "—"]];
    if (day?.date) facts.push(["Fecha", fmtDate(day.date)]);
    let fx = W - M - 6;
    for (const [l, v] of [...facts].reverse()) {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(10);
      const w = Math.max(pdf.getTextWidth(v), 9);
      fx -= w;
      pdf.setTextColor(255, 255, 255); pdf.text(v, fx, M + 21);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.8); pdf.setTextColor(170, 170, 170); pdf.text(l.toUpperCase(), fx, M + 14.5, { charSpace: 0.3 });
      fx -= 7;
    }

    let y = M + 35;
    // Resumen
    label(pdf, "Resumen", M, y); y += 4;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(...INK);
    const sum = pdf.splitTextToSize(s.summary || "—", CW) as string[];
    pdf.text(sum.slice(0, 4), M, y); y += sum.slice(0, 4).length * 4.4 + 4;

    // Cajas: reparto primero, a todo el ancho; luego departamentos en dos columnas
    type Box = { label: string; color: string; items: string[]; full?: boolean };
    const boxes: Box[] = ([
      { label: "Reparto", color: CAST_COLOR, items: s.characterIds.map((id) => data.characters.find((c) => c.id === id)?.name).filter((x): x is string => !!x), full: true },
      ...ELEMENT_CATEGORIES.map((c) => ({ label: c.label, color: c.color, items: s.elements?.[c.key] || [] })),
    ] as Box[]).filter((b) => opts.emptyBoxes || b.items.length || b.full);
    if (s.notes) boxes.push({ label: "Notas", color: "#475569", items: [s.notes], full: true });

    const colW = (CW - 5) / 2;
    const boxH = (b: (typeof boxes)[number], w: number) => {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
      const lines = b.label === "Notas" ? (pdf.splitTextToSize(b.items[0], w - 6) as string[]).length : b.items.reduce((n, t) => n + (pdf.splitTextToSize(`• ${t}`, w - 6) as string[]).length, 0);
      return 9 + Math.max(1, lines) * 4.4 + 2;
    };
    const draw = (b: (typeof boxes)[number], x: number, yy: number, w: number, h: number) => {
      const c = tint(b.color);
      pdf.setDrawColor(...RULE); pdf.setLineWidth(0.25); pdf.rect(x, yy, w, h, "S");
      pdf.setFillColor(...c); pdf.rect(x, yy, w, 1.4, "F");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(...c);
      pdf.text(b.label.toUpperCase(), x + 3, yy + 6, { charSpace: 0.3 });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5); pdf.setTextColor(...INK);
      let ly = yy + 11;
      if (!b.items.length) { pdf.setTextColor(...MUTED); pdf.text("—", x + 3, ly); return; }
      if (b.label === "Notas") { pdf.text(pdf.splitTextToSize(b.items[0], w - 6), x + 3, ly); return; }
      for (const t of b.items) { const ls = pdf.splitTextToSize(`• ${t}`, w - 6) as string[]; pdf.text(ls, x + 3, ly); ly += ls.length * 4.4; }
    };
    let i = 0;
    while (i < boxes.length) {
      const b = boxes[i];
      if (b.full) {
        const h = boxH(b, CW);
        if (y + h > H - 16) break;
        draw(b, M, y, CW, h); y += h + 4; i++;
        continue;
      }
      const pair = [b, boxes[i + 1] && !boxes[i + 1].full ? boxes[i + 1] : null];
      const h = Math.max(...pair.filter(Boolean).map((x) => boxH(x!, colW)));
      if (y + h > H - 16) break;
      draw(b, M, y, colW, h);
      if (pair[1]) draw(pair[1], M + colW + 5, y, colW, h);
      y += h + 4; i += pair[1] ? 2 : 1;
    }
  });

  // Pie
  const logo = await logoPng("/logo-slate-full.svg", 683, 151);
  const n = pdf.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(...RULE); pdf.setLineWidth(0.2); pdf.line(M, H - 11, W - M, H - 11);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(...MUTED);
    pdf.text(`${project} · Hojas de desglose · Confidencial`, M, H - 6.5);
    pdf.text(`${p} / ${n}`, W - M, H - 6.5, { align: "right" });
    if (p === n && logo) {
      const lw = 12.5, lh = lw * 151 / 683;
      pdf.saveGraphicsState();
      pdf.setGState(new (pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: 0.4 }) as never);
      pdf.addImage(logo, "PNG", W / 2 - lw / 2, H - 6.5 - lh + 0.4, lw, lh);
      pdf.restoreGraphicsState();
    }
  }
  pdf.setProperties({ title: `${project} · Hojas de desglose`, creator: "Slate" });
  pdf.save(`${project.replace(/[\\/:*?"<>|]+/g, "_")} - Hojas de desglose.pdf`);
}
