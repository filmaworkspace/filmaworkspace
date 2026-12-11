"use client";

// Hoja de desglose de una secuencia, en un panel lateral: encabezado, resumen,
// reparto, elementos por departamento, notas y el texto de la secuencia en el
// guion (si se ha importado) con lo marcado subrayado.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { SCRIPT_FONT, ScriptBlock, sceneMarks } from "@/components/slate/ScriptView";
import { scriptScenes, type ScriptDoc } from "@/lib/slate/script";
import {
  CAST_COLOR, ELEMENT_CATEGORIES, addSceneElement, fmtEighths, removeSceneElement, sceneHeading, updateSlateItem,
  type CharacterItem, type DayItem, type ElementCategory, type LocationItem, type SceneItem,
} from "@/lib/slate/production";

export default function SceneSheet({ draftId, scene, characters, locations, days, script, onClose, onPrev, onNext, onAddCharacter }: {
  draftId: string; scene: SceneItem; characters: CharacterItem[]; locations: LocationItem[]; days: DayItem[];
  script?: ScriptDoc; onClose: () => void; onPrev?: () => void; onNext?: () => void; onAddCharacter: (name: string) => void;
}) {
  const loc = locations.find((l) => l.id === scene.locationId)?.name;
  const day = days.find((d) => d.id === scene.dayId);
  const dayIndex = day ? [...days].sort((a, b) => a.order - b.order).findIndex((d) => d.id === day.id) + 1 : 0;
  const excerpt = useMemo(() => {
    if (!script) return null;
    const sc = scriptScenes(script.elements).find((x) => x.number === scene.number);
    return sc ? script.elements.slice(sc.start + 1, sc.end) : null;
  }, [script, scene.number]);
  const [showScript, setShowScript] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input,textarea,select");
      if (e.key === "Escape") onClose();
      if (typing) return;
      if ((e.key === "ArrowLeft" || e.key === "k") && onPrev) onPrev();
      if ((e.key === "ArrowRight" || e.key === "j") && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const save = (patch: Record<string, unknown>) => updateSlateItem(draftId, scene.id, patch);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/10" onClick={onClose} />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[600px] flex-col border-l border-slate-200 bg-white shadow-2xl" aria-label="Hoja de desglose">
        {/* Cabecera */}
        <div className="flex items-start gap-4 bg-[#121212] px-6 pb-5 pt-5 text-white">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">
              Hoja de desglose
              {dayIndex > 0 && <span className="rounded bg-white/10 px-1.5 py-px font-mono tracking-normal text-[#EE9A5E]">Día {dayIndex}</span>}
            </div>
            <div className="mt-1.5 flex items-baseline gap-3">
              <span className="font-mono text-[26px] font-semibold leading-none text-[#EE9A5E]">{scene.episode ? `${scene.episode}/` : ""}{scene.number}</span>
              <span className="min-w-0 truncate text-[14px] font-semibold uppercase tracking-wide">{sceneHeading(scene, loc)}</span>
            </div>
            <div className="mt-1.5 text-[12px] tabular-nums text-white/55">{fmtEighths(scene.eighths) || "0"} págs.</div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={onPrev} disabled={!onPrev} aria-label="Secuencia anterior" title="Anterior (←)" className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-25"><ChevronLeft size={16} /></button>
            <button onClick={onNext} disabled={!onNext} aria-label="Secuencia siguiente" title="Siguiente (→)" className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-25"><ChevronRight size={16} /></button>
            <button onClick={onClose} aria-label="Cerrar" className="ml-1 rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white"><X size={16} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-10 pt-5">
          <Area label="Resumen" value={scene.summary} onSave={(v) => save({ summary: v })} placeholder="Qué pasa en la secuencia" />

          {/* Reparto */}
          <Box label="Reparto" color={CAST_COLOR}>
            <Chips items={scene.characterIds.map((id) => characters.find((c) => c.id === id)?.name).filter((x): x is string => !!x)}
              color={CAST_COLOR} upper
              onRemove={(name) => { const c = characters.find((x) => x.name === name); if (c) void save({ characterIds: scene.characterIds.filter((i) => i !== c.id) }); }}
              onAdd={onAddCharacter} list="sheet-characters" />
            <datalist id="sheet-characters">{characters.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          </Box>

          <div className="grid grid-cols-2 gap-x-4">
            {ELEMENT_CATEGORIES.map((cat) => (
              <Box key={cat.key} label={cat.label} color={cat.color}>
                <Chips items={scene.elements?.[cat.key] || []} color={cat.color}
                  onRemove={(t) => void removeSceneElement(draftId, scene, cat.key as ElementCategory, t)}
                  onAdd={(t) => void addSceneElement(draftId, scene, cat.key as ElementCategory, t)} />
              </Box>
            ))}
          </div>

          <Area label="Notas" value={scene.notes || ""} onSave={(v) => save({ notes: v })} placeholder="Para producción y departamentos" />

          {/* Guion */}
          {excerpt && (
            <div className="mt-6">
              <button onClick={() => setShowScript((v) => !v)} className="flex w-full items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400 hover:text-slate-700">
                <ChevronDown size={12} className={`transition-transform ${showScript ? "" : "-rotate-90"}`} /> Guion
                <Link href={`/slate/${draftId}/guion`} onClick={(e) => e.stopPropagation()} className="ml-auto font-medium normal-case tracking-normal text-slate-400 hover:text-[#E2762D]">Abrir el guion</Link>
              </button>
              {showScript && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-[#FCFCFB] px-6 py-5 text-[12.5px] leading-[1.5] text-slate-800" style={{ fontFamily: SCRIPT_FONT }}>
                  <ScriptBlock elements={excerpt} marks={sceneMarks(scene, characters)} />
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function Box({ label, color, children }: { label: string; color: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />{label}
      </div>
      {children}
    </div>
  );
}

function Chips({ items, color, onAdd, onRemove, upper, list }: {
  items: string[]; color: string; onAdd: (v: string) => void; onRemove: (v: string) => void; upper?: boolean; list?: string;
}) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <div className="flex min-h-[34px] flex-wrap items-center gap-1 rounded-lg border border-slate-200 px-1.5 py-1 focus-within:border-slate-400">
      {items.map((t) => (
        <span key={t} className="flex items-center gap-1 rounded-md py-0.5 pl-2 pr-1 text-[12px] font-medium" style={{ background: `${color}17`, color }}>
          <span className="text-slate-800">{t}</span>
          <button onClick={() => onRemove(t)} aria-label={`Quitar ${t}`} className="rounded opacity-50 hover:opacity-100"><X size={11} /></button>
        </span>
      ))}
      <input value={v} onChange={(e) => setV(e.target.value)} list={list} placeholder={items.length ? "" : "Añadir"}
        onBlur={add} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        className={`min-w-[80px] flex-1 bg-transparent px-1 py-0.5 text-[12.5px] text-slate-900 outline-none placeholder:text-slate-300 ${upper ? "uppercase placeholder:normal-case" : ""}`} />
    </div>
  );
}

function Area({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="mt-4 block first:mt-0">
      <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</span>
      <textarea value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} placeholder={placeholder} rows={2}
        className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-[13px] text-slate-800 outline-none placeholder:text-slate-300 focus:border-slate-400" />
    </label>
  );
}
