// ─── PDF del plan de rodaje y del DOOD ───────────────────────────────────────
// Documentos técnicos de Slate: A4 horizontal, márgenes de 8 mm, tipografía
// sobria y códigos en monoespaciada. Ajustes de exportación:
//  · detalle: compacto (lo justo), estándar (resumen, citación y lugar) o
//    completo (además notas del día, intérpretes y lo que queda sin planificar)
//  · reparto en el plan: por números (columnas, como la tablilla clásica) o
//    por nombres separados por comas (el resumen pasa bajo la localización
//    para dejarles sitio)
//  · color o blanco y negro adaptado (grises distinguibles en fotocopia)

import jsPDF from "jspdf";
import { logoPng } from "@/lib/slate/pdfAssets";
import { fmtEighths, type SceneItem } from "@/lib/slate/production";
import { doodColumns, doodRow, numberCast, planDays, unplannedScenes, type DoodCode, type DoodColumn, type ScheduleInput } from "@/lib/slate/schedule";

export interface ScheduleExportOptions {
  doc: "plan" | "dood";
  detail: "compact" | "standard" | "full";
  castMode: "numbers" | "names";
  color: "color" | "bw";
  version: string;
  doodLocations: boolean;
  locationHolds: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ScheduleExportOptions = {
  doc: "plan", detail: "standard", castMode: "names", color: "color", version: "", doodLocations: true, locationHolds: false,
};

type RGB = [number, number, number];
const INK: RGB = [29, 32, 31];
const TEXT: RGB = [75, 85, 99];
const MUTED: RGB = [156, 163, 175];
const RULE: RGB = [229, 231, 235];
const ACCENT: RGB = [226, 118, 45];
const DARK: RGB = [18, 18, 18];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const W = 297, H = 210, M = 8, BOTTOM = H - 11, CW = W - 2 * M;

/** Color de tira (fondo y filo) según interior/exterior y día/noche. En B/N, grises separables. */
function stripColors(s: Pick<SceneItem, "setting" | "time">, bw: boolean): { bg: RGB; band: RGB; tag: string } {
  const ext = s.setting === "EXT";
  const key = s.time === "DÍA" || s.time === "NOCHE" ? `${ext ? "EXT" : "INT"}-${s.time}` : "OTRO";
  const color: Record<string, [string, string]> = {
    "INT-DÍA": ["#FFFFFF", "#CBD5E1"], "EXT-DÍA": ["#FFF6E8", "#F3B562"], "INT-NOCHE": ["#ECEFF7", "#7C8DB5"], "EXT-NOCHE": ["#DFE5F2", "#4A5B86"], OTRO: ["#FDEBDD", "#E2762D"],
  };
  const gray: Record<string, [string, string]> = {
    "INT-DÍA": ["#FFFFFF", "#D4D4D4"], "EXT-DÍA": ["#F4F4F4", "#A3A3A3"], "INT-NOCHE": ["#E4E4E4", "#525252"], "EXT-NOCHE": ["#D4D4D4", "#171717"], OTRO: ["#EDEDED", "#737373"],
  };
  const [bg, band] = (bw ? gray : color)[key];
  return { bg: hex(bg), band: hex(band), tag: key };
}

const WD = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const WD1 = ["D", "L", "M", "X", "J", "V", "S"];
const MO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const asDate = (iso: string) => new Date(`${iso}T12:00:00`);
const fmtLong = (iso: string) => { const d = asDate(iso); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`; };
const fmtShort = (iso: string) => { const d = asDate(iso); return `${d.getDate()}/${String(d.getMonth() + 1).padStart(2, "0")}`; };

function dateRange(dates: string[]) {
  if (!dates.length) return "Sin fechas";
  const a = asDate(dates[0]), b = asDate(dates[dates.length - 1]);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()} – ${b.getDate()} ${MO[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()} ${MO[a.getMonth()]} – ${b.getDate()} ${MO[b.getMonth()]} ${b.getFullYear()}`;
}

/** Recorta un texto a un ancho con puntos suspensivos. */
function fit(pdf: jsPDF, text: string, width: number) {
  if (pdf.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && pdf.getTextWidth(`${t}…`) > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

interface Ctx { pdf: jsPDF; logo: string | null; project: string; title: string; meta: [string, string][]; bw: boolean }

/** Cabecera de documento: logo, título y datos a la derecha. Devuelve la y donde empieza el contenido. */
function drawHeader(c: Ctx, subtitle: string): number {
  const { pdf } = c;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.setTextColor(...INK);
  pdf.text(c.project, M, M + 6.5);
  const tw = pdf.getTextWidth(c.project);
  pdf.setFont("helvetica", "normal"); pdf.setTextColor(...MUTED); pdf.text("  ·  ", M + tw, M + 6.5);
  pdf.setFont("helvetica", "bold"); pdf.setTextColor(...INK); pdf.text(subtitle, M + tw + pdf.getTextWidth("  ·  "), M + 6.5);
  // Datos, alineados a la derecha en columnas
  let x = W - M;
  for (const [label, value] of [...c.meta].reverse()) {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8);
    const w = Math.max(pdf.getTextWidth(value), 18);
    x -= w;
    pdf.setTextColor(...INK); pdf.text(value, x, M + 6.5);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(5.8); pdf.setTextColor(...MUTED);
    pdf.text(label.toUpperCase(), x, M + 2.6, { charSpace: 0.35 });
    x -= 7;
  }
  pdf.setDrawColor(...INK); pdf.setLineWidth(0.5); pdf.line(M, M + 9.5, W - M, M + 9.5);
  return M + 13;
}

function drawFooters(c: Ctx) {
  const { pdf } = c;
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(...MUTED);
    pdf.text(`${c.project} · ${c.title} · Confidencial`, M, H - 5);
    pdf.text(`${i} / ${n}`, W - M, H - 5, { align: "right" });
    // El logo, discreto y una sola vez: al pie de la última página
    if (i === n && c.logo) {
      const lw = 12.5, lh = lw * 151 / 683;
      pdf.saveGraphicsState();
      pdf.setGState(new (pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: 0.4 }) as never);
      pdf.addImage(c.logo, "PNG", W / 2 - lw / 2, H - 5 - lh + 0.4, lw, lh);
      pdf.restoreGraphicsState();
    }
  }
}

