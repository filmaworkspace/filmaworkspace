"use client";

// ─── Revisar y aplicar cambios (carril seguro) ───────────────────────────────
// Toda escritura del admin nuevo pasa por esta ventana:
//   1. Simula en el servidor y enseña qué cambia, documento a documento.
//   2. Pide el motivo (lo verá el equipo del proyecto) y la contraseña.
//   3. Si toca dinero cerrado (facturas pagadas, POs cerradas, pagos), pide
//      además escribir CONFIRMAR: la doble confirmación.

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { Badge, Button, Field, Input, Modal, Spinner, Textarea } from "@/components/ds";
import { confirmPassword } from "@/lib/admin/reauth";
import { auth } from "@/lib/firebase";
import { DOUBLE_CONFIRM_PHRASE, preview as show, type FieldDiff } from "@/lib/admin/changes";

export interface PreviewItem {
  path: string;
  kind: "set" | "merge" | "delete";
  exists: boolean;
  diff: FieldDiff[];
  closedMoney: string | null;
  noop: boolean;
}

export interface Simulation {
  previews: PreviewItem[];
  needsDoubleConfirm: string[];
  /** Avisos propios del flujo (importación, plantilla…). */
  warnings?: string[];
  /** Resumen propio del flujo, encima de la lista. */
  summary?: React.ReactNode;
}

export function kindLabel(p: PreviewItem): { label: string; tone: "success" | "info" | "danger" | "neutral" } {
  if (p.noop) return { label: "Sin cambios", tone: "neutral" };
  if (p.kind === "delete") return { label: "Se borra", tone: "danger" };
  if (!p.exists) return { label: "Nuevo", tone: "success" };
  return { label: "Cambia", tone: "info" };
}

