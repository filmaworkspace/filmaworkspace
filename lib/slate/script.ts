// ─── Guion: lectura y estructura ─────────────────────────────────────────────
// Convierte un guion (Fountain, Final Draft .fdx, PDF o texto plano) en una
// lista de elementos con tipo (encabezado, acción, personaje, diálogo...) y
// lo parte en secuencias con todo lo que el desglose necesita: número,
// INT/EXT, localización, momento, personajes que hablan y extensión estimada
// en octavos. Todo es puro (sin DOM) para poder probarlo; el PDF se lee en
// el navegador y se pasa aquí ya convertido en líneas con su sangría.

import type { SceneSetting, SceneTime } from "@/lib/slate/production";

export type ScriptElementType = "heading" | "action" | "character" | "parenthetical" | "dialogue" | "transition";
/** Elemento del guion. `n` es el número de secuencia en los encabezados que lo traen. */
export interface ScriptElement { t: ScriptElementType; x: string; n?: string }

export interface ScriptDoc {
  title: string;
  fileName: string;
  format: "fountain" | "fdx" | "pdf" | "text";
  elements: ScriptElement[];
}

export interface ScriptScene {
  /** Posición de la secuencia en el guion (0, 1, 2...). */
  index: number;
  number: string;
  heading: string;
  setting: SceneSetting;
  location: string;
  time: SceneTime;
  /** Momento tal y como viene escrito (CONTINUA, MÁS TARDE...). */
  timeRaw: string;
  characters: string[];
  eighths: number;
  summary: string;
  /** Elementos [start, end) dentro de ScriptDoc.elements, encabezado incluido. */
  start: number;
  end: number;
}

// ── Encabezados ──────────────────────────────────────────────────────────────

const PREFIX = "(INTERIOR\\/EXTERIOR|INTERIOR|EXTERIOR|INT\\.?\\s*\\/\\s*EXT|EXT\\.?\\s*\\/\\s*INT|I\\/E|INT|EXT|EST)";
const HEADING_START = new RegExp(`^(?:\\d+[A-Z]?[.\\s)]+\\s*)?${PREFIX}[.\\s]`, "i");
const PREFIX_RE = new RegExp(`^${PREFIX}[.\\s]+`, "i");

export const isHeading = (line: string) => HEADING_START.test(line.trim());

const TIME_WORDS: [RegExp, SceneTime][] = [
  [/^(NOCHE|NIGHT)\b/, "NOCHE"],
  [/^(ATARDECER|ANOCHECER|DUSK|SUNSET|TARDE|EVENING)\b/, "ATARDECER"],
  [/^(AMANECER|DAWN|SUNRISE|MAÑANA|MORNING|ALBA)\b/, "AMANECER"],
  [/^(D[ÍI]A|DAY|MEDIOD[ÍI]A|NOON)\b/, "DÍA"],
];

/** "12. INT. CASA DE LUCÍA - NOCHE" → partes. `prevTime` se usa con CONTINUA, MOMENTOS DESPUÉS... */
export function parseHeading(raw: string, prevTime: SceneTime = "DÍA") {
  let line = raw.trim().replace(/\s+/g, " ");
  let number = "";
  const hash = line.match(/\s*#([\w.-]+)#$/);
  if (hash) { number = hash[1]; line = line.slice(0, hash.index).trim(); }
  const lead = line.match(/^(\d+[A-Z]?)[.\s)]+\s*/);
  if (lead) {
    number = number || lead[1];
    line = line.slice(lead[0].length);
    // Número repetido al final, como en los guiones con numeración a ambos lados
    const tail = line.match(/\s+(\d+[A-Z]?)$/);
    if (tail && tail[1] === lead[1]) line = line.slice(0, tail.index).trim();
  }
  const pre = line.match(PREFIX_RE);
  const prefix = (pre?.[1] || "INT").toUpperCase().replace(/\s|\./g, "").replace("INTERIOR/EXTERIOR", "INT/EXT").replace("INTERIOR", "INT").replace("EXTERIOR", "EXT");
  let setting: SceneSetting = prefix === "EXT" || prefix === "EST" ? "EXT" : prefix === "INT" ? "INT" : "INT/EXT";
  if (prefix === "EXT/INT") setting = "INT/EXT";
  const rest = pre ? line.slice(pre[0].length) : line;
  // El momento va tras el último guion separador
  const sep = rest.match(/^(.*\S)\s*[-–—]\s*([^-–—]+)$/);
  const location = (sep ? sep[1] : rest).replace(/[.\s]+$/, "").trim().toUpperCase();
  const timeRaw = (sep ? sep[2] : "").trim().toUpperCase();
  let time = prevTime;
  for (const [re, t] of TIME_WORDS) if (re.test(timeRaw)) { time = t; break; }
  return { number, setting, location, time, timeRaw, heading: `${setting}. ${location}${timeRaw ? ` - ${timeRaw}` : ""}` };
}

