"use client";

// Escáner de acreditaciones (coordinación): la cámara lee el QR de la tarjeta
// y comprueba al momento si vale para este proyecto, con foto, nombre y puesto.
// Funciona en cualquier móvil (lectura del QR en el propio navegador).

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import jsQR from "jsqr";
import { BadgeCheck, Camera, RotateCcw, ShieldX } from "lucide-react";
import { haptic } from "@/components/mobile/gestures";
import { ENV_COLOR, MobileHeader, NoProjectAccess, ProjectSkeleton, useMobileProject } from "@/components/mobile/project";
import { canScanAccreditations } from "@/components/mobile/roles";

interface Result { valid: boolean; reason?: string; name?: string; role?: string; department?: string; crewNumber?: string; photoUrl?: string | null; projectId?: string; projectName?: string; start?: string; end?: string }
const dmy = (s?: string) => (s ? s.split("-").reverse().join("/") : "");

/** Token de una URL de acreditación (…/acreditacion/<token>) o el propio texto. */
function tokenOf(text: string): string | null {
  const m = text.match(/\/acreditacion\/([A-Za-z0-9_-]{16,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{16,}$/.test(text.trim()) ? text.trim() : null;
}

export default function ScanAccreditations() {
  const { projectId } = useParams() as { projectId: string };
  const mp = useMobileProject(projectId);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef<number | null>(null);
  const busy = useRef(false);
  const [state, setState] = useState<"idle" | "scanning" | "checking" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [count, setCount] = useState({ ok: 0, bad: 0 });

  const stop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const check = async (token: string) => {
    busy.current = true;
    setState("checking");
    stop();
    try {
      const r = await fetch("/api/accreditation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const j: Result = await r.json();
      // De otro proyecto: no vale aquí aunque esté en vigor
      const other = j.projectId && j.projectId !== projectId;
      const res = other ? { ...j, valid: false, reason: `Acreditación de otro proyecto${j.projectName ? ` (${j.projectName})` : ""}` } : j;
      setResult(res);
      setCount((c) => (res.valid ? { ...c, ok: c.ok + 1 } : { ...c, bad: c.bad + 1 }));
      haptic(res.valid ? 20 : [40, 60, 40]);
      setState("done");
    } catch {
      setResult({ valid: false, reason: "No se ha podido comprobar. Revisa la conexión." });
      setState("done");
    } finally { busy.current = false; }
  };

  const tick = () => {
    const v = video.current;
    if (!v || !stream.current) return;
    if (v.readyState >= 2 && !busy.current) {
      const c = (canvas.current ||= document.createElement("canvas"));
      const w = Math.min(640, v.videoWidth), h = Math.round((v.videoHeight / v.videoWidth) * w);
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(v, 0, 0, w, h);
      const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
      const token = code?.data ? tokenOf(code.data) : null;
      if (token) { void check(token); return; }
    }
    raf.current = requestAnimationFrame(tick);
  };

  const start = async () => {
    setError(""); setResult(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (video.current) { video.current.srcObject = stream.current; await video.current.play(); }
      setState("scanning");
      raf.current = requestAnimationFrame(tick);
    } catch {
      setError("No se ha podido abrir la cámara. Permite el acceso a la cámara para este sitio.");
      setState("error");
    }
  };

  if (mp === undefined) return <ProjectSkeleton />;
  if (mp === null || !mp.team || !canScanAccreditations(mp.member)) return <NoProjectAccess />;

  return (
    <div className="space-y-5">
      <MobileHeader back={`/m/p/${projectId}/equipo`} backLabel="Equipo" crumbs={[mp.project.name, "Equipo"]} title="Acreditaciones" accent={ENV_COLOR.team} />

      <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-900">
        <video ref={video} playsInline muted className={`h-full w-full object-cover ${state === "scanning" ? "" : "opacity-0"}`} />
        {state === "scanning" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-3/5 w-3/5 rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
          </div>
        )}
        {state !== "scanning" && state !== "done" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
            {state === "checking" ? <p className="text-[15px]">Comprobando…</p> : (
              <>
                <Camera size={30} className="opacity-80" />
                <p className="text-[14px] text-white/80">{error || "Apunta al QR de la tarjeta de acreditación"}</p>
                <button onClick={start} className="mt-1 h-11 rounded-xl bg-white px-6 text-[15px] font-medium text-slate-900">Escanear</button>
              </>
            )}
          </div>
        )}
        {state === "done" && result && (
          <div className="absolute inset-0 flex flex-col bg-white">
            <div className={`flex items-center justify-center gap-2 py-3.5 text-[16px] font-semibold text-white ${result.valid ? "bg-slate-900" : "bg-red-600"}`}>
              {result.valid ? <BadgeCheck size={20} /> : <ShieldX size={20} />}{result.valid ? "Válida" : "No válida"}
            </div>
            <div className="flex flex-1 items-center gap-4 px-5">
              {result.name && (result.photoUrl
                ? <img src={result.photoUrl} alt={`Foto de ${result.name}`} className={`h-32 w-24 flex-shrink-0 rounded-lg object-cover ${result.valid ? "" : "grayscale"}`} />
                : <div className="flex h-32 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] text-slate-400">Sin foto</div>)}
              <div className="min-w-0">
                {result.name && <p className="text-[19px] font-semibold leading-tight tracking-tight">{result.name}</p>}
                {result.role && <p className="mt-1 text-[14px] text-slate-700">{result.role}</p>}
                {result.department && <p className="text-[13px] text-slate-500">{result.department}</p>}
                {(result.start || result.end) && <p className="mt-2 text-xs text-slate-500">{result.start && result.end ? `Del ${dmy(result.start)} al ${dmy(result.end)}` : result.start ? `Desde el ${dmy(result.start)}` : `Hasta el ${dmy(result.end)}`}</p>}
                {!result.valid && result.reason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] font-medium text-red-700">{result.reason}</p>}
              </div>
            </div>
          </div>
        )}
      </div>

      {state === "done" && (
        <button onClick={start} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-[15px] font-medium text-white">
          <RotateCcw size={16} /> Escanear otra
        </button>
      )}
      {(count.ok > 0 || count.bad > 0) && (
        <p className="text-center text-[13px] text-slate-500">En esta sesión: <span className="text-slate-900">{count.ok} {count.ok === 1 ? "válida" : "válidas"}</span>{count.bad > 0 && <> · <span className="text-red-700">{count.bad} no {count.bad === 1 ? "válida" : "válidas"}</span></>}</p>
      )}
    </div>
  );
}
