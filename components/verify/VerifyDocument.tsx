"use client";

// ─── Verificación pública de documentos ──────────────────────────────────────
// Cada PDF de Filma Workspace lleva al pie un código de barras con su número
// de control. Aquí se comprueba de tres formas:
//   · lector de códigos USB o Bluetooth: escribe el número y pulsa Intro en el
//     campo, que tiene el foco siempre que no se esté usando otra cosa;
//   · cámara del móvil u ordenador (BarcodeDetector, o ZXing donde no existe,
//     como en iPhone);
//   · a mano.
// Con el registro delante, se puede soltar el PDF para saber si el archivo es
// idéntico al emitido (huella SHA-256 calculada en el navegador; el archivo no
// sale del dispositivo).

import { useCallback, useEffect, useRef, useState } from "react";
import { formatVerifyCode, isValidVerifyCode, normalizeVerifyCode } from "@/lib/verify/code";
import { sha256Hex } from "@/lib/verify/register";
import type { VerifyLookup } from "@/lib/verify/types";

type Result = { state: "idle" } | { state: "loading"; code: string } | { state: "found"; doc: VerifyLookup } | { state: "missing"; code: string } | { state: "error"; message: string };
type FileCheck = { state: "idle" } | { state: "hashing"; name: string } | { state: "done"; name: string; match: boolean; hash: string };

const fmtDate = (ms: number | null) => (ms ? new Date(ms).toLocaleString("es-ES", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }) : "—");
const ISSUER_KIND: Record<string, string> = { project: "Proyecto", form: "Proyecto", filma: "Emisor", sign: "Proyecto" };
const PARTY_STATUS: Record<string, string> = { signed: "Firmado", pending: "Pendiente", declined: "Rechazado" };
const SIGN_STATUS: Record<string, string> = { completed: "Firmado por todas las partes", pending: "Pendiente de firma", declined: "Rechazado", cancelled: "Anulado", expired: "Caducado" };

