// ─── Dossier del proyecto (documento creativo de Slate) ────────────────────────
// Portada a sangre con el degradado de Slate (o el póster con un velo), y
// después sinopsis, ficha técnica, temporadas y referencias en páginas
// blancas con aire. Los documentos técnicos (presupuesto, plan) siguen el
// estilo de lib/budgetingReports.ts; este es el creativo.

import jsPDF from "jspdf";
import { FORMAT_LABEL, SLATE_PALETTE, episodeCode, episodeCount, isSeries, type SlateInfo } from "@/lib/slate";

type RGB = [number, number, number];
const INK: RGB = [29, 32, 31];
const TEXT: RGB = [60, 66, 72];
const MUTED: RGB = [120, 126, 134];
const LINE: RGB = [228, 228, 231];
const ACCENT: RGB = [226, 118, 45];
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** Degradado de luz de tungsteno, a la manera de las portadas de proyecto. */
function gradientCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  const p = SLATE_PALETTE;
  const lin = ctx.createLinearGradient(0, 0, w * 0.35, h);
  lin.addColorStop(0, rgba(p.base[0], 1)); lin.addColorStop(0.5, rgba(p.base[1], 1)); lin.addColorStop(1, rgba(p.base[2], 1));
  ctx.fillStyle = lin; ctx.fillRect(0, 0, w, h);
  const blob = (cx: number, cy: number, r: number, col: RGB, a: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(0.7, rgba(col, 0)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  };
  blob(w * 0.85, h * 0.1, w * 0.75, p.top, 0.75);
  blob(w * 0.15, h * 0.55, w * 0.7, p.bottom, 0.55);
  blob(w * 0.5, h * 0.95, w * 0.6, p.mid, 0.35);
  return c;
}

/** Rasteriza un SVG del logo a PNG (jsPDF no dibuja SVG). */
async function logoPng(src: string, w: number, h: number): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = w * 3; c.height = h * 3;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } catch { return null; }
}

