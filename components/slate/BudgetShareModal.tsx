"use client";

// Enlaces de solo lectura del presupuesto: crear (al día o una versión
// guardada, con o sin líneas, con caducidad), copiar y desactivar.

import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { Check, Copy, ExternalLink, Link2 } from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { Modal, Select } from "@/components/ds";

interface LinkRow {
  id: string; token: string; label: string; mode: "live" | "version"; versionLabel: string | null; showDetail: boolean;
  revoked: boolean; createdByName: string; createdAt: number | null; expiresAt: number | null; opens: number; lastAccessAt: number | null;
}

const date = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
const urlFor = (token: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/presupuesto/${token}`;

async function api(body: Record<string, unknown>) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/slate/budget-share", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "No se ha podido completar");
  return j;
}

export default function BudgetShareModal({ draftId, open, onClose }: { draftId: string; open: boolean; onClose: () => void }) {
  const [links, setLinks] = useState<LinkRow[] | null>(null);
  const [versions, setVersions] = useState<{ id: string; label: string }[]>([]);
  const [mode, setMode] = useState<"live" | "version">("live");
  const [versionId, setVersionId] = useState("");
  const [showDetail, setShowDetail] = useState(true);
  const [days, setDays] = useState("30");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setLinks((await api({ action: "list", draftId })).links); } catch (e) { setError((e as Error).message); setLinks([]); }
  }, [draftId]);

  useEffect(() => {
    if (!open) return;
    setError(""); void load();
    getDocs(query(collection(db, `budgetingDrafts/${draftId}/snapshots`), orderBy("createdAt", "desc"))).then((s) => {
      const v = s.docs.map((d) => ({ id: d.id, label: String(d.data().label || "Versión") }));
      setVersions(v); setVersionId((cur) => cur || v[0]?.id || "");
    }).catch(() => {});
  }, [open, draftId, load]);

  const copy = async (token: string) => {
    await navigator.clipboard.writeText(urlFor(token)).catch(() => {});
    setCopied(token); setTimeout(() => setCopied((c) => (c === token ? null : c)), 1800);
  };

  const create = async () => {
    setBusy(true); setError("");
    try {
      const { token } = await api({ action: "create", draftId, mode, versionId: mode === "version" ? versionId : undefined, showDetail, days: Number(days), label });
      setLabel(""); await load(); await copy(token);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const revoke = async (id: string) => {
    try { await api({ action: "revoke", draftId, id }); await load(); } catch (e) { setError((e as Error).message); }
  };

  const active = (links || []).filter((l) => !l.revoked && (!l.expiresAt || l.expiresAt > Date.now()));
  const inactive = (links || []).filter((l) => !active.includes(l));

  return (
    <Modal open={open} onClose={onClose} title="Enlace de solo lectura" width="max-w-xl">
      <div className="space-y-6">
        <section className="space-y-3">
          <p className="text-[13px] leading-relaxed text-slate-500">Quien tenga el enlace ve el presupuesto sin cuenta y sin poder cambiar nada. Útil para coproductores, financiadores o la distribuidora.</p>
          <div className="grid grid-cols-2 gap-2">
            {([["live", "Siempre al día", "Ve los cambios según los haces"], ["version", "Una versión guardada", "Una foto fija, no cambia"]] as const).map(([v, t, d]) => (
              <button key={v} onClick={() => setMode(v)} disabled={v === "version" && versions.length === 0}
                className={`rounded-lg border px-3 py-2.5 text-left transition-colors disabled:opacity-40 ${mode === v ? "border-[#E2762D] bg-[#E2762D]/[0.06]" : "border-slate-200 hover:border-slate-300"}`}>
                <div className="text-[13px] font-medium text-slate-900">{t}</div>
                <div className="text-[11.5px] text-slate-500">{v === "version" && versions.length === 0 ? "Aún no hay versiones guardadas" : d}</div>
              </button>
            ))}
          </div>
          {mode === "version" && versions.length > 0 && (
            <Select value={versionId} onChange={(e) => setVersionId(e.target.value)}>
              {versions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </Select>
          )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex items-center gap-2 text-[13px] text-slate-700">
              <input type="checkbox" checked={showDetail} onChange={(e) => setShowDetail(e.target.checked)} className="accent-[#E2762D]" />
              Dejar ver las líneas
            </label>
            <div className="flex items-center gap-2 text-[13px] text-slate-700">
              Caduca
              <div className="w-36">
                <Select value={days} onChange={(e) => setDays(e.target.value)}>
                  <option value="7">En 7 días</option>
                  <option value="30">En 30 días</option>
                  <option value="90">En 90 días</option>
                  <option value="0">Nunca</option>
                </Select>
              </div>
            </div>
          </div>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nota para quien lo abre (opcional)" maxLength={80}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] focus:border-slate-400 focus:outline-none" />
          <button onClick={create} disabled={busy || (mode === "version" && !versionId)}
            className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-2 text-[13px] font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-50">
            <Link2 size={14} /> {busy ? "Creando…" : "Crear y copiar enlace"}
          </button>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </section>

        {links && links.length > 0 && (
          <section>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Enlaces</h4>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {[...active, ...inactive].map((l) => {
                const on = active.includes(l);
                return (
                  <div key={l.id} className={`flex items-center gap-3 px-3 py-2.5 ${on ? "" : "opacity-50"}`}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-slate-900">
                        {l.mode === "version" ? `Versión “${l.versionLabel}”` : "Siempre al día"}{l.showDetail ? "" : " · sin líneas"}{l.label ? ` · ${l.label}` : ""}
                      </div>
                      <div className="text-[11.5px] text-slate-500">
                        {l.createdByName && `${l.createdByName} · `}{l.createdAt ? date(l.createdAt) : ""}
                        {" · "}{l.opens} {l.opens === 1 ? "apertura" : "aperturas"}
                        {l.revoked ? " · desactivado" : l.expiresAt ? ` · ${l.expiresAt < Date.now() ? "caducó" : "caduca"} el ${date(l.expiresAt)}` : ""}
                      </div>
                    </div>
                    {on && <>
                      <button onClick={() => copy(l.token)} title="Copiar enlace" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                        {copied === l.token ? <Check size={14} className="text-[#6BA319]" /> : <Copy size={14} />}
                      </button>
                      <a href={urlFor(l.token)} target="_blank" rel="noopener noreferrer" title="Abrir" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ExternalLink size={14} /></a>
                      <button onClick={() => revoke(l.id)} className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600">Desactivar</button>
                    </>}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