export default function VerifyDocument({ initialCode = "" }: { initialCode?: string }) {
  const [value, setValue] = useState(initialCode ? formatVerifyCode(normalizeVerifyCode(initialCode)) : "");
  const [result, setResult] = useState<Result>({ state: "idle" });
  const [file, setFile] = useState<FileCheck>({ state: "idle" });
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const lookup = useCallback(async (raw: string) => {
    const code = normalizeVerifyCode(raw);
    if (!isValidVerifyCode(code)) {
      setResult({ state: "error", message: code.length === 10 ? "El número no es válido. Revisa que no falte ni sobre ningún carácter." : "El número de control tiene 10 caracteres." });
      return;
    }
    setValue(formatVerifyCode(code));
    setResult({ state: "loading", code });
    setFile({ state: "idle" });
    window.history.replaceState(null, "", `/verificar?c=${code}`);
    try {
      const r = await fetch(`/api/verify/${code}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.status === 404) setResult({ state: "missing", code });
      else if (!r.ok) setResult({ state: "error", message: j.error || "No se ha podido consultar. Inténtalo de nuevo." });
      else setResult({ state: "found", doc: j.doc });
    } catch {
      setResult({ state: "error", message: "Sin conexión. Inténtalo de nuevo." });
    }
  }, []);

  useEffect(() => { if (initialCode) lookup(initialCode); else input.current?.focus(); }, [initialCode, lookup]);

  // Un lector USB escribe muy rápido aunque el foco esté fuera del campo: lo recogemos igualmente.
  useEffect(() => {
    let buf = "", last = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t === input.current || t.closest("input,textarea,button,[contenteditable]")) return;
      const now = Date.now();
      if (now - last > 80) buf = "";
      last = now;
      if (e.key === "Enter" && buf.length >= 10) { lookup(buf); buf = ""; return; }
      if (e.key.length === 1) buf += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lookup]);

  const checkFile = async (f: File) => {
    if (result.state !== "found" || !result.doc.sha256) return;
    setFile({ state: "hashing", name: f.name });
    const hash = await sha256Hex(await f.arrayBuffer());
    setFile({ state: "done", name: f.name, match: hash === result.doc.sha256, hash });
  };

  const reset = () => { setResult({ state: "idle" }); setFile({ state: "idle" }); setValue(""); window.history.replaceState(null, "", "/verificar"); setTimeout(() => input.current?.focus(), 0); };

  return (
    <div className="min-h-[100dvh] bg-[#F4F5F8] text-[#0B0F1A]">
      <header className="border-b border-[#E3E6EB] bg-white">
        <div className="mx-auto flex h-14 max-w-[880px] items-center justify-between px-5">
          <a href="/" aria-label="Filma Workspace"><img src="/logodark.svg" alt="Filma Workspace" width={92} height={18} className="block h-[18px] w-[92px]" /></a>
          <span className="text-[12.5px] text-slate-500">Verificación de documentos</span>
        </div>
      </header>

      <main className="mx-auto max-w-[880px] px-5 pb-16 pt-10">
        <h1 className="text-[26px] font-bold leading-tight sm:text-[30px]">Comprueba un documento</h1>
        <p className="mt-1.5 max-w-[560px] text-[14.5px] leading-relaxed text-slate-600">
          Los documentos de Filma Workspace llevan al pie un código de barras con su número de control. Escanéalo o escribe el número para ver qué se emitió, cuándo y quién lo emitió.
        </p>

        <form className="mt-6 rounded-[14px] border border-[#E3E6EB] bg-white p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); lookup(value); }}>
          <label htmlFor="vcode" className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Número de control</label>
          <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
            <input id="vcode" ref={input} value={value} autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text"
              onChange={(e) => { setValue(e.target.value.toUpperCase()); if (result.state === "error") setResult({ state: "idle" }); }}
              placeholder="XXXXX-XXXXX" maxLength={16} aria-describedby="vcode-help"
              className="h-[52px] w-full min-w-0 shrink-0 rounded-[10px] sm:w-auto sm:flex-1 border border-[#D9DDE4] bg-[#F8F9FB] px-4 font-mono text-[20px] tracking-[.12em] outline-none transition-colors placeholder:text-slate-300 focus:border-[#2F52E0] focus:bg-white" />
            <button type="submit" disabled={result.state === "loading"} className="h-[52px] rounded-[10px] bg-[#0B0F1A] px-6 text-[14.5px] font-semibold text-white transition-opacity disabled:opacity-50">
              {result.state === "loading" ? "Comprobando…" : "Comprobar"}
            </button>
            <button type="button" onClick={() => setCamera(true)} className="h-[52px] rounded-[10px] border border-[#D9DDE4] bg-white px-5 text-[14.5px] font-semibold text-slate-700 hover:bg-slate-50">
              Usar la cámara
            </button>
          </div>
          <p id="vcode-help" className="mt-2 text-[12.5px] text-slate-500">
            Con un lector de códigos de barras basta con escanear: el número entra solo.
          </p>
          {result.state === "error" && <p role="alert" className="mt-2 text-[13px] text-rose-600">{result.message}</p>}
        </form>

        {camera && <CameraScanner onClose={() => { setCamera(false); input.current?.focus(); }} onCode={(c) => { setCamera(false); lookup(c); }} />}

        <div aria-live="polite">
          {result.state === "missing" && (
            <section className="mt-5 rounded-[14px] border border-rose-200 bg-white">
              <div className="flex items-center gap-3 border-b border-rose-100 bg-rose-50 px-5 py-3.5">
                <StatusDot tone="bad" />
                <div>
                  <p className="text-[15px] font-semibold text-rose-700">No hay ningún documento con este número</p>
                  <p className="font-mono text-[12.5px] text-rose-600/80">{formatVerifyCode(result.code)}</p>
                </div>
              </div>
              <p className="px-5 py-4 text-[13.5px] leading-relaxed text-slate-600">
                Si el número está bien escrito, el documento no lo ha emitido Filma Workspace o se ha alterado. No lo des por válido y pide una copia nueva a quien te lo envió.
              </p>
            </section>
          )}
          {result.state === "found" && <DocCard doc={result.doc} file={file} onFile={checkFile} onReset={reset} />}
        </div>

        <section className="mt-10 grid gap-5 text-[13px] leading-relaxed text-slate-600 sm:grid-cols-3">
          <div><h2 className="mb-1 text-[13px] font-semibold text-slate-800">Qué se comprueba</h2>Que el documento existe, qué tipo es, su número y versión, cuándo se emitió y en qué proyecto.</div>
          <div><h2 className="mb-1 text-[13px] font-semibold text-slate-800">El archivo exacto</h2>Si tienes el PDF, suéltalo en el resultado: se compara su huella con la registrada. El archivo no se sube.</div>
          <div><h2 className="mb-1 text-[13px] font-semibold text-slate-800">Privacidad</h2>Solo se enseñan los datos básicos del documento. El contenido completo sigue siendo privado.</div>
        </section>
      </main>
    </div>
  );
}

function StatusDot({ tone }: { tone: "ok" | "warn" | "bad" }) {
  const c = tone === "ok" ? "bg-[#6BA319]" : tone === "warn" ? "bg-[#E2762D]" : "bg-rose-500";
  return <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${c}`} />;
}

function DocCard({ doc, file, onFile, onReset }: { doc: VerifyLookup; file: FileCheck; onFile: (f: File) => void; onReset: () => void }) {
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const tone = doc.status === "valid" ? "ok" : doc.status === "superseded" ? "warn" : "bad";
  const head = {
    ok: { box: "border-[#D5E6BC]", bar: "bg-[#F4F9EC] border-[#E2EED2]", title: "text-[#3F6A0B]", text: "Documento auténtico" },
    warn: { box: "border-[#F2D2B8]", bar: "bg-[#FDF4EC] border-[#F6E2D2]", title: "text-[#A9531A]", text: "Documento auténtico, pero hay una versión más reciente" },
    bad: { box: "border-rose-200", bar: "bg-rose-50 border-rose-100", title: "text-rose-700", text: "Documento anulado" },
  }[tone];

  const rows: [string, string][] = [
    ["Tipo", doc.docLabel],
    ...(doc.number ? [["Número", doc.version ? `${doc.number} · ${doc.version}` : doc.number] as [string, string]] : []),
    ...(doc.issuer.projectName ? [[ISSUER_KIND[doc.issuer.kind] || "Proyecto", doc.issuer.projectName] as [string, string]] : []),
    ...(doc.issuer.producer ? [["Productora", doc.issuer.producer] as [string, string]] : []),
    ["Emitido", fmtDate(doc.issuedAt)],
    ...(doc.issuer.byName ? [["Generado por", doc.issuer.byName] as [string, string]] : []),
    ...(doc.pages ? [["Páginas del documento", String(doc.pages)] as [string, string]] : []),
    ...doc.summary,
  ];

  return (
    <section className={`mt-5 overflow-hidden rounded-[14px] border bg-white ${head.box}`}>
      <div className={`flex items-start justify-between gap-3 border-b px-5 py-3.5 ${head.bar}`}>
        <div className="flex items-center gap-3">
          <StatusDot tone={tone} />
          <div>
            <p className={`text-[15px] font-semibold ${head.title}`}>{head.text}</p>
            <p className="whitespace-nowrap font-mono text-[12.5px] text-slate-500">Nº control {formatVerifyCode(doc.code)}</p>
          </div>
        </div>
        <button onClick={onReset} className="shrink-0 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-slate-500 hover:bg-white/70">Comprobar otro</button>
      </div>

      {doc.status === "superseded" && doc.superseded && (
        <p className="border-b border-[#F6E2D2] px-5 py-3 text-[13px] text-[#8A4614]">
          Este documento se sustituyó el {fmtDate(doc.superseded.issuedAt)}{doc.superseded.version ? ` por la versión ${doc.superseded.version}` : ""}. Nº control de la nueva: <span className="font-mono">{formatVerifyCode(doc.superseded.code)}</span>
        </p>
      )}
      {doc.status === "revoked" && (
        <p className="border-b border-rose-100 px-5 py-3 text-[13px] text-rose-700">Quien lo emitió lo ha anulado{doc.revokedReason ? `: ${doc.revokedReason}` : "."}</p>
      )}

      <div className="px-5 py-4">
        <h2 className="text-[18px] font-bold leading-snug">{doc.title || doc.docLabel}</h2>
        <table className="mt-3 w-full border-collapse text-[13.5px]">
          <tbody>
            {rows.map(([k, v], i) => (
              <tr key={i} className="border-t border-[#EEF0F3] first:border-t-0">
                <th scope="row" className="w-[38%] py-2 pr-4 text-left align-top font-normal text-slate-500">{k}</th>
                <td className="py-2 align-top font-medium text-slate-800">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {doc.sign && (
        <div className="border-t border-[#EEF0F3] px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-semibold uppercase tracking-[.05em] text-slate-500">Firma</h3>
            <span className="text-[13px] font-medium text-slate-700">{SIGN_STATUS[doc.sign.status] || doc.sign.status}</span>
          </div>
          <table className="mt-2 w-full border-collapse text-[13.5px]">
            <tbody>
              {doc.sign.parties.map((p, i) => (
                <tr key={i} className="border-t border-[#EEF0F3]">
                  <td className="py-2 pr-3 font-medium text-slate-800">{p.name}{p.role && <span className="font-normal text-slate-500"> · {p.role}</span>}</td>
                  <td className="py-2 text-right text-slate-600">{PARTY_STATUS[p.status] || p.status}{p.signedAt ? ` · ${fmtDate(p.signedAt)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {doc.sign.docHash && <p className="mt-2 break-all font-mono text-[11px] text-slate-400">Huella del contenido firmado {doc.sign.docHash}</p>}
        </div>
      )}

      {doc.sha256 && (
        <div className="border-t border-[#EEF0F3] px-5 py-4">
          <h3 className="text-[13px] font-semibold uppercase tracking-[.05em] text-slate-500">Comprobar el archivo</h3>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
            onClick={() => fileInput.current?.click()} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.current?.click(); } }}
            className={`mt-2 cursor-pointer rounded-[10px] border border-dashed px-4 py-4 text-center text-[13.5px] transition-colors ${drag ? "border-[#2F52E0] bg-[#F1F4FE]" : "border-[#D9DDE4] bg-[#F8F9FB] hover:bg-[#F1F3F6]"}`}>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
            {file.state === "hashing" ? <span className="text-slate-600">Calculando la huella de {file.name}…</span>
              : <span className="text-slate-600">Suelta aquí el PDF o <span className="font-semibold text-[#2F52E0]">elígelo</span>. No se sube: se comprueba en tu dispositivo.</span>}
          </div>
          {file.state === "done" && (
            <div className={`mt-2.5 rounded-[10px] px-4 py-3 text-[13.5px] ${file.match ? "bg-[#F4F9EC] text-[#3F6A0B]" : "bg-rose-50 text-rose-700"}`}>
              <p className="font-semibold">{file.match ? "El archivo es idéntico al emitido" : "El archivo no coincide con el emitido"}</p>
              <p className="mt-0.5 text-[12.5px] opacity-90">
                {file.match ? `${file.name} no se ha modificado desde que se generó.` : `${file.name} se ha modificado o es otro archivo (por ejemplo, otra descarga del mismo documento, que lleva su propio número).`}
              </p>
            </div>
          )}
          <p className="mt-2 break-all font-mono text-[11px] text-slate-400">SHA-256 {doc.sha256}</p>
        </div>
      )}
    </section>
  );
}

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };

function CameraScanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const done = useRef(false);

  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    const hit = (raw: string) => {
      const c = normalizeVerifyCode(raw);
      if (done.current || !isValidVerifyCode(c)) return;
      done.current = true;
      navigator.vibrate?.(40);
      onCode(c);
    };
    (async () => {
      try {
        const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
        if (BD && (await BD.getSupportedFormats()).includes("code_128")) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false });
          if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
          const v = video.current!;
          v.srcObject = stream; await v.play();
          const det = new BD({ formats: ["code_128"] });
          let raf = 0;
          const tick = async () => {
            if (cancelled || done.current) return;
            try { const r = await det.detect(v); r.forEach((x) => hit(x.rawValue)); } catch { /* fotograma sin leer */ }
            raf = window.setTimeout(tick, 120);
          };
          tick();
          stop = () => { clearTimeout(raf); stream.getTracks().forEach((t) => t.stop()); };
        } else {
          const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
          const reader = new BrowserMultiFormatOneDReader();
          const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false }, video.current!, (res) => { if (res) hit(res.getText()); });
          if (cancelled) controls.stop();
          stop = () => controls.stop();
        }
      } catch (e) {
        const name = (e as { name?: string })?.name;
        setError(name === "NotAllowedError" ? "No hay permiso para usar la cámara. Actívalo en el navegador o escribe el número." : name === "NotFoundError" ? "No se ha encontrado ninguna cámara." : "No se ha podido abrir la cámara.");
      }
    })();
    return () => { cancelled = true; stop(); };
  }, [onCode]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label="Escanear con la cámara" onClick={onClose}>
      <div className="w-full max-w-[520px] overflow-hidden bg-[#0B0F1A] sm:rounded-[16px]" onClick={(e) => e.stopPropagation()}>
        <div className="relative aspect-[4/3] bg-black">
          <video ref={video} playsInline muted className="h-full w-full object-cover" />
          <div aria-hidden className="pointer-events-none absolute inset-x-[10%] top-1/2 h-[26%] -translate-y-1/2 rounded-[10px] border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" />
          {error && <p className="absolute inset-x-4 bottom-4 rounded-[10px] bg-black/75 px-3 py-2 text-center text-[13px] text-white">{error}</p>}
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="text-[13px] text-white/75">Encuadra el código de barras del pie</p>
          <button onClick={onClose} className="rounded-[8px] bg-white/10 px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-white/15">Cerrar</button>
        </div>
      </div>
    </div>
  );
}
