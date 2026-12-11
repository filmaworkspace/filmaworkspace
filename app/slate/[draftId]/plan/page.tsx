"use client";

// ─── Plan de rodaje ──────────────────────────────────────────────────────────
// Tablilla (stripboard): cada secuencia es una tira con su color según
// interior/exterior y día/noche. Se arrastran desde "Sin planificar" a los
// días, y dentro de un día se ordenan soltándolas encima de otra tira. Es
// independiente del presupuesto: mover secuencias no cambia ninguna cifra.

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { CalendarDays, GripVertical, Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, SectionPage } from "@/components/slate/ui";
import { ScheduleExportButton } from "@/components/slate/ScheduleExport";
import { ScenarioBar } from "@/components/slate/ScenarioBar";
import {
  addSlateItem, batchUpdate, fmtEighths, nextOrder, sortScenes, updateSlateItem, useSlateItems,
  type CharacterItem, type LocationItem, type SceneItem,
} from "@/lib/slate/production";

const STRIP: Record<string, { bg: string; band: string }> = {
  "INT-DÍA": { bg: "#FFFFFF", band: "#CBD5E1" },
  "EXT-DÍA": { bg: "#FFF6E8", band: "#F3B562" },
  "INT-NOCHE": { bg: "#ECEFF7", band: "#7C8DB5" },
  "EXT-NOCHE": { bg: "#DFE5F2", band: "#4A5B86" },
  "OTRO": { bg: "#FDEBDD", band: "#E2762D" },
};
const stripColor = (s: SceneItem) => {
  const where = s.setting === "EXT" ? "EXT" : "INT";
  const when = s.time === "DÍA" || s.time === "NOCHE" ? s.time : null;
  return when ? STRIP[`${where}-${when}`] : STRIP.OTRO;
};

const fmtDate = (iso: string) => {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" }).format(d);
};