/** Lista de documentos con sus campos antes → después. */
export function DiffList({ previews, max = 200, labelFor }: { previews: PreviewItem[]; max?: number; labelFor?: (path: string) => string }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const real = previews.filter((p) => !p.noop);
  const shown = real.slice(0, max);
  if (!real.length) return <p className="text-[13px] text-slate-500">No hay nada que cambiar: todo está ya así.</p>;
  return (
    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {shown.map((p) => {
        const k = kindLabel(p);
        const isOpen = open.has(p.path) || real.length <= 3;
        return (
          <div key={p.path} className="px-3 py-2">
            <button
              type="button"
              className="flex w-full items-center gap-2 text-left"
              onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(p.path)) n.delete(p.path); else n.add(p.path); return n; })}
            >
              {isOpen ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />}
              <Badge tone={k.tone}>{k.label}</Badge>
              {p.closedMoney && <Badge tone="danger">{p.closedMoney}</Badge>}
              <span className="truncate font-mono text-[11.5px] text-slate-600">{labelFor ? labelFor(p.path) : p.path}</span>
              <span className="ml-auto flex-shrink-0 text-[11px] text-slate-400">{p.kind === "delete" ? "" : `${p.diff.length} campos`}</span>
            </button>
            {isOpen && p.kind !== "delete" && (
              <table className="mt-1.5 w-full text-[12px]">
                <tbody>
                  {p.diff.slice(0, 40).map((d) => (
                    <tr key={d.field} className="align-top">
                      <td className="w-40 py-0.5 pr-2 font-mono text-[11px] text-slate-500">{d.field}</td>
                      <td className="py-0.5 pr-2 text-red-700 line-through decoration-red-300">{p.exists ? show(d.before) : ""}</td>
                      <td className="py-0.5 text-emerald-700">{show(d.after)}</td>
                    </tr>
                  ))}
                  {p.diff.length > 40 && <tr><td colSpan={3} className="py-0.5 text-slate-400">y {p.diff.length - 40} campos más</td></tr>}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      {real.length > shown.length && <p className="px-3 py-2 text-xs text-slate-400">y {real.length - shown.length} documentos más</p>}
    </div>
  );
}

export function ChangeReview({
  open, onClose, title, simulate, apply, onDone, confirmLabel = "Aplicar cambios", labelFor, reasonPlaceholder,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Pide al servidor la simulación (dryRun). */
  simulate: () => Promise<Simulation>;
  /** Aplica de verdad. La contraseña ya está confirmada cuando se llama. */
  apply: (p: { reason: string; confirmPhrase?: string }) => Promise<unknown>;
  onDone?: (result: unknown) => void;
  confirmLabel?: string;
  labelFor?: (path: string) => string;
  reasonPlaceholder?: string;
}) {
  const [sim, setSim] = useState<Simulation | null>(null);
  const [simError, setSimError] = useState("");
  const [reason, setReason] = useState("");
  const [pw, setPw] = useState("");
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSim(null); setSimError(""); setReason(""); setPw(""); setPhrase(""); setError(""); setBusy(false);
    let alive = true;
    simulate().then((s) => alive && setSim(s)).catch((e) => alive && setSimError((e as Error).message || "No se pudo simular"));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const real = useMemo(() => sim?.previews.filter((p) => !p.noop) || [], [sim]);
  const needsDouble = (sim?.needsDoubleConfirm.length || 0) > 0;
  const counts = useMemo(() => ({
    created: real.filter((p) => !p.exists && p.kind !== "delete").length,
    changed: real.filter((p) => p.exists && p.kind !== "delete").length,
    deleted: real.filter((p) => p.kind === "delete").length,
  }), [real]);
  const ready = !!sim && real.length > 0 && reason.trim().length >= 3 && pw.trim() && (!needsDouble || phrase.trim().toUpperCase() === DOUBLE_CONFIRM_PHRASE);

  const run = async () => {
    setBusy(true); setError("");
    try {
      await confirmPassword(pw);
      const res = await apply({ reason: reason.trim(), confirmPhrase: needsDouble ? phrase.trim() : undefined });
      onDone?.(res);
      onClose();
    } catch (e) {
      setError((e as Error).message || "No se pudo aplicar");
    } finally { setBusy(false); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width="max-w-3xl"
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant={needsDouble || counts.deleted ? "danger" : "primary"} onClick={run} disabled={!ready || busy} loading={busy}>{confirmLabel}</Button>
      </>}
    >
      <div className="flex flex-col gap-4">
        {!sim && !simError && <div className="flex items-center gap-2 text-[13px] text-slate-500"><Spinner /> Simulando…</div>}
        {simError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{simError}</p>}
        {sim && (
          <>
            {sim.summary}
            <div className="flex flex-wrap gap-2 text-[12px] text-slate-600">
              <Badge tone="success">{counts.created} nuevos</Badge>
              <Badge tone="info">{counts.changed} cambian</Badge>
              <Badge tone={counts.deleted ? "danger" : "neutral"}>{counts.deleted} se borran (a la papelera)</Badge>
            </div>
            {!!sim.warnings?.length && (
              <ul className="space-y-1 rounded-md border border-amber-200 bg-[#FFFBEB] px-3 py-2 text-xs text-amber-900">
                {sim.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}
                {sim.warnings.length > 30 && <li>y {sim.warnings.length - 30} avisos más</li>}
              </ul>
            )}
            <div className="max-h-[38vh] overflow-y-auto"><DiffList previews={sim.previews} labelFor={labelFor} /></div>
            {real.length > 0 && (
              <>
                <Field label="Motivo" hint="Queda en la auditoría y lo verá el equipo del proyecto.">
                  <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={reasonPlaceholder || "Por qué se hace este cambio"} />
                </Field>
                {needsDouble && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800">
                    <p className="flex items-center gap-1.5 font-medium"><AlertTriangle size={14} /> Dinero cerrado: {sim.needsDoubleConfirm.length} documento{sim.needsDoubleConfirm.length === 1 ? "" : "s"}</p>
                    <p className="mt-1 text-xs">Facturas pagadas, POs cerradas o pagos. Para seguir, escribe <b>{DOUBLE_CONFIRM_PHRASE}</b>.</p>
                    <Input className="mt-2 max-w-[220px]" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder={DOUBLE_CONFIRM_PHRASE} />
                  </div>
                )}
                <Field label="Contraseña" hint={auth.currentUser?.email ? `Confirma que eres ${auth.currentUser.email}` : undefined}>
                  <Input type="password" value={pw} onChange={(e) => { setPw(e.target.value); setError(""); }} autoComplete="current-password" />
                </Field>
              </>
            )}
            {error && <p className="text-xs text-red-700">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