async function posterCover(url: string, w: number, h: number): Promise<string | null> {
  try {
    const r = await fetch(`/api/storage-proxy?url=${encodeURIComponent(url)}`);
    if (!r.ok) return null;
    const bmp = await createImageBitmap(await r.blob());
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    const s = Math.max(w / bmp.width, h / bmp.height);
    ctx.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    // Velo de abajo a arriba para que el título se lea
    const g = ctx.createLinearGradient(0, h, 0, h * 0.35);
    g.addColorStop(0, "rgba(20,10,5,0.85)"); g.addColorStop(1, "rgba(20,10,5,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.88);
  } catch { return null; }
}

export async function buildDossier(title: string, info: SlateInfo): Promise<jsPDF> {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 20;
  const today = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const series = isSeries(info.format);
  const meta = [
    FORMAT_LABEL[info.format],
    info.genre,
    series ? `${episodeCount(info)} capítulos${info.durationMin ? ` de ${info.durationMin} min` : ""}` : info.durationMin ? `${info.durationMin} min` : "",
  ].filter(Boolean).join("  ·  ");

  // ── Portada ──────────────────────────────────────────────────────────────
  const poster = info.posterUrl ? await posterCover(info.posterUrl, 1240, 1754) : null;
  pdf.addImage(poster || gradientCanvas(1240, 1754).toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, W, H);
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9); pdf.setCharSpace(1.2);
  pdf.text("DOSSIER", M, 26);
  pdf.setCharSpace(0);
  pdf.setFontSize(40);
  const titleLines = pdf.splitTextToSize(title, W - 2 * M) as string[];
  const logLines = info.logline ? (pdf.setFontSize(13), pdf.splitTextToSize(info.logline, W - 2 * M - 10) as string[]) : [];
  let y = H - 34 - logLines.length * 6.2 - (meta ? 10 : 0);
  pdf.setFontSize(40);
  y -= (titleLines.length - 1) * 15;
  titleLines.forEach((l, i) => pdf.text(l, M, y + i * 15));
  y += (titleLines.length - 1) * 15 + 10;
  if (meta) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(11); pdf.text(meta, M, y); y += 10; }
  if (logLines.length) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(13); logLines.forEach((l, i) => pdf.text(l, M, y + i * 6.2)); }
  pdf.setFontSize(8); pdf.setTextColor(255, 255, 255);
  pdf.text(today, M, H - 12);
  const logo = await logoPng("/logo-slate-full-white.svg", 637, 151);
  if (logo) { const lw = 34, lh = lw * 151 / 637; pdf.addImage(logo, "PNG", W - M - lw, H - 12 - lh + 1.2, lw, lh); }
  else pdf.text("Slate", W - M, H - 12, { align: "right" });

  // ── Páginas interiores ───────────────────────────────────────────────────
  let page = 1;
  const newPage = () => {
    pdf.addPage(); page += 1;
    // Filo con el degradado arriba
    pdf.addImage(gradientCanvas(1240, 24).toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, W, 4);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text(title, M, H - 12);
    pdf.text(String(page), W - M, H - 12, { align: "right" });
    return 26;
  };
  const heading = (t: string, at: number) => {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(18); pdf.setTextColor(...INK); pdf.text(t, M, at);
    pdf.setDrawColor(...ACCENT); pdf.setLineWidth(0.8); pdf.line(M, at + 3.5, M + 12, at + 3.5);
    return at + 13;
  };
  const paragraph = (t: string, at: number, width = W - 2 * M, size = 11) => {
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(size); pdf.setTextColor(...TEXT);
    let yy = at;
    for (const para of t.split(/\n+/)) {
      const lines = pdf.splitTextToSize(para.trim(), width) as string[];
      for (const l of lines) {
        if (yy > H - 26) yy = newPage();
        pdf.text(l, M, yy); yy += size * 0.5;
      }
      yy += 3;
    }
    return yy;
  };

  // Sinopsis + ficha técnica
  y = newPage();
  const facts: [string, string][] = ([
    ["Formato", FORMAT_LABEL[info.format]], ["Género", info.genre],
    ["Duración", series ? (info.durationMin ? `${info.durationMin} min por capítulo` : "") : info.durationMin ? `${info.durationMin} min` : ""],
    ["Idioma", info.language], ["País", info.country], ["Dirección", info.director], ["Guion", info.writers],
    ["Producción", info.producers], ["Reparto", info.cast],
  ] as [string, string][]).filter(([, v]) => v && v.trim());
  if (info.synopsis.trim()) {
    y = heading("Sinopsis", y);
    y = paragraph(info.synopsis, y) + 8;
  }
  if (facts.length) {
    if (y > H - 26 - facts.length * 9) y = newPage();
    y = heading("Ficha", y);
    for (const [k, v] of facts) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(...MUTED); pdf.text(k.toUpperCase(), M, y);
      pdf.setFontSize(11); pdf.setTextColor(...INK);
      const lines = pdf.splitTextToSize(v, W - 2 * M - 40) as string[];
      lines.forEach((l, i) => pdf.text(l, M + 40, y + i * 5.2));
      y += Math.max(1, lines.length) * 5.2 + 3.5;
      pdf.setDrawColor(...LINE); pdf.setLineWidth(0.2); pdf.line(M, y - 2, W - M, y - 2);
      y += 2;
    }
    y += 6;
  }

  // Temporadas
  if (series && info.seasons.length) {
    y = newPage();
    y = heading("Capítulos", y);
    for (const s of info.seasons) {
      if (y > H - 40) y = newPage();
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.setTextColor(...INK);
      pdf.text(`Temporada ${s.number}`, M, y); y += 7;
      for (const e of s.episodes) {
        if (y > H - 26) y = newPage();
        pdf.setFont("courier", "normal"); pdf.setFontSize(10); pdf.setTextColor(...ACCENT);
        pdf.text(episodeCode(s.number, e.number), M, y);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(11); pdf.setTextColor(...TEXT);
        pdf.text(e.title || `Capítulo ${e.number}`, M + 16, y);
        if (e.durationMin) { pdf.setTextColor(...MUTED); pdf.text(`${e.durationMin} min`, W - M, y, { align: "right" }); }
        y += 6.5;
      }
      y += 5;
    }
  }

  // Referencias
  if (info.references.trim()) {
    if (y > H - 60) y = newPage(); else y += 4;
    y = heading("Referencias", y);
    paragraph(info.references, y);
  }

  pdf.setProperties({ title: `${title} · Dossier`, creator: "Filma Slate" });
  return pdf;
}

export async function downloadDossier(title: string, info: SlateInfo) {
  const pdf = await buildDossier(title, info);
  pdf.save(`${title.replace(/[\\/:*?"<>|]+/g, "").trim() || "Dossier"} - Dossier.pdf`);
}
