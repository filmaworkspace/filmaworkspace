// ─── Hojas de desglose en PDF ────────────────────────────────────────────────
// Una página A4 vertical por secuencia, como las hojas clásicas: cabecera con
// número, encabezado, páginas y día de rodaje; resumen; y una rejilla de
// cajas por departamento con el color de cada uno (o grises en B/N). El logo
// de Slate va una sola vez, discreto, al pie de la última página.

import jsPDF from "jspdf";
import { logoPng } from "@/lib/slate/pdfAssets";
import { numberCast } from "@/lib/slate/schedule";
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

  await footer(pdf, project, "Hojas de desglose");
  pdf.setProperties({ title: `${project} · Hojas de desglose`, creator: "Slate" });
  pdf.save(`${project.replace(/[\\/:*?"<>|]+/g, "_")} - Hojas de desglose.pdf`);
}

async function footer(pdf: jsPDF, project: string, what: string) {
  const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
  const logo = await logoPng("/logo-slate-full.svg", 683, 151);
  const n = pdf.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(...RULE); pdf.setLineWidth(0.2); pdf.line(M, ph - 11, pw - M, ph - 11);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(...MUTED);
    pdf.text(`${project} · ${what} · Confidencial`, M, ph - 6.5);
    pdf.text(`${p} / ${n}`, pw - M, ph - 6.5, { align: "right" });
    if (p === n && logo) {
      const lw = 12.5, lh = lw * 151 / 683;
      pdf.saveGraphicsState();
      pdf.setGState(new (pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: 0.4 }) as never);
      pdf.addImage(logo, "PNG", pw / 2 - lw / 2, ph - 6.5 - lh + 0.4, lw, lh);
      pdf.restoreGraphicsState();
    }
  }
}

// ─── Listado de desglose ─────────────────────────────────────────────────────
// A4 apaisado: una fila por secuencia con encabezado, resumen, páginas, día,
// reparto y todos los elementos agrupados por departamento.