const label = (pdf: jsPDF, text: string, x: number, y: number, align: "left" | "right" | "center" = "left") => {
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.8); pdf.setTextColor(...TEXT);
  // jsPDF no descuenta el espaciado entre letras al alinear: se calcula aquí.
  const t = text.toUpperCase(), cs = 0.3;
  const w = pdf.getTextWidth(t) + cs * Math.max(0, t.length - 1);
  pdf.text(t, align === "right" ? x - w : align === "center" ? x - w / 2 : x, y, { charSpace: cs });
};

// ── Plan de rodaje ───────────────────────────────────────────────────────────

interface Col { key: string; title: string; w: number; align?: "left" | "right" | "center" }

function buildPlan(c: Ctx, input: ScheduleInput, o: ScheduleExportOptions) {
  const { pdf } = c;
  const plan = planDays(input);
  const cast = numberCast(input.characters, input.scenes);
  const castNo = new Map(cast.map((x) => [x.id, x.number]));
  const castName = new Map(input.characters.map((x) => [x.id, x.name]));
  const locName = new Map(input.locations.map((l) => [l.id, l.name]));
  const showSummary = o.detail !== "compact";
  const names = o.castMode === "names";

  // Columnas. Por números caben ~16 personajes en columnas propias; si hay
  // más, una sola columna con los números separados por comas.
  const fixed: Col[] = [
    { key: "band", title: "", w: 1.6 }, { key: "sec", title: "Sec.", w: 11 }, { key: "ie", title: "Int/Ext", w: 13 },
  ];
  let cols: Col[];
  const castCols = !names && cast.length > 0 && cast.length <= 16;
  if (names) {
    cols = [...fixed, { key: "loc", title: showSummary ? "Localización · resumen" : "Localización", w: 92 }, { key: "dn", title: "Momento", w: 19 }, { key: "pg", title: "Págs.", w: 12, align: "right" }, { key: "cast", title: "Personajes", w: 0 }];
  } else {
    const castW = castCols ? cast.length * 6.6 : 34;
    cols = [...fixed, { key: "loc", title: "Localización", w: showSummary ? 60 : 0 }, { key: "dn", title: "Momento", w: 19 }, { key: "pg", title: "Págs.", w: 12, align: "right" }];
    if (showSummary) cols.push({ key: "sum", title: "Resumen", w: 0 });
    if (castCols) cast.forEach((x) => cols.push({ key: `c${x.number}`, title: String(x.number), w: 6.6, align: "center" }));
    else cols.push({ key: "castn", title: "Reparto", w: castW });
  }
  const flex = cols.find((x) => x.w === 0)!;
  flex.w = CW - cols.reduce((s, x) => s + x.w, 0);
  const X: Record<string, number> = {};
  cols.reduce((x, col) => { X[col.key] = x; return x + col.w; }, M);
  const P = 1.4; // relleno horizontal de celda

  const colHeader = (y: number) => {
    for (const col of cols) {
      if (!col.title) continue;
      if (col.key.startsWith("c") && col.key !== "cast" && col.key !== "castn") {
        pdf.setFont("courier", "bold"); pdf.setFontSize(7); pdf.setTextColor(...INK);
        pdf.text(col.title, X[col.key] + col.w / 2, y + 3.6, { align: "center" });
      } else {
        const ax = col.align === "right" ? X[col.key] + col.w - P : X[col.key] + P;
        label(pdf, col.title, ax, y + 3.6, col.align === "right" ? "right" : "left");
      }
    }
    pdf.setDrawColor(...INK); pdf.setLineWidth(0.25); pdf.line(M, y + 5.4, W - M, y + 5.4);
    return y + 5.4;
  };

  let y = colHeader(drawHeader(c, "Plan de rodaje"));
  const newPage = () => { pdf.addPage(); y = colHeader(M); };

  const LH = 3.15;
  const rowLayout = (s: SceneItem) => {
    pdf.setFontSize(7.4);
    const locText = locName.get(s.locationId || "") || "SIN LOCALIZACIÓN";
    const sumLines = showSummary && s.summary
      ? (pdf.setFont("helvetica", "normal"), pdf.setFontSize(6.8), pdf.splitTextToSize(s.summary, (names ? cols.find((x) => x.key === "loc")!.w : flex.w) - 2 * P) as string[])
      : [];
    const castIds = s.characterIds.filter((id) => castName.has(id));
    let castLines: string[] = [];
    if (names) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.2);
      castLines = pdf.splitTextToSize(castIds.map((id) => castName.get(id)).join(", "), flex.w - 2 * P) as string[];
    } else if (!castCols) {
      pdf.setFont("courier", "bold"); pdf.setFontSize(7.2);
      castLines = pdf.splitTextToSize(castIds.map((id) => castNo.get(id)).filter(Boolean).sort((a, b) => a! - b!).join(", "), cols.find((x) => x.key === "castn")!.w - 2 * P) as string[];
    }
    const lines = names ? Math.max(1 + Math.min(sumLines.length, 2), castLines.length, 1) : Math.max(Math.min(sumLines.length, 2), castLines.length, 1);
    return { locText, sumLines: sumLines.slice(0, 2), castIds, castLines, h: 2.6 + lines * LH };
  };

  const drawStrip = (s: SceneItem, r: ReturnType<typeof rowLayout>) => {
    const sc = stripColors(s, c.bw);
    pdf.setFillColor(...sc.bg); pdf.rect(M, y, CW, r.h, "F");
    pdf.setFillColor(...sc.band); pdf.rect(M, y, 1.6, r.h, "F");
    pdf.setDrawColor(...RULE); pdf.setLineWidth(0.15); pdf.line(M, y + r.h, W - M, y + r.h);
    const ty = y + 1.3 + LH * 0.82;
    pdf.setFont("courier", "bold"); pdf.setFontSize(8); pdf.setTextColor(...INK);
    pdf.text(s.episode ? `${s.episode}/${s.number}` : s.number, X.sec + P, ty);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.2); pdf.text(s.setting, X.ie + P, ty);
    pdf.setFontSize(7.4);
    const locW = cols.find((x) => x.key === "loc")!.w - 2 * P;
    pdf.text(fit(pdf, r.locText.toUpperCase(), locW), X.loc + P, ty);
    if (names && r.sumLines.length) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.8); pdf.setTextColor(...TEXT);
      r.sumLines.forEach((l, i) => pdf.text(l, X.loc + P, ty + (i + 1) * LH));
      pdf.setTextColor(...INK);
    }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.2); pdf.text(s.time, X.dn + P, ty);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.6); pdf.text(fmtEighths(s.eighths) || "—", X.pg + cols.find((x) => x.key === "pg")!.w - P, ty, { align: "right" });
    if (!names && showSummary && r.sumLines.length) {
      pdf.setFontSize(7); pdf.setTextColor(...TEXT);
      r.sumLines.forEach((l, i) => pdf.text(l, X.sum + P, ty + i * LH));
      pdf.setTextColor(...INK);
    }
    if (names) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.2);
      r.castLines.forEach((l, i) => pdf.text(l, X.cast + P, ty + i * LH));
    } else if (castCols) {
      pdf.setFont("courier", "bold"); pdf.setFontSize(7.4);
      for (const id of r.castIds) { const n = castNo.get(id); if (n) pdf.text(String(n), X[`c${n}`] + 3.3, ty, { align: "center" }); }
      pdf.setDrawColor(209, 213, 219); pdf.setLineWidth(0.12);
      for (const x of cast) pdf.line(X[`c${x.number}`], y, X[`c${x.number}`], y + r.h);
    } else {
      pdf.setFont("courier", "bold"); pdf.setFontSize(7.2);
      r.castLines.forEach((l, i) => pdf.text(l, X.castn + P, ty + i * LH));
    }
    y += r.h;
  };

  for (const d of plan) {
    const rows = d.scenes.map(rowLayout);
    const notes = o.detail === "full" && d.day.notes ? d.day.notes : "";
    const barH = 6 + (notes ? 4 : 0);
    if (y + 2.6 + barH + (rows[0]?.h || 5) + (rows.length === 1 ? 5 : 0) > BOTTOM) newPage();
    y += 2.6;
    // Barra del día
    pdf.setFillColor(...DARK); pdf.rect(M, y, CW, 6, "F");
    pdf.setFont("courier", "bold"); pdf.setFontSize(7.6); pdf.setTextColor(...(c.bw ? [255, 255, 255] as RGB : hex("#EE9A5E")));
    pdf.text(`DÍA ${d.index + 1}`, M + 2.4, y + 4.1);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.6); pdf.setTextColor(255, 255, 255);
    const parts = [d.day.date ? fmtLong(d.day.date) : "Sin fecha"];
    if (o.detail !== "compact") {
      if (d.day.callTime) parts.push(`Citación ${d.day.callTime}`);
      if (d.day.place) parts.push(d.day.place);
    }
    pdf.text(fit(pdf, parts.join("   |   "), CW - 60), M + 17, y + 4.1);
    y += 6;
    if (notes) {
      pdf.setFillColor(245, 245, 244); pdf.rect(M, y, CW, 4, "F");
      pdf.setFontSize(6.8); pdf.setTextColor(...TEXT); pdf.text(fit(pdf, notes, CW - 5), M + 2.4, y + 2.8);
      y += 4;
    }
    rows.forEach((r, i) => {
      const last = i === rows.length - 1;
      if (y + r.h + (last ? 5 : 0) > BOTTOM) newPage();
      drawStrip(d.scenes[i], r);
    });
    if (!rows.length) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(...MUTED);
      pdf.text("Sin secuencias", M + 2.4, y + 3.6); y += 5.4;
    }
    // Fin del día
    pdf.setDrawColor(...INK); pdf.setLineWidth(0.4); pdf.line(M, y, W - M, y);
    label(pdf, `Fin del día ${d.index + 1}`, M + 2.4, y + 3.3);
    label(pdf, `${d.scenes.length} ${d.scenes.length === 1 ? "secuencia" : "secuencias"} · ${fmtEighths(d.eighths) || "0"} págs.`, W - M - 2.4, y + 3.3, "right");
    y += 4.6;
  }

  // Sin planificar (solo en completo)
  const pending = o.detail === "full" ? unplannedScenes(input) : [];
  if (pending.length) {
    if (y + 14 > BOTTOM) newPage();
    y += 4; label(pdf, `Sin planificar · ${pending.length}`, M, y); y += 1.6;
    for (const s of pending) { const r = rowLayout(s); if (y + r.h > BOTTOM) newPage(); drawStrip(s, r); }
  }

  // Leyendas
  const showCastLegend = !names && cast.length > 0;
  const legendH = (showCastLegend ? 6 + Math.ceil(cast.length / 4) * 4.4 : 0) + (o.detail !== "compact" ? 8 : 0);
  if (legendH) {
    if (y + 5 + legendH > BOTTOM) { pdf.addPage(); y = M; }
    y += 5;
    if (showCastLegend) {
      label(pdf, "Reparto", M, y); y += 2.4;
      const cw = CW / 4;
      cast.forEach((x, i) => {
        const cx = M + (i % 4) * cw, cy = y + Math.floor(i / 4) * 4.4;
        pdf.setFont("courier", "bold"); pdf.setFontSize(7.4); pdf.setTextColor(...INK); pdf.text(String(x.number), cx, cy + 3);
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.4); pdf.text(fit(pdf, x.name, cw * 0.5), cx + 6, cy + 3);
        if (o.detail === "full" && x.actor) { pdf.setFont("helvetica", "normal"); pdf.setTextColor(...TEXT); pdf.text(fit(pdf, x.actor, cw * 0.38), cx + cw - 6, cy + 3, { align: "right" }); }
        pdf.setDrawColor(...RULE); pdf.setLineWidth(0.15); pdf.line(cx, cy + 4.2, cx + cw - 6, cy + 4.2);
      });
      y += Math.ceil(cast.length / 4) * 4.4 + 2;
    }
    if (o.detail !== "compact") {
      const keys: [Pick<SceneItem, "setting" | "time">, string][] = [
        [{ setting: "INT", time: "DÍA" }, "INT día"], [{ setting: "EXT", time: "DÍA" }, "EXT día"], [{ setting: "INT", time: "NOCHE" }, "INT noche"],
        [{ setting: "EXT", time: "NOCHE" }, "EXT noche"], [{ setting: "INT", time: "ATARDECER" }, "Atardecer / amanecer"],
      ];
      let kx = M; y += 2;
      for (const [s, t] of keys) {
        const sc = stripColors(s, c.bw);
        pdf.setFillColor(...sc.bg); pdf.setDrawColor(...sc.band); pdf.setLineWidth(0.3); pdf.rect(kx, y, 5, 3, "FD");
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.8); pdf.setTextColor(...TEXT); pdf.text(t, kx + 6.4, y + 2.4);
        kx += 6.4 + pdf.getTextWidth(t) + 6;
      }
    }
  }
}