export default function PlanPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { items: days, loading } = useSlateItems(draftId, "day");
  const { items: scenes } = useSlateItems(draftId, "scene");
  const { items: locations } = useSlateItems(draftId, "location");
  const { items: characters } = useSlateItems(draftId, "character");
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unplanned = useMemo(() => scenes.filter((s) => !s.dayId || !days.some((d) => d.id === s.dayId)).sort(sortScenes), [scenes, days]);
  const ofDay = (dayId: string) => scenes.filter((s) => s.dayId === dayId).sort((a, b) => (a.dayOrder ?? 0) - (b.dayOrder ?? 0));

  /** Coloca la secuencia arrastrada en un día (o en "sin planificar" con null), antes de `beforeId` si se suelta sobre otra tira. */
  const place = async (dayId: string | null, beforeId: string | null) => {
    const id = dragId;
    setDragId(null); setOver(null);
    if (!id || id === beforeId) return;
    if (!dayId) { await updateSlateItem(draftId, id, { dayId: null, dayOrder: null }); return; }
    const list = ofDay(dayId).filter((s) => s.id !== id).map((s) => s.id);
    const at = beforeId ? list.indexOf(beforeId) : -1;
    list.splice(at < 0 ? list.length : at, 0, id);
    await batchUpdate(draftId, list.map((sid, i) => ({ id: sid, patch: sid === id ? { dayId, dayOrder: i } : { dayOrder: i } })))
      .catch(() => toast.error("No se ha podido mover la secuencia"));
  };

  const addDay = async () => {
    const last = days.at(-1);
    let date = "";
    if (last?.date) { const d = new Date(`${last.date}T12:00:00`); d.setDate(d.getDate() + 1); date = d.toISOString().slice(0, 10); }
    await addSlateItem(draftId, "day", { date, notes: "" }, nextOrder(days));
  };
  const removeDay = (dayId: string) => batchUpdate(draftId, ofDay(dayId).map((s) => ({ id: s.id, patch: { dayId: null, dayOrder: null } })), [dayId]);

  const dropZone = (key: string, dayId: string | null) => ({
    onDragOver: (e: React.DragEvent) => { if (dragId) { e.preventDefault(); setOver(key); } },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); void place(dayId, null); },
  });

  const stripProps = { locations, characters, dragId, onDragStart: setDragId, onDragEnd: () => { setDragId(null); setOver(null); } };

  return (
    <SectionPage title="Plan de rodaje" actions={days.length > 0 ? <><ScheduleExportButton draftId={draftId} input={{ days, scenes, characters, locations }} /><AddButton onClick={addDay}>Día</AddButton></> : undefined}>
      {!loading && days.length === 0 && scenes.length === 0 ? (
        <EmptyHint icon={CalendarDays} title="Crea secuencias en el desglose y repártelas en días de rodaje" action={<AddButton onClick={addDay}>Primer día</AddButton>} />
      ) : (
        <>
        <ScenarioBar draftId={draftId} days={days} scenes={scenes} busy={busy} setBusy={setBusy} />
        <div className={`grid grid-cols-[320px_minmax(0,1fr)] items-start gap-8 transition-opacity ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {/* Sin planificar */}
          <div {...dropZone("pool", null)}
            className={`sticky top-6 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl border p-2 transition-colors ${over === "pool" ? "border-[#E2762D] bg-[#E2762D]/[0.04]" : "border-slate-200 bg-[#FAFAF9]"}`}>
            <div className="flex items-baseline justify-between px-1.5 pb-2 pt-1">
              <span className="text-[12px] font-semibold text-slate-900">Sin planificar</span>
              <span className="text-[11px] tabular-nums text-slate-400">{unplanned.length} · {fmtEighths(unplanned.reduce((s, x) => s + (x.eighths || 0), 0)) || "0"} págs.</span>
            </div>
            <div className="space-y-1">
              {unplanned.map((s) => <Strip key={s.id} scene={s} {...stripProps} compact onDropBefore={() => void place(null, null)} />)}
              {unplanned.length === 0 && <p className="px-1.5 py-6 text-center text-[12px] text-slate-400">Todo planificado</p>}
            </div>
          </div>

          {/* Días */}
          <div className="space-y-4">
            {days.map((d, i) => {
              const list = ofDay(d.id);
              const eighths = list.reduce((s, x) => s + (x.eighths || 0), 0);
              return (
                <div key={d.id} {...dropZone(d.id, d.id)}
                  className={`group/day overflow-hidden rounded-xl border transition-colors ${over === d.id ? "border-[#E2762D]" : "border-slate-200"}`}>
                  <div className="flex items-center gap-3 bg-[#121212] px-4 py-2 text-white">
                    <span className="font-mono text-[12px] font-semibold tracking-wider">DÍA {i + 1}</span>
                    <label className="relative flex items-center">
                      <span className="text-[12px] text-white/70">{fmtDate(d.date) || "Sin fecha"}</span>
                      <input type="date" value={d.date} onChange={(e) => updateSlateItem(draftId, d.id, { date: e.target.value })} aria-label={`Fecha del día ${i + 1}`}
                        className="absolute inset-0 cursor-pointer opacity-0" />
                    </label>
                    <input defaultValue={d.callTime || ""} key={`c${d.callTime}`} onBlur={(e) => e.target.value !== (d.callTime || "") && updateSlateItem(draftId, d.id, { callTime: e.target.value })}
                      placeholder="Citación" aria-label={`Citación del día ${i + 1}`}
                      className="w-[72px] rounded bg-transparent px-1.5 py-0.5 text-[12px] text-white/80 outline-none placeholder:text-white/30 hover:bg-white/10 focus:bg-white/10" />
                    <input defaultValue={d.place || ""} key={`p${d.place}`} onBlur={(e) => e.target.value !== (d.place || "") && updateSlateItem(draftId, d.id, { place: e.target.value })}
                      placeholder="Lugar de citación" aria-label={`Lugar del día ${i + 1}`}
                      className="min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 text-[12px] text-white/80 outline-none placeholder:text-white/30 hover:bg-white/10 focus:bg-white/10" />
                    <span className="ml-auto flex-shrink-0 text-[12px] tabular-nums text-white/60">{list.length} sec. · {fmtEighths(eighths) || "0"} págs.</span>
                    <button onClick={() => removeDay(d.id)} aria-label={`Borrar día ${i + 1}`} title="Borrar día"
                      className="rounded-md p-1 text-white/40 opacity-0 transition-opacity hover:bg-white/10 hover:text-white group-hover/day:opacity-100">
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <div className="min-h-[52px] space-y-px bg-slate-100">
                    {list.map((s) => <Strip key={s.id} scene={s} {...stripProps} onDropBefore={() => void place(d.id, s.id)} />)}
                    {list.length === 0 && <p className="bg-white py-4 text-center text-[12px] text-slate-400">Arrastra secuencias aquí</p>}
                  </div>
                </div>
              );
            })}
            <button onClick={addDay} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-3 text-[12px] font-medium text-slate-500 transition-colors hover:border-[#E2762D] hover:text-[#E2762D]">
              <Plus size={13} /> Añadir día
            </button>
          </div>
        </div>
        </>
      )}
    </SectionPage>
  );
}

function Strip({ scene: s, locations, characters, dragId, onDragStart, onDragEnd, onDropBefore, compact }: {
  scene: SceneItem; locations: LocationItem[]; characters: CharacterItem[]; dragId: string | null;
  onDragStart: (id: string) => void; onDragEnd: () => void; onDropBefore: () => void; compact?: boolean;
}) {
  const c = stripColor(s);
  const loc = locations.find((l) => l.id === s.locationId)?.name || "Sin localización";
  const cast = s.characterIds.map((id) => characters.find((x) => x.id === id)?.name).filter(Boolean).join(", ");
  return (
    <div draggable onDragStart={() => onDragStart(s.id)} onDragEnd={onDragEnd}
      onDragOver={(e) => { if (dragId && dragId !== s.id) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropBefore(); }}
      className={`group/strip flex cursor-grab items-center gap-3 border-l-[5px] pr-3 transition-opacity active:cursor-grabbing ${compact ? "rounded-md py-1.5 pl-2" : "py-2 pl-3"} ${dragId === s.id ? "opacity-40" : ""}`}
      style={{ background: c.bg, borderLeftColor: c.band }}>
      <GripVertical size={13} className="flex-shrink-0 text-slate-300 group-hover/strip:text-slate-500" />
      <span className="w-12 flex-shrink-0 font-mono text-[12px] font-semibold text-slate-900">{s.episode ? `${s.episode}/` : ""}{s.number}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-semibold uppercase tracking-wide text-slate-800">{s.setting}. {loc} · {s.time}</p>
        {!compact && (s.summary || cast) && (
          <p className="truncate text-[11.5px] text-slate-500">{[s.summary, cast].filter(Boolean).join("  ·  ")}</p>
        )}
      </div>
      <span className="flex-shrink-0 text-[12px] tabular-nums text-slate-600">{fmtEighths(s.eighths)}</span>
    </div>
  );
}