export async function downloadBreakdownList(project: string, scenes: SceneItem[], data: {
  characters: CharacterItem[]; locations: LocationItem[]; days: DayItem[];
}, opts: { bw: boolean }) {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const PW = 297, PH = 210, LW = PW - 2 * M;
  const days = [...data.days].sort((a, b) => a.order - b.order);
  const tint = (c: string): RGB => (opts.bw ? [82, 82, 82] : hex(c));
  const cols = [
    { key: "sec", label: "Sec.", w: 13 },
    { key: "head", label: "Encabezado y resumen", w: 74 },
    { key: "pag", label: "Págs.", w: 12, right: true },
    { key: "dia", label: "Día", w: 13 },
    { key: "cast", label: "Reparto", w: 46 },
    { key: "el", label: "Elementos", w: 0 },
  ];
  cols[5].w = LW - cols.slice(0, 5).reduce((s, c) => s + c.w, 0);
  const xs: number[] = []; cols.reduce((x, c) => (xs.push(x), x + c.w), M);
  const LH = 3.7, PAD = 2.2;

  const header = (first: boolean) => {
    let y = M + 3;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(first ? 13 : 8); pdf.setTextColor(...INK);
    pdf.text(project, M, first ? y + 3 : y);
    label(pdf, "Desglose de guion", M + LW, y, true);
    y += first ? 9 : 4;
    pdf.setFillColor(18, 18, 18); pdf.rect(M, y, LW, 7, "F");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.4); pdf.setTextColor(200, 200, 200);
    cols.forEach((c, i) => {
      const t = c.label.toUpperCase(), w = pdf.getTextWidth(t) + 0.3 * (t.length - 1);
      pdf.text(t, c.right ? xs[i] + c.w - PAD - w : xs[i] + PAD, y + 4.6, { charSpace: 0.3 });
    });
    return y + 7;
  };

  const castNo = new Map(numberCast(data.characters, scenes).map((c) => [c.id, c.number]));
  let y = header(true);
  scenes.forEach((s, idx) => {
    const loc = data.locations.find((l) => l.id === s.locationId)?.name;
    const dayIdx = days.findIndex((d) => d.id === s.dayId);
    const day = dayIdx >= 0 ? days[dayIdx] : null;
    pdf.setFontSize(8.2);
    pdf.setFont("helvetica", "bold");
    const head = pdf.splitTextToSize(sceneHeading(s, loc), cols[1].w - 2 * PAD) as string[];
    pdf.setFont("helvetica", "normal");
    const sum = s.summary ? (pdf.splitTextToSize(s.summary, cols[1].w - 2 * PAD) as string[]).slice(0, 4) : [];
    const cast = s.characterIds.map((id) => data.characters.find((c) => c.id === id)).filter((c): c is CharacterItem => !!c)
      .sort((a, b) => (castNo.get(a.id) || 99) - (castNo.get(b.id) || 99)).map((c) => `${castNo.get(c.id) ?? ""}. ${c.name}`);
    const castL = pdf.splitTextToSize(cast.join(", ") || "", cols[4].w - 2 * PAD) as string[];
    const groups = ELEMENT_CATEGORIES.filter((c) => s.elements?.[c.key]?.length).map((c) => {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(6);
      const lw = pdf.getTextWidth(c.label.toUpperCase()) + 0.2 * c.label.length + 1.8;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.2);
      const first = pdf.splitTextToSize(s.elements![c.key]!.join(", "), cols[5].w - 2 * PAD - lw) as string[];
      return { c, lw, lines: first };
    });
    const elLines = groups.reduce((n, g) => n + g.lines.length, 0);
    const h = Math.max(head.length + sum.length, castL.length, elLines, 1) * LH + 2 * PAD + 0.6;
    if (y + h > PH - 14) { pdf.addPage(); y = header(false); }
    if (idx % 2 === 1) { pdf.setFillColor(249, 250, 251); pdf.rect(M, y, LW, h, "F"); }
    pdf.setDrawColor(...RULE); pdf.setLineWidth(0.2); pdf.line(M, y + h, M + LW, y + h);
    const ty = y + PAD + 2.6;
    pdf.setFont("courier", "bold"); pdf.setFontSize(9.5); pdf.setTextColor(...INK);
    pdf.text(`${s.episode ? `${s.episode}/` : ""}${s.number}`, xs[0] + PAD, ty);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.2); pdf.setTextColor(...INK);
    pdf.text(head, xs[1] + PAD, ty, { lineHeightFactor: LH / (8.2 * 0.3528) });
    if (sum.length) {
      pdf.setFont("helvetica", "normal"); pdf.setTextColor(...TEXT);
      pdf.text(sum, xs[1] + PAD, ty + head.length * LH, { lineHeightFactor: LH / (8.2 * 0.3528) });
    }
    pdf.setFont("helvetica", "normal"); pdf.setTextColor(...INK);
    pdf.text(fmtEighths(s.eighths) || "0", xs[2] + cols[2].w - PAD, ty, { align: "right" });
    pdf.setTextColor(...(day ? INK : MUTED));
    pdf.text(day ? `${dayIdx + 1}${day.date ? ` · ${fmtDate(day.date).split(" ").slice(0, 2).join(" ")}` : ""}` : "—", xs[3] + PAD, ty);
    pdf.setTextColor(...(cast.length ? INK : MUTED));
    pdf.text(cast.length ? castL : ["—"], xs[4] + PAD, ty, { lineHeightFactor: LH / (8.2 * 0.3528) });
    let ey = ty;
    if (!groups.length) { pdf.setTextColor(...MUTED); pdf.text("—", xs[5] + PAD, ty); }
    for (const g of groups) {
      const col = tint(g.c.color);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(6); pdf.setTextColor(...col);
      pdf.text(g.c.label.toUpperCase(), xs[5] + PAD, ey - 0.2, { charSpace: 0.2 });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.2); pdf.setTextColor(...INK);
      pdf.text(g.lines, xs[5] + PAD + g.lw, ey, { lineHeightFactor: LH / (8.2 * 0.3528) });
      ey += g.lines.length * LH;
    }
    y += h;
  });
  if (!scenes.length) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(...MUTED); pdf.text("Sin secuencias", M, y + 8); }

  await footer(pdf, project, "Desglose de guion");
  pdf.setProperties({ title: `${project} · Desglose de guion`, creator: "Slate" });
  pdf.save(`${project.replace(/[\\/:*?"<>|]+/g, "_")} - Desglose de guion.pdf`);
}
