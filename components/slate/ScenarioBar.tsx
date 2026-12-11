"use client";

// ─── Escenarios del plan de rodaje ───────────────────────────────────────────
// Pestañas encima de la tablilla: una por versión del plan. Al pulsar otra se
// guarda la actual y se carga la elegida. Doble clic para renombrar; el menú
// de cada pestaña permite renombrar, duplicar y borrar.

import { SlateModal, ModalPrimary } from "@/components/slate/SlateModal";
import { useEffect, useRef, useState } from "react";
import { Copy, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button, Input, Menu, MenuItem, Segmented } from "@/components/ds";
import { addSlateItem, updateSlateItem, useSlateItems, type DayItem, type SceneItem, type ScheduleItem } from "@/lib/slate/production";
import { createScenario, deleteScenario, planSummary, snapshotPlan, switchScenario } from "@/lib/slate/scenarios";

const MO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return isNaN(d.getTime()) ? "" : `${d.getDate()} ${MO[d.getMonth()]}`; };

export function ScenarioBar({ draftId, days, scenes, busy, setBusy }: {
  draftId: string; days: DayItem[]; scenes: SceneItem[]; busy: boolean; setBusy: (b: boolean) => void;
}) {
  const { items: scenarios, loading } = useSlateItems(draftId, "schedule");
  const [creating, setCreating] = useState<null | { name: string; mode: "copy" | "empty" }>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ScheduleItem | null>(null);
  const live = { days, scenes };

  // Sin escenarios guardados, el plan vivo es "Principal"
  const tabs: (ScheduleItem | { id: "__live"; name: string; active: true })[] =
    scenarios.length ? scenarios : [{ id: "__live", name: "Principal", active: true }];

  const run = async (fn: () => Promise<unknown>, error: string) => {
    setBusy(true);
    try { await fn(); } catch { toast.error(error); } finally { setBusy(false); }
  };
  const open = (id: string) => { if (!busy) void run(() => switchScenario(draftId, live, scenarios, id), "No se ha podido cambiar de escenario"); };
  const create = () => {
    if (!creating) return;
    const name = creating.name.trim() || `Escenario ${scenarios.length + (scenarios.length ? 1 : 2)}`;
    const mode = creating.mode;
    setCreating(null);
    void run(() => createScenario(draftId, live, scenarios, name, mode), "No se ha podido crear el escenario");
  };
  const rename = async (id: string, name: string) => {
    setRenaming(null);
    const n = name.trim();
    if (!n || n === tabs.find((t) => t.id === id)?.name) return;
    if (id === "__live") {
      // Pasar de implícito a guardado con el nuevo nombre
      await run(() => addSlateItem(draftId, "schedule", { name: n, active: true, ...snapshotPlan(days, scenes) }, 0), "No se ha podido renombrar");
      return;
    }
    await updateSlateItem(draftId, id, { name: n }).catch(() => toast.error("No se ha podido renombrar"));
  };

  if (loading) return <div className="mb-5 h-[46px]" />;

  return (
    <>
      <div className="mb-5 flex items-end gap-1 border-b border-slate-200">
        {tabs.map((t) => {
          const sum = t.active ? planSummary(snapshotPlan(days, scenes)) : planSummary(t as ScheduleItem);
          const range = sum.from ? (sum.from === sum.to ? short(sum.from) : `${short(sum.from)} – ${short(sum.to)}`) : "";
          return (
            <div key={t.id} className={`group/tab relative -mb-px flex items-center border-b-2 transition-colors ${t.active ? "border-[#E2762D]" : "border-transparent hover:border-slate-300"}`}>
              {renaming === t.id ? (
                <RenameInput initial={t.name} onDone={(v) => void rename(t.id, v)} />
              ) : (
                <button onClick={() => !t.active && open(t.id)} onDoubleClick={() => setRenaming(t.id)} disabled={busy && !t.active}
                  className={`flex flex-col items-start px-3 pb-2 pt-1 text-left ${t.active ? "" : "cursor-pointer"}`}>
                  <span className={`text-[13px] font-semibold ${t.active ? "text-slate-900" : "text-slate-500 group-hover/tab:text-slate-800"}`}>{t.name}</span>
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {sum.days} {sum.days === 1 ? "día" : "días"}{range ? ` · ${range}` : ""}
                  </span>
                </button>
              )}
              {renaming !== t.id && (
                <Menu align="left" trigger={(toggle, isOpen) => (
                  <button onClick={toggle} aria-label={`Opciones de ${t.name}`}
                    className={`mr-1 rounded p-0.5 text-slate-400 transition-opacity hover:bg-slate-100 hover:text-slate-700 ${isOpen ? "opacity-100" : "opacity-0 group-hover/tab:opacity-100"}`}>
                    <MoreHorizontal size={14} />
                  </button>
                )}>
                  {(close) => (
                    <>
                      <MenuItem onClick={() => { close(); setRenaming(t.id); }}><Pencil size={13} /> Renombrar</MenuItem>
                      {t.active && <MenuItem onClick={() => { close(); setCreating({ name: `${t.name} (copia)`, mode: "copy" }); }}><Copy size={13} /> Duplicar</MenuItem>}
                      {scenarios.length > 1 && t.id !== "__live" && (
                        <MenuItem danger onClick={() => { close(); setRemoving(t as ScheduleItem); }}><Trash2 size={13} /> Borrar</MenuItem>
                      )}
                    </>
                  )}
                </Menu>
              )}
            </div>
          );
        })}
        <button onClick={() => setCreating({ name: "", mode: "copy" })} disabled={busy}
          className="mb-1.5 ml-1 flex items-center gap-1 rounded-md px-2 py-1.5 text-[12px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">
          <Plus size={13} /> Escenario
        </button>
        {busy && <Loader2 size={14} className="mb-3 ml-1 animate-spin text-slate-400" />}
      </div>

      <SlateModal open={!!creating} onClose={() => setCreating(null)} title="Nuevo escenario"
        footer={<>
          <Button variant="ghost" onClick={() => setCreating(null)}>Cancelar</Button>
          <ModalPrimary onClick={create}>Crear</ModalPrimary>
        </>}>
        {creating && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <div>
              <p className="mb-1.5 text-[11.5px] font-medium text-slate-500">Nombre</p>
              <Input autoFocus value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} placeholder="Plan B, Con lluvia, 5 semanas..." />
            </div>
            <div>
              <p className="mb-1.5 text-[11.5px] font-medium text-slate-500">Empezar</p>
              <Segmented value={creating.mode} onChange={(mode) => setCreating({ ...creating, mode })}
                options={[{ value: "copy", label: "Copia del plan actual" }, { value: "empty", label: "Vacío" }]} />
            </div>
            <p className="text-[12px] text-slate-500">
              {scenarios.length ? `El plan actual se guarda en «${scenarios.find((s) => s.active)?.name}».` : "El plan actual se guarda como «Principal»."} Puedes volver a él cuando quieras.
            </p>
          </form>
        )}
      </SlateModal>

      <SlateModal open={!!removing} onClose={() => setRemoving(null)} title="Borrar escenario"
        footer={<>
          <Button variant="ghost" onClick={() => setRemoving(null)}>Cancelar</Button>
          <Button variant="danger" onClick={() => { const r = removing!; setRemoving(null); void run(() => deleteScenario(draftId, live, scenarios, r.id), "No se ha podido borrar el escenario"); }}>Borrar</Button>
        </>}>
        <p className="text-[13px] text-slate-600">
          Se borrará «{removing?.name}» con sus días y su reparto de secuencias. Las secuencias no se borran.
          {removing?.active ? " Se abrirá otro escenario." : ""}
        </p>
      </SlateModal>
    </>
  );
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(initial);
  useEffect(() => { ref.current?.select(); }, []);
  return (
    <input ref={ref} autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)}
      onKeyDown={(e) => { if (e.key === "Enter") onDone(v); if (e.key === "Escape") onDone(initial); }}
      aria-label="Nombre del escenario"
      className="mx-1 mb-2 w-40 rounded-md border border-[#E2762D] px-2 py-1 text-[13px] font-semibold text-slate-900 outline-none" />
  );
}
