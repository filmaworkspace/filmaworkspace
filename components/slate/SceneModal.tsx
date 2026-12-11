"use client";

// ─── Ficha completa de una secuencia ─────────────────────────────────────────
// Se abre desde el desglose y desde las tiras del plan. A la izquierda lo que
// hace falta para rodarla (resumen, reparto con su intérprete, todos los
// departamentos, notas y el texto del guion con lo marcado); a la derecha los
// datos editables, la localización y dónde cae en el plan. ← → para pasar de
// secuencia, Esc para cerrar.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Clock, ExternalLink, MapPin, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { SCRIPT_FONT, ScriptBlock, sceneMarks } from "@/components/slate/ScriptView";
import { scriptScenes, type ScriptDoc } from "@/lib/slate/script";
import { numberCast } from "@/lib/slate/schedule";
import {
  CAST_COLOR, ELEMENT_CATEGORIES, LOCATION_STATUSES, SCENE_SETTINGS, SCENE_TIMES,
  addSceneElement, addSlateItem, fmtEighths, nextOrder, parseEighths, removeSceneElement, sceneCode, sceneHeading,
  sortScenes, stripColor, updateSlateItem,
  type CharacterItem, type DayItem, type ElementCategory, type LocationItem, type LocationStatus, type SceneItem,
} from "@/lib/slate/production";

const STATUS_DOT: Record<LocationStatus, string> = { Buscando: "#CBD5E1", Propuesta: "#EE9A5E", Confirmada: "#E2762D" };
const fmtDay = (iso: string) => {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(d);
};

