"use client";

// Admin · Sistema · Restablecer: borrado total de la app (ver
// lib/server/factoryReset.ts). Pasos: análisis → código por email →
// contraseña + código + frase + casilla → cuenta atrás de 10 s → borrado por
// fases con progreso. Todas las comprobaciones se repiten en el servidor.

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Checkbox, Field, Input } from "@/components/ds";
import { adminFetch } from "@/components/admin/ui";
import { confirmPassword } from "@/lib/admin/reauth";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";

interface Scan {
  projectId: string; collections: { name: string; docs: number }[]; firestoreDocs: number; authUsers: number;
  adminsKept: { uid: string; email: string }[]; storageFiles: number; storageFilesCapped: boolean; scannedAt: number;
}
type Phase = "auth" | "firestore" | "storage" | "done";
interface State {
  status: "idle" | "armed" | "running" | "done"; phase: Phase;
  deleted: { authUsers: number; collections: number; storageFiles: number };
  startedAt?: number; finishedAt?: number; startedByName?: string; errors: string[];
  scan?: Scan; armedByName?: string; codeExpiresAt?: number;
}
interface Status { enabled: boolean; projectId: string; phrase: string; state: State }

const PHASES: { id: Phase; label: string }[] = [
  { id: "auth", label: "Cuentas de usuario" }, { id: "firestore", label: "Base de datos" }, { id: "storage", label: "Archivos" },
];
const API = "/api/admin/factory-reset";
const n = (x: number) => x.toLocaleString("es-ES");

