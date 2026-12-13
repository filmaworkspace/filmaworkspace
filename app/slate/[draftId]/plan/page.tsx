"use client";

// ─── Plan de rodaje ──────────────────────────────────────────────────────────
// Tablilla (stripboard): cada secuencia es una tira con su color según
// interior/exterior y día/noche. Se arrastran desde "Sin planificar" a los
// días, y dentro de un día se ordenan soltándolas encima de otra tira. Es
// independiente del presupuesto: mover secuencias no cambia ninguna cifra.

import { useMemo, useState } from "react";
import { numberCast } from "@/lib/slate/schedule";
import { useParams } from "next/navigation";
import { AlertTriangle, CalendarDays, GripVertical, Plus, SlidersHorizontal, Sun, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, PlanTabs, SectionPage } from "@/components/slate/ui";
import { ScheduleExportButton } from "@/components/slate/ScheduleExport";
import { ScenarioBar } from "@/components/slate/ScenarioBar";
import SceneModal from "@/components/slate/SceneModal";
import PlanSettingsModal from "@/components/slate/PlanSettingsModal";
import { dayCoords, planWarnings, type PlanWarning } from "@/lib/slate/planCheck";
import { fmtClock, sunTimes } from "@/lib/slate/sun";
import {
  ELEMENT_CATEGORIES, addSlateItem, usePlanSettings, batchUpdate, episodeCodes, fmtEighths, sceneCode, stripColor, useDraftSlate, useScripts, nextOrder, sortScenes, updateSlateItem, useSlateItems,
  type CharacterItem, type LocationItem, type SceneItem,
} from "@/lib/slate/production";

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
  const [openId, setOpenId] = useState<string | null>(null);
  const { scripts } = useScripts(draftId);
  const episodes = episodeCodes(useDraftSlate(draftId));
  const castNo = useMemo(() => new Map(numberCast(characters, scenes).map((c) => [c.id, c.number])), [characters, scenes]);
  const { settings, save: saveSettings } = usePlanSettings(draftId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [allWarnings, setAllWarnings] = useState(false);
  const warnings = useMemo(() => planWarnings({ days, scenes, characters, locations }, settings), [days, scenes, characters, locations, settings]);
  const warnByDay = useMemo(() => {
    const m = new Map<string, PlanWarning[]>();
    for (const w of warnings) m.set(w.dayId, [...(m.get(w.dayId) || []), w]);
    return m;
  }, [warnings]);
  const warnScenes = useMemo(() => new Set(warnings.flatMap((w) => w.sceneIds)), [warnings]);
  const dayNumber = useMemo(() => new Map([...days].sort((a, b) => a.order - b.order).map((d, i) => [d.id, i + 1])), [days]);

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

  const ordered = useMemo(() => [...days.flatMap((d) => ofDay(d.id)), ...unplanned], [days, scenes, unplanned]); // eslint-disable-line react-hooks/exhaustive-deps
  const openAt = ordered.findIndex((x) => x.id === openId);
  const openScene = openAt >= 0 ? ordered[openAt] : null;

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

  const stripProps = { locations, castNo, dragId, warnScenes, onOpen: setOpenId, onDragStart: setDragId, onDragEnd: () => { setDragId(null); setOver(null); } };

  return (
    <SectionPage title="Plan de rodaje" tabs={<PlanTabs draftId={draftId} active="plan" />} actions={days.length > 0 || scenes.length > 0 ? <><button onClick={() => setSettingsOpen(true)} title="Ajustes del plan" aria-label="Ajustes del plan"
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"><SlidersHorizontal size={14} /></button>{days.length > 0 && <ScheduleExportButton draftId={draftId} input={{ days, scenes, characters, locations }} />}<AddButton onClick={addDay}>Día</AddButton></> : undefined}>
      {!loading && days.length === 0 && scenes.length === 0 ? (
        <EmptyHint icon={CalendarDays} title="Crea secuencias en el desglose y repártelas en días de rodaje" action={<AddButton onClick={addDay}>Primer día</AddButton>} />
      ) : (
        <>
        <ScenarioBar draftId={draftId} days={days} scenes={scenes} busy={busy} setBusy={setBusy} />
        {warnings.length > 0 && (
          <div className="mb-5 overflow-hidden rounded-lg border border-[#F3D3BC] bg-[#FFF8F3]">
            <ul className="divide-y divide-[#F3D3BC]/70">
              {(allWarnings ? warnings : warnings.slice(0, 3)).map((w, i) => (
                <li key={i} className="flex items-center gap-2.5 px-3 py-1.5 text-[12.5px] text-slate-700">
                  <AlertTriangle size={13} className="flex-shrink-0 text-[#C2410C]" />
                  <span className="w-12 flex-shrink-0 font-semibold text-slate-900">Día {dayNumber.get(w.dayId)}</span>
                  <span className="min-w-0 flex-1">{w.text}</span>
                </li>
              ))}
            </ul>
            {warnings.length > 3 && (
              <button onClick={() => setAllWarnings((v) => !v)} className="w-full border-t border-[#F3D3BC]/70 px-3 py-1.5 text-left text-[12px] font-medium text-[#8A3C17] hover:bg-[#FDEFE4]">
                {allWarnings ? "Ver menos" : `Ver los ${warnings.length} avisos`}
              </button>
            )}
          </div>
        )}
        <div className={`grid grid-cols-[300px_minmax(0,1fr)] items-start gap-6 transition-opacity ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {/* Sin planificar */}
          <div {...dropZone("pool", null)}
            className={`sticky top-6 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl border p-2 transition-colors ${over === "pool" ? "border-[#E2762D] bg-[#E2762D]/[0.04]" : "border-slate-200 bg-[#FAFAF9]"}`}>
            <div className="flex items-baseline justify-between px-1.5 pb-2 pt-1">
              <span className="text-[12px] font-semibold text-slate-900">Sin planificar</span>
              <span className="text-[11px] tabular-nums text-slate-400">{unplanned.length} · {fmtEighths(unplanned.reduce((s, x) => s + (x.eighths || 0), 0)) || "0"} págs.</span>
            </div>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-md border border-slate-200">
              {unplanned.map((s) => <Strip key={s.id} scene={s} {...stripProps} compact onDropBefore={() => void place(null, null)} />)}
              {unplanned.length === 0 && <p className="bg-white px-1.5 py-6 text-center text-[12px] text-slate-400">Todo planificado</p>}
            </div>
          </div>

          {/* Días: una sola tablilla, cada día separado por su franja oscura */}
          <div className="space-y-3">
            {days.length > 0 && <div className="overflow-hidden rounded-lg border border-slate-300">
            {days.map((d, i) => {
              const list = ofDay(d.id);
              const eighths = list.reduce((s, x) => s + (x.eighths || 0), 0);
              const coords = d.date ? dayCoords(list, locations, settings) : null;
              const sun = coords ? sunTimes(d.date, coords) : null;
              const dw = warnByDay.get(d.id) || [];
              return (
                <div key={d.id} {...dropZone(d.id, d.id)} className={`group/day ${i ? "border-t-[3px] border-[#121212]" : ""} ${over === d.id ? "outline outline-2 -outline-offset-2 outline-[#E2762D]" : ""}`}>
                  <div className="flex h-8 items-center gap-3 bg-[#121212] px-3 text-[12px] text-white">
                    <span className="font-semibold">Día {i + 1}</span>
                    <label className="relative flex items-center">
                      <span className="text-white/70">{fmtDate(d.date) || "Sin fecha"}</span>
                      <input type="date" value={d.date} onChange={(e) => updateSlateItem(draftId, d.id, { date: e.target.value })} aria-label={`Fecha del día ${i + 1}`}
                        className="absolute inset-0 cursor-pointer opacity-0" />
                    </label>
                    <input defaultValue={d.callTime || ""} key={`c${d.callTime}`} onBlur={(e) => e.target.value !== (d.callTime || "") && updateSlateItem(draftId, d.id, { callTime: e.target.value })}
                      placeholder="Citación" aria-label={`Citación del día ${i + 1}`}
                      className="w-[68px] rounded bg-transparent px-1.5 py-0.5 text-white/80 outline-none placeholder:text-white/30 hover:bg-white/10 focus:bg-white/10" />
                    <input defaultValue={d.wrapTime || ""} key={`w${d.wrapTime}`} onBlur={(e) => e.target.value !== (d.wrapTime || "") && updateSlateItem(draftId, d.id, { wrapTime: e.target.value })}
                      placeholder="Fin" aria-label={`Fin de jornada del día ${i + 1}`} title="Fin de jornada previsto"
                      className="w-[52px] rounded bg-transparent px-1.5 py-0.5 text-white/80 outline-none placeholder:text-white/30 hover:bg-white/10 focus:bg-white/10" />
                    <input defaultValue={d.place || ""} key={`p${d.place}`} onBlur={(e) => e.target.value !== (d.place || "") && updateSlateItem(draftId, d.id, { place: e.target.value })}
                      placeholder="Lugar de citación" aria-label={`Lugar del día ${i + 1}`}
                      className="min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 text-white/80 outline-none placeholder:text-white/30 hover:bg-white/10 focus:bg-white/10" />
                    {sun?.sunrise && (
                      <span className="ml-auto flex flex-shrink-0 items-center gap-1 tabular-nums text-white/50" title={`Luz: primera luz ${fmtClock(sun.dawn, settings.timeZone)}, salida ${fmtClock(sun.sunrise, settings.timeZone)}, puesta ${fmtClock(sun.sunset, settings.timeZone)}, oscuro ${fmtClock(sun.dusk, settings.timeZone)}`}>
                        <Sun size={11} className="text-[#EE9A5E]" />{fmtClock(sun.sunrise, settings.timeZone)}–{fmtClock(sun.sunset, settings.timeZone)}
                      </span>
                    )}
                    {dw.length > 0 && (
                      <span className={`${sun?.sunrise ? "" : "ml-auto"} flex flex-shrink-0 items-center gap-1 rounded bg-[#C2410C] px-1.5 py-px text-[11px] font-semibold`} title={dw.map((w) => w.text).join("\n")}>
                        <AlertTriangle size={10} />{dw.length}
                      </span>
                    )}
                    <span className={`${sun?.sunrise || dw.length ? "" : "ml-auto"} flex-shrink-0 tabular-nums text-white/60`}>{list.length} sec. · {fmtEighths(eighths) || "0"} págs.</span>
                    <button onClick={() => removeDay(d.id)} aria-label={`Borrar día ${i + 1}`} title="Borrar día"
                      className="rounded p-1 text-white/40 opacity-0 transition-opacity hover:bg-white/10 hover:text-white group-hover/day:opacity-100">
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {list.map((s) => <Strip key={s.id} scene={s} {...stripProps} onDropBefore={() => void place(d.id, s.id)} />)}
                    {list.length === 0 && <p className="bg-white py-2.5 text-center text-[12px] text-slate-400">Arrastra secuencias aquí</p>}
                  </div>
                </div>
              );
            })}
            </div>}
            <button onClick={addDay} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-2 text-[12px] font-medium text-slate-500 transition-colors hover:border-[#E2762D] hover:text-[#E2762D]">
              <Plus size={13} /> Añadir día
            </button>
          </div>
        </div>
        </>
      )}
      {openScene && (
        <SceneModal draftId={draftId} scene={openScene} scenes={scenes} characters={characters} locations={locations} days={days}
          script={scripts[openScene.episode || "main"]} episodes={episodes.length ? episodes.map((e) => e.code) : undefined}
          position={{ at: openAt + 1, of: ordered.length }}
          onClose={() => setOpenId(null)}
          onPrev={openAt > 0 ? () => setOpenId(ordered[openAt - 1].id) : undefined}
          onNext={openAt < ordered.length - 1 ? () => setOpenId(ordered[openAt + 1].id) : undefined} />
      )}
      <PlanSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onSave={saveSettings} />
    </SectionPage>
  );
}