export default function SceneModal({ draftId, scene, scenes, characters, locations, days, script, episodes, onClose, onPrev, onNext, position }: {
  draftId: string; scene: SceneItem; scenes: SceneItem[]; characters: CharacterItem[]; locations: LocationItem[]; days: DayItem[];
  script?: ScriptDoc; episodes?: string[]; onClose: () => void; onPrev?: () => void; onNext?: () => void; position?: { at: number; of: number };
}) {
  const save = (patch: Record<string, unknown>) => updateSlateItem(draftId, scene.id, patch).catch(() => toast.error("No se ha podido guardar"));
  const loc = locations.find((l) => l.id === scene.locationId);
  const sortedDays = useMemo(() => [...days].sort((a, b) => a.order - b.order), [days]);
  const dayIdx = sortedDays.findIndex((d) => d.id === scene.dayId);
  const day = dayIdx >= 0 ? sortedDays[dayIdx] : null;
  const sameDay = useMemo(() => (day ? scenes.filter((s) => s.dayId === day.id).sort((a, b) => (a.dayOrder ?? 0) - (b.dayOrder ?? 0)) : []), [scenes, day]);
  const sameLoc = useMemo(() => (loc ? scenes.filter((s) => s.locationId === loc.id && s.id !== scene.id).sort(sortScenes) : []), [scenes, loc, scene.id]);
  const castNo = useMemo(() => new Map(numberCast(characters, scenes).map((c) => [c.id, c.number])), [characters, scenes]);
  const cast = scene.characterIds.map((id) => characters.find((c) => c.id === id)).filter((c): c is CharacterItem => !!c)
    .sort((a, b) => (castNo.get(a.id) ?? 99) - (castNo.get(b.id) ?? 99));
  const excerpt = useMemo(() => {
    if (!script) return null;
    const sc = scriptScenes(script.elements).find((x) => x.number === scene.number);
    return sc ? script.elements.slice(sc.start + 1, sc.end) : null;
  }, [script, scene.number]);
  const [showScript, setShowScript] = useState(true);
  const [showEmpty, setShowEmpty] = useState(true);
  const strip = stripColor(scene);
  const filled = ELEMENT_CATEGORIES.filter((c) => scene.elements?.[c.key]?.length).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if ((e.key === "ArrowLeft" || e.key === "k") && onPrev) onPrev();
      if ((e.key === "ArrowRight" || e.key === "j") && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, onPrev, onNext]);

  const setLocation = async (name: string) => {
    const n = name.trim();
    if (!n) return save({ locationId: null });
    if (n.toLowerCase() === (loc?.name || "").toLowerCase()) return;
    const found = locations.find((l) => l.name.trim().toLowerCase() === n.toLowerCase());
    const id = found?.id || await addSlateItem(draftId, "location", { name: n.toUpperCase(), address: "", status: "Buscando", contact: "", notes: "" }, nextOrder(locations));
    await save({ locationId: id });
  };
  const addCharacter = async (name: string) => {
    const n = name.trim();
    if (!n) return;
    const found = characters.find((c) => c.name.trim().toLowerCase() === n.toLowerCase());
    const id = found?.id || await addSlateItem(draftId, "character", { name: n.toUpperCase(), role: "Secundario", actor: "", notes: "" }, nextOrder(characters));
    if (!scene.characterIds.includes(id)) await save({ characterIds: [...scene.characterIds, id] });
  };

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#121212]/45 p-4 backdrop-blur-[3px]"
      style={{ animation: "slateFade 140ms ease-out" }}>
      <div role="dialog" aria-modal="true" aria-label={`Secuencia ${sceneCode(scene)}`}
        className="flex h-[90vh] w-full max-w-[1240px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_90px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/5"
        style={{ animation: "slateRise 180ms cubic-bezier(.2,.8,.2,1)" }}>

        {/* Cabecera */}
        <div className="relative flex flex-shrink-0 items-start gap-5 bg-[#121212] py-4 pl-7 pr-4 text-white">
          <span className="absolute inset-y-0 left-0 w-[6px]" style={{ background: strip.band }} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-4">
              <span className="text-[30px] font-semibold leading-none tabular-nums text-[#EE9A5E]">{sceneCode(scene)}</span>
              <span className="min-w-0 truncate text-[16px] font-semibold uppercase tracking-wide">{sceneHeading(scene, loc?.name)}</span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <Tag>{fmtEighths(scene.eighths) || "0"} págs.</Tag>
              {day ? <Tag accent>Día {dayIdx + 1}{day.date ? ` · ${fmtDay(day.date)}` : ""}</Tag> : <Tag muted>Sin planificar</Tag>}
              {scene.storyDay && <Tag>Día de guion {scene.storyDay}</Tag>}
              {scene.estimate && <Tag><Clock size={11} className="mr-1 inline -translate-y-px" />{scene.estimate}</Tag>}
              <Tag>{cast.length} {cast.length === 1 ? "personaje" : "personajes"}</Tag>
              {filled > 0 && <Tag>{filled} {filled === 1 ? "departamento" : "departamentos"}</Tag>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {position && <span className="mr-2 text-[12px] tabular-nums text-white/45">{position.at} de {position.of}</span>}
            <HeadBtn onClick={onPrev} label="Secuencia anterior (←)"><ChevronLeft size={17} /></HeadBtn>
            <HeadBtn onClick={onNext} label="Secuencia siguiente (→)"><ChevronRight size={17} /></HeadBtn>
            <HeadBtn onClick={onClose} label="Cerrar (Esc)"><X size={17} /></HeadBtn>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px]">
          {/* Principal */}
          <div className="overflow-y-auto px-7 pb-10 pt-6">
            <Area label="Resumen" value={scene.summary} onSave={(v) => save({ summary: v })} placeholder="Qué pasa en la secuencia" rows={2} />

            {/* Reparto */}
            <Section label="Reparto" color={CAST_COLOR} count={cast.length}>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                {cast.map((c) => (
                  <div key={c.id} className="group flex items-center gap-3 border-b border-slate-100 px-3 py-1.5 text-[13px] last:border-b-0">
                    <span className="w-6 text-right tabular-nums text-slate-400">{castNo.get(c.id)}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{c.name}</span>
                    <span className="w-28 text-[12px] text-slate-500">{c.role}</span>
                    <span className={`w-44 truncate text-[12.5px] ${c.actor ? "text-slate-700" : "text-slate-300"}`}>{c.actor || "Sin intérprete"}</span>
                    <button onClick={() => void save({ characterIds: scene.characterIds.filter((i) => i !== c.id) })} aria-label={`Quitar ${c.name}`}
                      className="rounded p-0.5 text-slate-300 opacity-0 hover:bg-slate-100 hover:text-slate-600 group-hover:opacity-100"><X size={13} /></button>
                  </div>
                ))}
                <AddLine placeholder="Añadir personaje" list="scene-modal-characters" upper onAdd={(v) => void addCharacter(v)} />
              </div>
              <datalist id="scene-modal-characters">{characters.filter((c) => !scene.characterIds.includes(c.id)).map((c) => <option key={c.id} value={c.name} />)}</datalist>
            </Section>

            {/* Departamentos */}
            <div className="mt-7 flex items-center gap-3">
              <span className="text-[13px] font-semibold text-slate-900">Departamentos</span>
              <span className="h-px flex-1 bg-slate-100" />
              <button onClick={() => setShowEmpty((v) => !v)} className="text-[12px] text-slate-400 hover:text-slate-700">{showEmpty ? "Ocultar vacíos" : "Mostrar todos"}</button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 xl:grid-cols-3">
              {ELEMENT_CATEGORIES.filter((c) => showEmpty || scene.elements?.[c.key]?.length).map((cat) => {
                const items = scene.elements?.[cat.key] || [];
                return (
                  <div key={cat.key} className={`rounded-lg border px-2.5 pb-2 pt-2 ${items.length ? "border-slate-200 bg-white" : "border-slate-100 bg-[#FCFCFB]"}`}>
                    <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: items.length ? cat.color : "#94A3B8" }}>
                      <span className="h-2 w-2 rounded-[2px]" style={{ background: cat.color, opacity: items.length ? 1 : 0.45 }} />
                      {cat.label}
                      {items.length > 0 && <span className="ml-auto font-normal tabular-nums text-slate-400">{items.length}</span>}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {items.map((t) => (
                        <span key={t} className="group flex items-center gap-1 rounded py-0.5 pl-1.5 pr-1 text-[12px] text-slate-800" style={{ background: `${cat.color}14` }}>
                          {t}
                          <button onClick={() => void removeSceneElement(draftId, scene, cat.key as ElementCategory, t)} aria-label={`Quitar ${t}`} className="text-slate-400 opacity-0 hover:text-slate-700 group-hover:opacity-100"><X size={10} /></button>
                        </span>
                      ))}
                      <InlineAdd onAdd={(v) => void addSceneElement(draftId, scene, cat.key as ElementCategory, v)} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-7"><Area label="Notas para producción" value={scene.notes || ""} onSave={(v) => save({ notes: v })} placeholder="Avisos, riesgos, dudas para los departamentos" rows={3} /></div>

            {excerpt && (
              <div className="mt-7">
                <div className="flex items-center gap-3">
                  <button onClick={() => setShowScript((v) => !v)} className="flex items-center gap-1 text-[13px] font-semibold text-slate-900">
                    <ChevronDown size={14} className={`text-slate-400 transition-transform ${showScript ? "" : "-rotate-90"}`} /> Guion
                  </button>
                  <span className="h-px flex-1 bg-slate-100" />
                  <Link href={`/slate/${draftId}/guion`} className="flex items-center gap-1 text-[12px] text-slate-400 hover:text-[#E2762D]">Abrir el guion <ExternalLink size={11} /></Link>
                </div>
                {showScript && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-[#FCFCFB] px-10 py-6 text-[12.5px] leading-[1.5] text-slate-800" style={{ fontFamily: SCRIPT_FONT }}>
                    <ScriptBlock elements={excerpt} marks={sceneMarks(scene, characters)} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lateral */}
          <aside className="overflow-y-auto border-l border-slate-200 bg-[#FAFAF9] px-5 pb-8 pt-6">
            <SideTitle>Datos</SideTitle>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2.5">
              <Field label="Secuencia"><TextIn value={scene.number} onSave={(v) => v.trim() && save({ number: v.trim() })} /></Field>
              {episodes && episodes.length > 0 ? (
                <Field label="Capítulo">
                  <select value={scene.episode || ""} onChange={(e) => save({ episode: e.target.value })} className={INPUT}>
                    {episodes.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </Field>
              ) : <Field label="Página de guion"><TextIn value={scene.scriptPage || ""} placeholder="—" onSave={(v) => save({ scriptPage: v.trim() })} /></Field>}
              <Field label="Int/Ext">
                <select value={scene.setting} onChange={(e) => save({ setting: e.target.value })} className={INPUT}>{SCENE_SETTINGS.map((x) => <option key={x}>{x}</option>)}</select>
              </Field>
              <Field label="Momento">
                <select value={scene.time} onChange={(e) => save({ time: e.target.value })} className={INPUT}>{SCENE_TIMES.map((x) => <option key={x}>{x}</option>)}</select>
              </Field>
              <Field label="Localización" wide>
                <TextIn value={loc?.name || ""} placeholder="Sin localización" list="scene-modal-locations" upper onSave={(v) => void setLocation(v)} />
                <datalist id="scene-modal-locations">{locations.map((l) => <option key={l.id} value={l.name} />)}</datalist>
              </Field>
              <Field label="Páginas">
                <TextIn value={fmtEighths(scene.eighths)} placeholder="1 3/8" onSave={(v) => { const n = parseEighths(v); if (n === null) toast.error("Escribe las páginas como 1 3/8, 3/8 o 1,5"); else void save({ eighths: n }); }} />
              </Field>
              <Field label="Tiempo estimado"><TextIn value={scene.estimate || ""} placeholder="2:30" onSave={(v) => save({ estimate: v.trim() })} /></Field>
              <Field label="Día de guion"><TextIn value={scene.storyDay || ""} placeholder="D1, N2..." upper onSave={(v) => save({ storyDay: v.trim().toUpperCase() })} /></Field>
              {episodes && episodes.length > 0 && <Field label="Página de guion"><TextIn value={scene.scriptPage || ""} placeholder="—" onSave={(v) => save({ scriptPage: v.trim() })} /></Field>}
            </div>

            <SideTitle className="mt-7">Localización</SideTitle>
            {loc ? (
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[12.5px]">
                <div className="flex items-center gap-2">
                  <MapPin size={13} className="text-slate-400" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{loc.name}</span>
                  <select value={loc.status} onChange={(e) => updateSlateItem(draftId, loc.id, { status: e.target.value })} aria-label="Estado de la localización"
                    className="rounded bg-transparent text-[12px] text-slate-600 outline-none hover:bg-slate-50">
                    {LOCATION_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <span className="h-2 w-2 rounded-full" style={{ background: STATUS_DOT[loc.status] }} />
                </div>
                <dl className="mt-2 space-y-1 text-slate-600">
                  <Row k="Dirección" v={loc.address} />
                  <Row k="Contacto" v={loc.contact} />
                  <Row k="También aquí" v={sameLoc.length ? sameLoc.map(sceneCode).join(", ") : ""} />
                </dl>
                <Link href={`/slate/${draftId}/localizaciones`} className="mt-2 inline-block text-[12px] text-slate-400 hover:text-[#E2762D]">Ver localizaciones</Link>
              </div>
            ) : <p className="text-[12.5px] text-slate-400">Sin localización asignada</p>}

            <SideTitle className="mt-7">Plan de rodaje</SideTitle>
            {day ? (
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[12.5px]">
                <p className="font-semibold text-slate-900">Día {dayIdx + 1}{day.date ? <span className="font-normal text-slate-500"> · {fmtDay(day.date)}</span> : ""}</p>
                <dl className="mt-2 space-y-1 text-slate-600">
                  <Row k="Citación" v={day.callTime || ""} />
                  <Row k="Lugar" v={day.place || ""} />
                  <Row k="Orden" v={`${sameDay.findIndex((s) => s.id === scene.id) + 1}ª de ${sameDay.length}`} />
                  <Row k="Págs. del día" v={fmtEighths(sameDay.reduce((n, s) => n + (s.eighths || 0), 0))} />
                </dl>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {sameDay.map((s) => (
                    <span key={s.id} className={`rounded px-1.5 py-px text-[11.5px] tabular-nums ${s.id === scene.id ? "bg-[#E2762D] text-white" : "bg-slate-100 text-slate-600"}`}>{sceneCode(s)}</span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-slate-400">Sin planificar. <Link href={`/slate/${draftId}/plan`} className="text-slate-500 underline-offset-2 hover:text-[#E2762D] hover:underline">Ir al plan</Link></p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

const INPUT = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[12.5px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15";

function Tag({ children, accent, muted }: { children: React.ReactNode; accent?: boolean; muted?: boolean }) {
  return <span className={`rounded px-1.5 py-0.5 ${accent ? "bg-[#E2762D]/20 text-[#F2B485]" : muted ? "bg-white/5 text-white/40" : "bg-white/10 text-white/75"}`}>{children}</span>;
}
function HeadBtn({ onClick, label, children }: { onClick?: () => void; label: string; children: React.ReactNode }) {
  return <button onClick={onClick} disabled={!onClick} aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-25">{children}</button>;
}
function SideTitle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`mb-2.5 text-[13px] font-semibold text-slate-900 ${className}`}>{children}</p>;
}
function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <label className={`block ${wide ? "col-span-2" : ""}`}><span className="mb-1 block text-[11.5px] text-slate-500">{label}</span>{children}</label>;
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex gap-2"><dt className="w-[84px] flex-shrink-0 whitespace-nowrap text-slate-400">{k}</dt><dd className={`min-w-0 flex-1 ${v ? "text-slate-700" : "text-slate-300"}`}>{v || "—"}</dd></div>;
}
function Section({ label, color, count, children }: { label: string; color: string; count: number; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-slate-900">
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />{label}
        <span className="font-normal tabular-nums text-slate-400">{count}</span>
      </div>
      {children}
    </div>
  );
}
function TextIn({ value, onSave, placeholder, list, upper }: { value: string; onSave: (v: string) => void; placeholder?: string; list?: string; upper?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} list={list}
      onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={`${INPUT} ${upper ? "uppercase placeholder:normal-case" : ""}`} />
  );
}
function AddLine({ placeholder, list, upper, onAdd }: { placeholder: string; list?: string; upper?: boolean; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} list={list}
      onBlur={add} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
      className={`w-full bg-[#FCFCFB] px-3 py-1.5 pl-12 text-[12.5px] text-slate-900 outline-none placeholder:text-slate-400 focus:bg-white ${upper ? "uppercase placeholder:normal-case" : ""}`} />
  );
}
function InlineAdd({ onAdd }: { onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Añadir" aria-label="Añadir elemento"
      onBlur={add} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
      className="min-w-[64px] flex-1 bg-transparent px-1 py-0.5 text-[12px] text-slate-900 outline-none placeholder:text-slate-300" />
  );
}

function Area({ label, value, onSave, placeholder, rows }: { label: string; value: string; onSave: (v: string) => void; placeholder: string; rows: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold text-slate-900">{label}</span>
      <textarea value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} placeholder={placeholder} rows={rows}
        className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-[13px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15" />
    </label>
  );
}