export default function FactoryReset() {
  const { level } = useAdminLevel();
  const [st, setSt] = useState<Status | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState<string>("");
  const [err, setErr] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [pw, setPw] = useState(""); const [code, setCode] = useState(""); const [phrase, setPhrase] = useState(""); const [ack, setAck] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const looping = useRef(false);

  const call = useCallback(<T,>(action: string, extra: Record<string, unknown> = {}) => adminFetch<T>(API, { action, ...extra }), []);
  const load = useCallback(async () => {
    try { const s = await call<Status>("status"); setSt(s); if (s.state.scan) setScan(s.state.scan); }
    catch (e) { setErr((e as Error).message); }
  }, [call]);
  useEffect(() => { if (level === "superadmin") void load(); }, [level, load]);

  // Mientras está en marcha, se pide la siguiente tanda hasta terminar.
  const loop = useCallback(async () => {
    if (looping.current) return; looping.current = true;
    try {
      for (;;) {
        const r = await call<{ state: State }>("continue");
        setSt((s) => (s ? { ...s, state: r.state } : s));
        if (r.state.status !== "running") break;
      }
    } catch (e) { setErr(`${(e as Error).message}. Puedes reanudarlo: el borrado continúa donde se quedó.`); }
    finally { looping.current = false; }
  }, [call]);
  useEffect(() => { if (st?.state.status === "running") void loop(); }, [st?.state.status, loop]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  // Al llegar a 0, una sola llamada para empezar.
  const fired = useRef(false);
  useEffect(() => {
    if (count === null) { fired.current = false; return; }
    if (count > 0 || fired.current) return;
    fired.current = true;
    if (timer.current) clearInterval(timer.current); timer.current = null;
    void fireRef.current?.();
  }, [count]);
  const fireRef = useRef<(() => Promise<void>) | null>(null);

  if (level !== "superadmin") {
    return <p className="mt-6 text-[13px] text-slate-500">Solo un superadmin puede restablecer la app.</p>;
  }
  if (!st) return <p className="mt-6 text-[13px] text-slate-400">{err || "Cargando…"}</p>;

  const s = st.state;
  const run = async (key: string, f: () => Promise<void>) => { setBusy(key); setErr(""); try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } };

  const doScan = () => run("scan", async () => { const r = await call<{ scan: Scan }>("scan"); setScan(r.scan); });
  const arm = () => run("arm", async () => {
    const r = await call<{ email: string; scan: Scan }>("arm");
    setScan(r.scan); setSentTo(r.email); setCode(""); setPhrase(""); setAck(false); setPw("");
    await load();
  });
  const cancel = () => run("cancel", async () => { stopCount(); await call("cancel"); setScan(null); setSentTo(""); await load(); });
  const stopCount = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setCount(null); };

  const ready = pw.length > 0 && /^\d{6}$/.test(code.trim()) && phrase.trim() === st.phrase && ack;
  const begin = () => run("pw", async () => {
    await confirmPassword(pw);
    setCount(10);
    timer.current = setInterval(() => setCount((c) => (c === null ? c : Math.max(0, c - 1))), 1000);
  });
  const fire = fireRef.current = () => run("start", async () => {
    try {
      const r = await call<{ state: State }>("start", { code: code.trim(), phrase: phrase.trim() });
      setSt((x) => (x ? { ...x, state: r.state } : x));
    } finally { setCount(null); }
  });

  // ── Desactivado ──────────────────────────────────────────────────────────
  if (!st.enabled && s.status !== "running") {
    return (
      <div className="mt-6 max-w-2xl">
        <Header projectId={st.projectId} />
        <div className="mt-5 rounded-lg border border-slate-200 px-4 py-3.5">
          <p className="text-[13px] font-medium text-slate-900">Desactivado en este entorno</p>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
            Para poder usarlo, añade la variable <code className="rounded bg-slate-100 px-1 font-mono text-[12px]">ALLOW_FACTORY_RESET=1</code> en
            Vercel (Settings → Environment Variables) y vuelve a desplegar. Quítala cuando termines.
          </p>
        </div>
      </div>
    );
  }

  // ── En marcha o terminado ────────────────────────────────────────────────
  if (s.status === "running" || s.status === "done") {
    const idx = PHASES.findIndex((p) => p.id === s.phase);
    return (
      <div className="mt-6 max-w-2xl">
        <Header projectId={st.projectId} />
        <div className="mt-5 rounded-lg border border-slate-200">
          <div className="border-b border-slate-200 px-4 py-3">
            <p className="text-[13px] font-medium text-slate-900">{s.status === "done" ? "Restablecimiento terminado" : "Borrando… no cierres esta página"}</p>
            <p className="text-xs text-slate-500">Iniciado por {s.startedByName || "un admin"}{s.startedAt ? ` · ${new Date(s.startedAt).toLocaleString("es-ES")}` : ""}</p>
          </div>
          {PHASES.map((p, i) => {
            const done = s.status === "done" || i < idx; const now = s.status === "running" && i === idx;
            const val = p.id === "auth" ? s.deleted.authUsers : p.id === "firestore" ? s.deleted.collections : s.deleted.storageFiles;
            const unit = p.id === "auth" ? "cuentas" : p.id === "firestore" ? "colecciones" : "archivos";
            return (
              <div key={p.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0">
                <span className={`h-2 w-2 rounded-full ${done ? "bg-slate-900" : now ? "animate-pulse bg-[#E2762D]" : "bg-slate-200"}`} />
                <span className={`flex-1 text-[13px] ${done || now ? "text-slate-900" : "text-slate-400"}`}>{p.label}</span>
                <span className="text-xs tabular-nums text-slate-500">{done || now ? `${n(val)} ${unit}` : "pendiente"}</span>
              </div>
            );
          })}
        </div>
        {s.errors.length > 0 && (
          <details className="mt-3 text-xs text-slate-600"><summary className="cursor-pointer">{s.errors.length} avisos</summary>
            <ul className="mt-1.5 list-disc pl-5">{s.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></details>
        )}
        {err && <p className="mt-3 text-[13px] text-red-700">{err}</p>}
        <div className="mt-4 flex gap-2">
          {s.status === "running" && !looping.current && <Button onClick={() => { setErr(""); void loop(); }}>Reanudar</Button>}
          {s.status === "done" && <Button onClick={cancel} loading={busy === "cancel"}>Cerrar</Button>}
        </div>
        {s.status === "done" && st.enabled && (
          <p className="mt-3 text-xs text-slate-500">Recuerda quitar ALLOW_FACTORY_RESET en Vercel.</p>
        )}
      </div>
    );
  }

  // ── Pasos ────────────────────────────────────────────────────────────────
  const armed = s.status === "armed";
  return (
    <div className="mt-6 max-w-2xl">
      <Header projectId={st.projectId} />

      <Step n={1} title="Qué se va a borrar" active={!scan}>
        {!scan ? (
          <Button onClick={doScan} loading={busy === "scan"}>Analizar</Button>
        ) : (
          <>
            <div className="grid grid-cols-3 border border-slate-200">
              <Stat label="Documentos" value={n(scan.firestoreDocs)} hint={`${scan.collections.length} colecciones`} />
              <Stat label="Cuentas de usuario" value={n(scan.authUsers)} />
              <Stat label="Archivos" value={`${n(scan.storageFiles)}${scan.storageFilesCapped ? "+" : ""}`} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Se conservan {scan.adminsKept.length === 1 ? "la cuenta admin" : `las ${scan.adminsKept.length} cuentas admin`}: {scan.adminsKept.map((a) => a.email || a.uid).join(", ")}.
              Los documentos son de primer nivel; las subcolecciones también se borran.
            </p>
            {scan.collections.length > 0 && (
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{scan.collections.slice(0, 14).map((c) => `${c.name} ${n(c.docs)}`).join(" · ")}{scan.collections.length > 14 ? " · …" : ""}</p>
            )}
          </>
        )}
      </Step>

      <Step n={2} title="Código de confirmación" active={!!scan && !armed}>
        {armed ? (
          <p className="text-[13px] text-slate-600">
            Código enviado{sentTo ? ` a ${sentTo}` : ""}{s.armedByName ? ` (lo pidió ${s.armedByName})` : ""}. Caduca a las {s.codeExpiresAt ? new Date(s.codeExpiresAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—"}.
            Todos los admins han recibido un aviso.
          </p>
        ) : (
          <Button onClick={arm} disabled={!scan} loading={busy === "arm"}>Enviarme el código por email</Button>
        )}
      </Step>

      <Step n={3} title="Confirmar" active={armed} last>
        {armed && (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tu contraseña"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} disabled={count !== null} /></Field>
              <Field label="Código del email"><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[.3em]" disabled={count !== null} /></Field>
            </div>
            <Field label={`Escribe: ${st.phrase}`}>
              <Input value={phrase} onChange={(e) => setPhrase(e.target.value)} onPaste={(e) => e.preventDefault()} autoComplete="off" spellCheck={false} className="font-mono" disabled={count !== null} />
            </Field>
            <Checkbox checked={ack} onChange={setAck} label="Entiendo que se borra todo y que no hay copia ni forma de deshacerlo" />
            {count === null ? (
              <div className="flex gap-2">
                <Button variant="danger" disabled={!ready} loading={busy === "pw" || busy === "start"} onClick={begin}>Borrar todos los datos</Button>
                <Button variant="ghost" onClick={cancel} loading={busy === "cancel"}>Anular código</Button>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
                <span className="w-8 text-center text-2xl font-bold tabular-nums text-red-700">{count}</span>
                <p className="flex-1 text-[13px] text-red-800">{count > 0 ? "Empieza el borrado en unos segundos." : "Empezando…"}</p>
                {count > 0 && <Button onClick={stopCount}>Cancelar</Button>}
              </div>
            )}
          </div>
        )}
      </Step>

      {err && <p className="mt-4 text-[13px] text-red-700">{err}</p>}
    </div>
  );
}

function Header({ projectId }: { projectId: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3.5">
      <p className="text-[13px] font-semibold text-red-900">Restablecer Filma · {projectId}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-red-800">
        Borra todos los proyectos, todos los usuarios (menos los admin), toda la base de datos y todos los archivos. No se hace copia: no se puede deshacer.
      </p>
    </div>
  );
}

function Step({ n, title, active, last, children }: { n: number; title: string; active: boolean; last?: boolean; children: React.ReactNode }) {
  return (
    <div className="relative mt-5 pl-9">
      {!last && <span className="absolute bottom-[-20px] left-[11px] top-7 w-px bg-slate-200" />}
      <span className={`absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold ${active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{n}</span>
      <p className="mb-2 pt-0.5 text-[13px] font-medium text-slate-900">{title}</p>
      {children}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border-r border-slate-200 px-3.5 py-2.5 last:border-0">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}
