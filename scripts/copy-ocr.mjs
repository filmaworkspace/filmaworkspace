// Copia el motor de OCR (tesseract) y el idioma español a public/ocr para
// servirlos desde la propia plataforma, sin depender de un CDN externo.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
mkdirSync(out, { recursive: true });

const tess = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const spa = dirname(require.resolve("@tesseract.js-data/spa/package.json"));

cpSync(join(tess, "dist", "worker.min.js"), join(out, "worker.min.js"));
for (const v of ["", "-simd", "-relaxedsimd"]) {
  const f = `tesseract-core${v}-lstm.wasm.js`;
  cpSync(join(core, f), join(out, f));
}
const lang = join(spa, "4.0.0_best_int", "spa.traineddata.gz");
if (!existsSync(lang)) throw new Error("Falta spa.traineddata.gz");
cpSync(lang, join(out, "spa.traineddata.gz"));
console.log("OCR copiado a public/ocr");