/** Nombre del personaje sin extensiones: "LUCÍA (V.O.)" → "LUCÍA". */
export const cleanCharacter = (s: string) =>
  s.replace(/\^$/, "").replace(/\s*\((?:[^)]*)\)\s*/g, " ").replace(/\s+(CONT'?D|CONT\.?)$/i, "").replace(/^@/, "").trim().toUpperCase();

// ── Fountain y texto plano ───────────────────────────────────────────────────

const isUpperCue = (s: string) => {
  const t = s.replace(/\s*\([^)]*\)\s*/g, "").replace(/\^$/, "").trim();
  return t.length > 0 && t.length <= 38 && /\p{Lu}/u.test(t) && t === t.toUpperCase() && !/[.!?:]$/.test(t) && !/^\d+$/.test(t);
};
const isTransition = (s: string) => /^[A-ZÁÉÍÓÚÑ ]+(TO|A|AL):$/.test(s.trim()) || /^(FUNDIDO|CORTE|FADE|CUT|ENCADENADO)\b.*[:.]$/.test(s.trim().toUpperCase()) && s.trim() === s.trim().toUpperCase();

export function parseFountain(src: string): ScriptElement[] {
  let text = src.replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\[\[[\s\S]*?\]\]/g, "");
  // Portada (Title: ...) hasta la primera línea en blanco
  if (/^\s*(Title|Credit|Author|Authors|Source|Draft date|Contact)\s*:/i.test(text)) {
    const i = text.search(/\n\s*\n/);
    text = i >= 0 ? text.slice(i) : "";
  }
  const lines = text.split("\n").map((l) => l.replace(/\t/g, "    ").replace(/\*{1,3}|_/g, "").trimEnd());
  const out: ScriptElement[] = [];
  let inDialogue = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { inDialogue = false; continue; }
    if (/^={3,}$/.test(line) || /^#/.test(line) || /^=[^=]/.test(line)) continue; // saltos, secciones, sinopsis
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const nextLine = (lines[i + 1] || "").trim();
    if (inDialogue) {
      if (/^\(.*\)$/.test(line)) out.push({ t: "parenthetical", x: line });
      else {
        const last = out[out.length - 1];
        if (last?.t === "dialogue") last.x += ` ${line}`; else out.push({ t: "dialogue", x: line });
      }
      continue;
    }
    if (line.startsWith("!")) { out.push({ t: "action", x: line.slice(1) }); continue; }
    if ((line.startsWith(".") && !line.startsWith("..")) || (prevBlank && isHeading(line))) {
      const h = line.startsWith(".") ? line.slice(1) : line;
      const p = parseHeading(h);
      out.push({ t: "heading", x: p.heading, ...(p.number ? { n: p.number } : {}) });
      continue;
    }
    if (line.startsWith(">") && line.endsWith("<")) { out.push({ t: "action", x: line.slice(1, -1).trim() }); continue; }
    if (line.startsWith(">") || (prevBlank && !nextLine && isTransition(line))) { out.push({ t: "transition", x: line.replace(/^>\s*/, "") }); continue; }
    if ((line.startsWith("@") || (prevBlank && isUpperCue(line))) && nextLine) {
      out.push({ t: "character", x: line.replace(/^@/, "") });
      inDialogue = true;
      continue;
    }
    const last = out[out.length - 1];
    if (last?.t === "action" && !prevBlank) last.x += `\n${line}`; else out.push({ t: "action", x: line });
  }
  return out;
}

// ── Final Draft ──────────────────────────────────────────────────────────────

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, "&");

export function parseFdx(xml: string): { elements: ScriptElement[]; title: string } {
  const body = xml.match(/<Content>([\s\S]*?)<\/Content>/)?.[1] ?? xml;
  const out: ScriptElement[] = [];
  const re = /<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const type = m[1].match(/Type="([^"]*)"/)?.[1] || "Action";
    const number = m[1].match(/Number="([^"]*)"/)?.[1];
    const text = decode([...m[2].matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/g)].map((x) => x[1]).join("")).trim();
    if (!text) continue;
    if (type === "Scene Heading") { const p = parseHeading(text); out.push({ t: "heading", x: p.heading, ...(number || p.number ? { n: number || p.number } : {}) }); }
    else if (type === "Character") out.push({ t: "character", x: text });
    else if (type === "Dialogue") out.push({ t: "dialogue", x: text });
    else if (type === "Parenthetical") out.push({ t: "parenthetical", x: text });
    else if (type === "Transition") out.push({ t: "transition", x: text });
    else out.push({ t: "action", x: text });
  }
  const title = decode(xml.match(/<TitlePage>[\s\S]*?<Text[^>]*>([\s\S]*?)<\/Text>/)?.[1] || "").trim();
  return { elements: out, title };
}

// ── PDF (líneas con sangría) ─────────────────────────────────────────────────