// ── DOOD ─────────────────────────────────────────────────────────────────────

const CODE_STYLE = (code: DoodCode, bw: boolean): { fill: RGB | null; text: RGB; stroke?: RGB } => {
  if (bw) return {
    SW: { fill: INK, text: [255, 255, 255] as RGB }, SWF: { fill: INK, text: [255, 255, 255] as RGB }, WF: { fill: [82, 82, 82] as RGB, text: [255, 255, 255] as RGB },
    W: { fill: [229, 229, 229] as RGB, text: INK }, H: { fill: null, text: INK, stroke: INK },
  }[code];
  return {
    SW: { fill: ACCENT, text: [255, 255, 255] as RGB }, SWF: { fill: ACCENT, text: [255, 255, 255] as RGB }, WF: { fill: INK, text: [255, 255, 255] as RGB },
    W: { fill: hex("#FBE3D1"), text: hex("#8A3C17") }, H: { fill: null, text: hex("#8A3C17"), stroke: ACCENT },
  }[code];
};

function buildDood(c: Ctx, input: ScheduleInput, o: ScheduleExportOptions) {
  const { pdf } = c;
  const plan = planDays(input);
  const allCols = doodColumns(plan);
  const cast = numberCast(input.characters, input.scenes);
  const sections: { title: string; entity: string; rows: { no: number; name: string; sub: string; works: (i: number) => boolean }[]; holds: boolean }[] = [
    { title: "Reparto", entity: "Personaje", holds: true, rows: cast.map((x) => ({ no: x.number, name: x.name, sub: x.actor || "", works: (i: number) => plan[i].scenes.some((s) => s.characterIds.includes(x.id)) })) },
  ];
  if (o.doodLocations) {
    const used = input.locations.filter((l) => input.scenes.some((s) => s.locationId === l.id && s.dayId));
    sections.push({
      title: "Localizaciones", entity: "Localización", holds: o.locationHolds,
      rows: used.map((l, i) => ({ no: i + 1, name: l.name, sub: l.address || "", works: (d: number) => plan[d].scenes.some((s) => s.locationId === l.id) })),
    });
  }

  // Si el rodaje es largo, el calendario se parte en tramos de hasta 24 columnas
  const FIX = { no: 6, name: 34, sub: 30 }, SUMW = [11, 11, 10, 10, 10];
  const avail = CW - FIX.no - FIX.name - FIX.sub - SUMW.reduce((a, b) => a + b, 0);
  const perPage = Math.max(1, Math.min(allCols.length, Math.floor(avail / 6), 24));
  const chunks: DoodColumn[][] = [];
  for (let i = 0; i < allCols.length; i += perPage) chunks.push(allCols.slice(i, i + perPage));
  if (!chunks.length) chunks.push([]);

  let first = true;
  for (const sec of sections) {
    const computed = sec.rows.map((r) => ({ r, row: doodRow(String(r.no), allCols, r.works, sec.holds) })).filter((x) => x.row);
    chunks.forEach((chunk, ci) => {
      if (!first) pdf.addPage();
      first = false;
      let y = drawHeader(c, `Day Out of Days · ${sec.title}${chunks.length > 1 ? ` (${ci + 1}/${chunks.length})` : ""}`);
      const offset = ci * perPage;
      const dw = Math.min(avail / Math.max(chunk.length, 1), 11);
      // Lo que sobra cuando hay pocos días se reparte entre nombre y detalle
      const slack = avail - dw * chunk.length;
      const nameW = FIX.name + slack * 0.5, subW = FIX.sub + slack * 0.5;
      const x0 = M + FIX.no + nameW + subW;
      const sx = x0 + dw * chunk.length;
      const sumX = SUMW.reduce<number[]>((acc, w, i) => [...acc, (acc[i - 1] ?? sx) + (i ? SUMW[i - 1] : 0)], []);
      // Cabecera
      label(pdf, "#", M + 1, y + 6.4); label(pdf, sec.entity, M + FIX.no + 1, y + 6.4); label(pdf, sec.entity === "Personaje" ? "Intérprete" : "Dirección", M + FIX.no + nameW + 1, y + 6.4);
      chunk.forEach((col, i) => {
        const cx = x0 + i * dw;
        if (col.dayIndex === null) { pdf.setFillColor(243, 244, 246); pdf.rect(cx, y, dw, 8.6, "F"); }
        if (col.date) {
          const d = asDate(col.date);
          pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.4); pdf.setTextColor(...MUTED); pdf.text(WD1[d.getDay()], cx + dw / 2, y + 2.4, { align: "center" });
          pdf.setFont("courier", "bold"); pdf.setFontSize(7); pdf.setTextColor(...INK); pdf.text(String(d.getDate()), cx + dw / 2, y + 5.3, { align: "center" });
        }
        if (col.dayIndex !== null) {
          pdf.setFont("courier", "bold"); pdf.setFontSize(5.6); pdf.setTextColor(...(c.bw ? MUTED : ACCENT));
          pdf.text(String(col.dayIndex + 1), cx + dw / 2, y + (col.date ? 7.9 : 5.3), { align: "center" });
        }
      });
      ["Inicio", "Fin", "Trab.", "Esp.", "Total"].forEach((t, i) => label(pdf, t, sumX[i] + SUMW[i] - 1, y + 6.4, "right"));
      y += 8.6;
      pdf.setDrawColor(...INK); pdf.setLineWidth(0.25); pdf.line(M, y, W - M, y);

      const RH = 6;
      for (const { r, row } of computed) {
        if (y + RH > BOTTOM - 8) { pdf.addPage(); y = M + 2; }
        const ty = y + 4;
        pdf.setFont("courier", "bold"); pdf.setFontSize(7.4); pdf.setTextColor(...TEXT); pdf.text(String(r.no), M + 1, ty);
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.6); pdf.setTextColor(...INK); pdf.text(fit(pdf, r.name, nameW - 2), M + FIX.no + 1, ty);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.2); pdf.setTextColor(...TEXT); pdf.text(fit(pdf, r.sub, subW - 2), M + FIX.no + nameW + 1, ty);
        chunk.forEach((col, i) => {
          const code = row!.codes[offset + i];
          const cx = x0 + i * dw;
          if (code === "rest") { pdf.setFillColor(243, 244, 246); pdf.rect(cx, y, dw, RH, "F"); return; }
          if (!code) return;
          const st = CODE_STYLE(code, c.bw);
          if (st.fill) { pdf.setFillColor(...st.fill); pdf.rect(cx + 0.3, y + 0.5, dw - 0.6, RH - 1, "F"); }
          if (st.stroke) { pdf.setDrawColor(...st.stroke); pdf.setLineWidth(0.25); pdf.rect(cx + 0.45, y + 0.65, dw - 0.9, RH - 1.3, "S"); }
          pdf.setFont("courier", "bold"); pdf.setFontSize(dw < 7 ? 5.6 : 6.4); pdf.setTextColor(...st.text);
          pdf.text(code, cx + dw / 2, ty - 0.1, { align: "center" });
        });
        const startCol = allCols[row!.start], endCol = allCols[row!.end];
        const vals = [
          startCol.date ? fmtShort(startCol.date) : `D${startCol.dayIndex! + 1}`, endCol.date ? fmtShort(endCol.date) : `D${endCol.dayIndex! + 1}`,
          String(row!.worked), row!.hold ? String(row!.hold) : "", String(row!.worked + row!.hold),
        ];
        vals.forEach((v, i) => {
          pdf.setFont("helvetica", i === 2 || i === 4 ? "bold" : "normal"); pdf.setFontSize(7.4); pdf.setTextColor(...INK);
          pdf.text(v, sumX[i] + SUMW[i] - 1, ty, { align: "right" });
        });
        pdf.setDrawColor(...RULE); pdf.setLineWidth(0.15); pdf.line(M, y + RH, W - M, y + RH);
        y += RH;
      }
      if (!computed.length) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.4); pdf.setTextColor(...MUTED); pdf.text("Nada planificado todavía", M + 1, y + 5); y += 8; }

      // Leyenda de códigos
      y += 4;
      let kx = M;
      const keys: [DoodCode | "rest", string][] = [["SW", "Empieza"], ["W", "Trabaja"], ["WF", "Termina"], ["SWF", "Empieza y termina"], ["H", "En espera (contratado sin rodar)"], ["rest", "Descanso"]];
      for (const [code, t] of keys) {
        if (code === "rest") { pdf.setFillColor(243, 244, 246); pdf.rect(kx, y, 7, 3.6, "F"); }
        else {
          const st = CODE_STYLE(code, c.bw);
          if (st.fill) { pdf.setFillColor(...st.fill); pdf.rect(kx, y, 7, 3.6, "F"); }
          if (st.stroke) { pdf.setDrawColor(...st.stroke); pdf.setLineWidth(0.25); pdf.rect(kx + 0.15, y + 0.15, 6.7, 3.3, "S"); }
          pdf.setFont("courier", "bold"); pdf.setFontSize(5.8); pdf.setTextColor(...st.text); pdf.text(code, kx + 3.5, y + 2.6, { align: "center" });
        }
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.8); pdf.setTextColor(...TEXT); pdf.text(t, kx + 8.4, y + 2.6);
        kx += 8.4 + pdf.getTextWidth(t) + 6;
      }
    });
  }
}

