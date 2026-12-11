// Lectura de un archivo de guion en el navegador. Fountain, FDX y texto van
// directos al parser; el PDF se lee con pdf.js línea a línea, conservando la
// sangría de cada una, que es lo que permite saber qué es cada cosa.

import { parsePdfLines, parseScriptText, type PdfLine, type ScriptDoc } from "@/lib/slate/script";

export const SCRIPT_ACCEPT = ".fountain,.spmd,.fdx,.pdf,.txt";

async function pdfLines(bytes: Uint8Array): Promise<{ lines: PdfLine[]; title: string }> {
  const lib = await import("pdfjs-dist");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  const pdf = await lib.getDocument({ data: bytes }).promise;
  const lines: PdfLine[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 2) * 2;
      rows.set(y, [...(rows.get(y) || []), { x: it.transform[4], s: it.str }]);
    }
    for (const [, r] of [...rows.entries()].sort((a, b) => b[0] - a[0])) {
      r.sort((a, b) => a.x - b.x);
      lines.push({ x: r[0].x, text: r.map((x) => x.s).join(" "), page: p });
    }
  }
  const meta = await pdf.getMetadata().catch(() => null);
  const title = ((meta?.info as { Title?: string } | undefined)?.Title || "").trim();
  return { lines, title };
}

export async function readScriptFile(file: File): Promise<ScriptDoc> {
  if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
    const { lines, title } = await pdfLines(new Uint8Array(await file.arrayBuffer()));
    return { title: title || file.name.replace(/\.[^.]+$/, ""), fileName: file.name, format: "pdf", elements: parsePdfLines(lines) };
  }
  return parseScriptText(file.name, await file.text());
}