/** Línea de un PDF: texto y posición horizontal de su comienzo, en puntos. */
export interface PdfLine { x: number; text: string; page: number }

/**
 * Clasifica las líneas de un guion en PDF por su sangría, que en formato
 * estándar es fija: acción y encabezados al margen, diálogo ~1" dentro,
 * acotaciones ~1,5" y personaje ~2". Se toma como margen la sangría más
 * frecuente y se mide todo respecto a ella.
 */
export function parsePdfLines(lines: PdfLine[]): ScriptElement[] {
  const clean = lines
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() }))
    .filter((l) => l.text && !/^\d+\.?$/.test(l.text) && !/^\(?(CONTINUED|CONTINÚA|CONTINUA|CONT'D|CONTINUACI[ÓO]N)\)?:?$/i.test(l.text) && !/^\(?(M[ÁA]S|MORE)\)$/i.test(l.text));
  if (!clean.length) return [];
  const freq = new Map<number, number>();
  for (const l of clean) { const k = Math.round(l.x / 6) * 6; freq.set(k, (freq.get(k) || 0) + 1); }
  const base = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const text: string[] = [];
  let prevKind = "";
  for (const l of clean) {
    const d = l.x - base;
    let kind: string;
    if (d > 175) kind = isUpperCue(l.text) ? "transition" : "dialogue";
    else if (d > 118 && isUpperCue(l.text)) kind = "character";
    else if (d > 75 && l.text.startsWith("(")) kind = "parenthetical";
    else if (d > 50) kind = "dialogue";
    else kind = "action";
    // Se reconstruye como Fountain: es lo que mejor separa bloques
    if (kind === "character") text.push("", `@${l.text}`);
    else if (kind === "transition") text.push("", `> ${l.text}`, "");
    else if (kind === "parenthetical" || kind === "dialogue") text.push(l.text);
    else {
      if (prevKind !== "action" || isHeading(l.text)) text.push("");
      text.push(isHeading(l.text) ? `.${l.text}` : l.text);
    }
    prevKind = kind === "parenthetical" ? "dialogue" : kind;
  }
  return parseFountain(text.join("\n"));
}

// ── Secuencias ───────────────────────────────────────────────────────────────

const LINES_PER_PAGE = 54;
const wrap = (s: string, width: number) => s.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / width)), 0);

/** Líneas que ocuparía cada elemento en una página estándar (Courier 12). */
function elementLines(e: ScriptElement) {
  switch (e.t) {
    case "heading": return 2 + wrap(e.x, 58);
    case "action": return 1 + wrap(e.x, 60);
    case "character": return 1 + 1;
    case "parenthetical": return wrap(e.x, 25);
    case "dialogue": return wrap(e.x, 35);
    case "transition": return 2;
  }
}

/** Parte el guion en secuencias. Si los encabezados no traen número, se numeran 1, 2, 3... */
export function scriptScenes(elements: ScriptElement[]): ScriptScene[] {
  const starts = elements.map((e, i) => (e.t === "heading" ? i : -1)).filter((i) => i >= 0);
  const numbered = starts.some((i) => elements[i].n);
  let prevTime: SceneTime = "DÍA";
  return starts.map((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : elements.length;
    const h = parseHeading(elements[start].x, prevTime);
    prevTime = h.time;
    const chars: string[] = [];
    let lines = 0;
    let summary = "";
    for (let i = start; i < end; i++) {
      const e = elements[i];
      lines += elementLines(e);
      if (e.t === "character") { const c = cleanCharacter(e.x); if (c && !chars.includes(c)) chars.push(c); }
      if (!summary && e.t === "action") summary = e.x.replace(/\s+/g, " ").trim();
    }
    if (summary.length > 140) summary = `${summary.slice(0, 137).replace(/\s+\S*$/, "")}…`;
    return {
      index: k, number: (numbered ? elements[start].n : undefined) || String(k + 1),
      heading: h.heading, setting: h.setting, location: h.location, time: h.time, timeRaw: h.timeRaw,
      characters: chars, eighths: Math.max(1, Math.round((lines / LINES_PER_PAGE) * 8)), summary, start, end,
    };
  });
}

/** Lee un archivo de texto (Fountain, FDX o texto plano) y lo convierte en ScriptDoc. */
export function parseScriptText(fileName: string, content: string): ScriptDoc {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".fdx") || /<FinalDraft\b/.test(content.slice(0, 500))) {
    const { elements, title } = parseFdx(content);
    return { title: title || stripExt(fileName), fileName, format: "fdx", elements };
  }
  const title = content.match(/^\s*Title\s*:\s*(.+)$/im)?.[1]?.replace(/[*_]/g, "").trim();
  return { title: title || stripExt(fileName), fileName, format: lower.endsWith(".fountain") || lower.endsWith(".spmd") ? "fountain" : "text", elements: parseFountain(content) };
}

const stripExt = (n: string) => n.replace(/\.[^.]+$/, "");