// ── Entrada ──────────────────────────────────────────────────────────────────

export async function buildSchedulePdf(project: string, input: ScheduleInput, o: ScheduleExportOptions): Promise<jsPDF> {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const plan = planDays(input);
  const dates = plan.map((p) => p.day.date).filter(Boolean).sort();
  const planned = plan.flatMap((p) => p.scenes);
  const today = new Date();
  const title = o.doc === "plan" ? "Plan de rodaje" : "Day Out of Days";
  const meta: [string, string][] = [];
  if (o.version.trim()) meta.push(["Versión", o.version.trim()]);
  meta.push(["Fechas", dateRange(dates)]);
  meta.push(["Rodaje", `${plan.length} ${plan.length === 1 ? "día" : "días"} · ${planned.length} sec. · ${fmtEighths(planned.reduce((n, s) => n + (s.eighths || 0), 0)) || "0"} págs.`]);
  meta.push(["Emitido", `${today.getDate()} ${MO[today.getMonth()]} ${today.getFullYear()}`]);
  const c: Ctx = { pdf, logo: await logoPng("/logo-slate-full.svg", 683, 151), project, title: o.version.trim() ? `${title} ${o.version.trim()}` : title, meta, bw: o.color === "bw" };
  if (o.doc === "plan") buildPlan(c, input, o); else buildDood(c, input, o);
  drawFooters(c);
  pdf.setProperties({ title: `${project} · ${title}`, creator: "Slate" });
  return pdf;
}

export async function downloadSchedulePdf(project: string, input: ScheduleInput, o: ScheduleExportOptions) {
  const pdf = await buildSchedulePdf(project, input, o);
  const name = o.doc === "plan" ? "Plan de rodaje" : "DOOD";
  pdf.save(`${project.replace(/[\\/:*?"<>|]+/g, "_")} - ${name}${o.version.trim() ? ` ${o.version.trim()}` : ""}.pdf`);
}