function Strip({ scene: s, locations, castNo, dragId, warnScenes, onOpen, onDragStart, onDragEnd, onDropBefore, compact }: {
  scene: SceneItem; locations: LocationItem[]; castNo: Map<string, number>; dragId: string | null; warnScenes: Set<string>; onOpen: (id: string) => void;
  onDragStart: (id: string) => void; onDragEnd: () => void; onDropBefore: () => void; compact?: boolean;
}) {
  const c = stripColor(s);
  const loc = locations.find((l) => l.id === s.locationId)?.name || "Sin localización";
  const cast = s.characterIds.map((id) => castNo.get(id)).filter((n): n is number => !!n).sort((a, b) => a - b);
  const cats = ELEMENT_CATEGORIES.filter((k) => s.elements?.[k.key]?.length);
  return (
    <div draggable onDragStart={() => onDragStart(s.id)} onDragEnd={onDragEnd} onClick={() => onOpen(s.id)}
      onDragOver={(e) => { if (dragId && dragId !== s.id) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropBefore(); }}
      title="Abrir secuencia"
      className={`group/strip flex cursor-pointer items-center gap-2.5 border-l-[5px] py-1 pl-1.5 pr-3 text-[12px] transition-[opacity,filter] hover:brightness-[0.97] ${dragId === s.id ? "opacity-40" : ""}`}
      style={{ background: c.bg, borderLeftColor: c.band }}>
      <GripVertical size={12} className="flex-shrink-0 cursor-grab text-slate-300 group-hover/strip:text-slate-500" />
      <span className="flex w-11 flex-shrink-0 items-center gap-1 font-semibold tabular-nums text-slate-900">
        {sceneCode(s)}
        {warnScenes.has(s.id) && <span className="h-1.5 w-1.5 rounded-full bg-[#C2410C]" title="Tiene un aviso en el plan" />}
      </span>
      <span className={`${compact ? "min-w-0 flex-1" : "w-[30%] flex-shrink-0"} truncate font-medium text-slate-800`}>{s.setting}. {loc} · {s.time}</span>
      {!compact && <span className="min-w-0 flex-1 truncate text-slate-500">{s.summary}</span>}
      {!compact && cats.length > 0 && (
        <span className="flex flex-shrink-0 gap-0.5" title={cats.map((k) => k.label).join(", ")}>
          {cats.slice(0, 8).map((k) => <span key={k.key} className="h-2 w-2 rounded-[2px]" style={{ background: k.color }} />)}
        </span>
      )}
      {!compact && <span className="w-24 flex-shrink-0 truncate text-right tabular-nums text-slate-600" title="Reparto">{cast.join(", ")}</span>}
      <span className="w-10 flex-shrink-0 text-right tabular-nums text-slate-700">{fmtEighths(s.eighths)}</span>
    </div>
  );
}
