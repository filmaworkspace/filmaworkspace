"use client";

// ─── Guion ───────────────────────────────────────────────────────────────────
// Se importa el guion (Fountain, Final Draft, PDF o texto) y se lee aquí en
// formato estándar, con un índice de secuencias al lado. Seleccionando texto
// se marca como elemento del desglose (atrezo, vestuario, reparto...) de esa
// secuencia, y "Generar desglose" crea o actualiza secuencias, localizaciones
// y personajes a partir del guion.

import { SlateModal, ModalPrimary } from "@/components/slate/SlateModal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, FileText, RefreshCw, Search, Sparkles, Upload, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ds";
import { AddButton, SectionPage } from "@/components/slate/ui";
import { SCRIPT_FONT, ScriptBlock, highlight, sceneMarks } from "@/components/slate/ScriptView";
import { SLATE_ACCENT } from "@/lib/slate";
import { scriptScenes, type ScriptDoc, type ScriptScene } from "@/lib/slate/script";
import { SCRIPT_ACCEPT, readScriptFile } from "@/lib/slate/scriptImport";
import {
  CAST_COLOR, ELEMENT_CATEGORIES, addSceneElement, addSlateItem, applyBreakdown, episodeCodes, fmtEighths, nextOrder, planBreakdown,
  saveScript, updateSlateItem, useDraftSlate, useScripts, useSlateItems, type ElementCategory, type SceneItem,
} from "@/lib/slate/production";

interface Tagging { text: string; sceneIndex: number; x: number; y: number }

export default function GuionPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const info = useDraftSlate(draftId);
  const episodes = episodeCodes(info);
  const series = episodes.length > 0;
  const [episode, setEpisode] = useState<string>("");
  useEffect(() => { if (series && !episode) setEpisode(episodes[0].code); }, [series, episode, episodes]);
  const key = series ? episode || episodes[0]?.code || "main" : "main";

  const { scripts, loading } = useScripts(draftId);
  const script: ScriptDoc | undefined = scripts[key];
  const { items: scenes } = useSlateItems(draftId, "scene");
  const { items: characters } = useSlateItems(draftId, "character");
  const { items: locations } = useSlateItems(draftId, "location");

  const sceneList = useMemo(() => (script ? scriptScenes(script.elements) : []), [script]);
  const linked = useCallback((sc: ScriptScene) => scenes.find((x) => x.number === sc.number && (x.episode || "") === (series ? key : "")), [scenes, series, key]);

  const [importing, setImporting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const doc = await readScriptFile(file);
      if (!doc.elements.some((e) => e.t === "heading")) { toast.error("No se han encontrado secuencias en el archivo"); return; }
      await saveScript(draftId, key, doc);
      toast.success("Guion importado");
    } catch {
      toast.error("No se ha podido leer el guion");
    } finally {
      setImporting(false);
    }
  };

  // ── Búsqueda e índice ──
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const matches = useMemo(() => {
    if (q.length < 2 || !script) return null;
    return new Set(sceneList.filter((sc) => script.elements.slice(sc.start, sc.end).some((e) => e.x.toLowerCase().includes(q))).map((sc) => sc.index));
  }, [q, script, sceneList]);
  const [active, setActive] = useState(0);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = sheetRef.current;
    if (!root) return;
    const obs = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.scene));
      if (vis.length) setActive(Math.min(...vis));
    }, { rootMargin: "-80px 0px -70% 0px" });
    root.querySelectorAll("[data-scene-head]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sceneList]);
  const goTo = (i: number) => document.getElementById(`sc-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  // ── Marcar elementos seleccionando texto ──
  const [tag, setTag] = useState<Tagging | null>(null);
  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+/g, " ").trim() || "";
    if (!sel || !text || text.length > 60 || sel.rangeCount === 0) { setTag(null); return; }
    const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    const host = node?.closest("[data-scene]") as HTMLElement | null;
    if (!host) { setTag(null); return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    setTag({ text, sceneIndex: Number(host.dataset.scene), x: r.left + r.width / 2, y: r.bottom + 8 });
  };
  useEffect(() => {
    if (!tag) return;
    const close = () => setTag(null);
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [tag]);

  /** Secuencia del desglose para una del guion; si no existe, se crea con su localización y personajes. */
  const ensureScene = async (sc: ScriptScene): Promise<SceneItem | null> => {
    const found = linked(sc);
    if (found) return found;
    const existing = { scenes, characters, locations };
    const plan = planBreakdown([sc], existing, series ? key : undefined);
    const ids = await applyBreakdown(draftId, plan, existing, series ? key : undefined);
    const id = ids.get(sc.number);
    return id ? ({ id, kind: "scene", order: 0, number: sc.number, setting: sc.setting, locationId: null, time: sc.time, eighths: sc.eighths, summary: sc.summary, characterIds: [], dayId: null } as SceneItem) : null;
  };

  const applyTag = async (cat: ElementCategory | "cast") => {
    if (!tag) return;
    const sc = sceneList[tag.sceneIndex];
    const t = tag;
    setTag(null);
    window.getSelection()?.removeAllRanges();
    try {
      const scene = await ensureScene(sc);
      if (!scene) return;
      if (cat === "cast") {
        const name = t.text.toUpperCase();
        const found = characters.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
        const id = found?.id || await addSlateItem(draftId, "character", { name, role: "Secundario", actor: "", notes: "" }, nextOrder(characters));
        if (!scene.characterIds.includes(id)) await updateSlateItem(draftId, scene.id, { characterIds: [...scene.characterIds, id] });
      } else {
        await addSceneElement(draftId, scene, cat, t.text);
      }
    } catch {
      toast.error("No se ha podido marcar");
    }
  };

  // ── Generar desglose ──
  const [genOpen, setGenOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const plan = useMemo(() => (genOpen ? planBreakdown(sceneList, { scenes, characters, locations }, series ? key : undefined) : null), [genOpen, sceneList, scenes, characters, locations, series, key]);
  const generate = async () => {
    if (!plan) return;
    setGenerating(true);
    try {
      await applyBreakdown(draftId, plan, { scenes, characters, locations }, series ? key : undefined);
      setGenOpen(false);
      toast.success("Desglose actualizado");
    } catch {
      toast.error("No se ha podido generar el desglose");
    } finally {
      setGenerating(false);
    }
  };

  const fileInput = <input ref={fileRef} type="file" accept={SCRIPT_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />;
  const episodePicker = series && (
    <select value={key} onChange={(e) => setEpisode(e.target.value)} aria-label="Capítulo"
      className="h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-[12.5px] text-slate-700 outline-none focus:border-[#E2762D]">
      {episodes.map((e) => <option key={e.code} value={e.code}>{e.code}{e.title ? ` · ${e.title}` : ""}</option>)}
    </select>
  );

  if (!loading && !script) {
    return (
      <SectionPage title="Guion" actions={episodePicker}>
        {fileInput}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) void importFile(f); }}
          className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-24 text-center transition-colors ${dragOver ? "border-[#E2762D] bg-[#E2762D]/[0.04]" : "border-slate-300"}`}>
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#121212] text-white shadow-sm"><FileText size={22} /></span>
          <p className="text-[16px] font-semibold text-slate-900">{importing ? "Leyendo el guion…" : "Arrastra aquí el guion"}</p>
          <p className="mt-1.5 text-[12.5px] text-slate-500">Fountain, Final Draft, PDF o texto</p>
          <div className="mt-6"><AddButton onClick={() => fileRef.current?.click()}>Elegir archivo</AddButton></div>
        </div>
      </SectionPage>
    );
  }

  return (
    <SectionPage title="Guion" actions={
      <>
        {episodePicker}
        <div className="relative w-56">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar en el guion"
            onKeyDown={(e) => { if (e.key === "Enter" && matches?.size) goTo(Math.min(...[...matches].filter((i) => i > active), ...[...matches])); }}
            className="h-[34px] w-full rounded-lg border border-slate-200 pl-8 pr-7 text-[12.5px] text-slate-700 outline-none focus:border-[#E2762D]" />
          {search && <button onClick={() => setSearch("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"><X size={13} /></button>}
        </div>
        {fileInput}
        <button onClick={() => fileRef.current?.click()} disabled={importing} title="Importar otra versión del guion"
          className="flex h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-slate-300 disabled:opacity-50">
          {importing ? <RefreshCw size={13} className="animate-spin" /> : <Upload size={13} />} Nueva versión
        </button>
        <button onClick={() => setGenOpen(true)} disabled={!sceneList.length}
          className="flex h-[34px] items-center gap-1.5 rounded-lg bg-[#121212] px-3 text-[12.5px] font-medium text-white hover:bg-black disabled:opacity-50">
          <Sparkles size={13} /> Generar desglose
        </button>
      </>
    }>
      {script && (
        <div className="grid grid-cols-[250px_minmax(0,1fr)] items-start gap-8">
          {/* Índice de secuencias */}
          <nav className="sticky top-6 max-h-[calc(100vh-7rem)] overflow-y-auto pr-1" aria-label="Secuencias">
            <p className="mb-2 truncate px-2 text-[11px] font-medium text-slate-400" title={script.fileName}>{script.title}</p>
            <ol className="space-y-px">
              {sceneList.map((sc) => {
                const dim = matches && !matches.has(sc.index);
                const inBreakdown = !!linked(sc);
                return (
                  <li key={sc.index}>
                    <button onClick={() => goTo(sc.index)}
                      className={`group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${active === sc.index ? "bg-[#121212] text-white" : "text-slate-700 hover:bg-slate-100"} ${dim ? "opacity-30" : ""}`}>
                      <span className={`w-8 flex-shrink-0 font-mono text-[11.5px] font-semibold ${active === sc.index ? "text-[#EE9A5E]" : "text-slate-900"}`}>{sc.number}</span>
                      <span className="min-w-0 flex-1 truncate text-[11.5px]">{sc.setting}. {sc.location}</span>
                      <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" title={inBreakdown ? "En el desglose" : "Fuera del desglose"}
                        style={{ background: inBreakdown ? SLATE_ACCENT : "transparent", boxShadow: inBreakdown ? undefined : "inset 0 0 0 1px #CBD5E1" }} />
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Guion */}
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
              <span className="font-medium text-slate-400">Selecciona texto para marcarlo</span>
              {[{ label: "Reparto", color: CAST_COLOR }, ...ELEMENT_CATEGORIES].map((c) => (
                <span key={c.label} className="flex items-center gap-1.5"><span className="h-[3px] w-3 rounded-full" style={{ background: c.color }} />{c.label}</span>
              ))}
            </div>
            <div ref={sheetRef} onMouseUp={onMouseUp}
              className="mx-auto max-w-[760px] rounded-sm bg-white px-[72px] py-16 text-[13.5px] leading-[1.5] text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_32px_-12px_rgba(0,0,0,0.12)] ring-1 ring-slate-200"
              style={{ fontFamily: SCRIPT_FONT }}>
              {script.elements.slice(0, sceneList[0]?.start ?? 0).length > 0 && (
                <ScriptBlock elements={script.elements.slice(0, sceneList[0].start)} marks={[]} search={search} />
              )}
              {sceneList.map((sc) => {
                const scene = linked(sc);
                const marks = sceneMarks(scene, characters);
                return (
                  <section key={sc.index} id={`sc-${sc.index}`} data-scene={sc.index} className="scroll-mt-6">
                    <div data-scene-head data-scene={sc.index} className="group relative mt-9 flex items-baseline font-bold uppercase first:mt-0">
                      <span className="absolute -left-14 w-10 text-right">{sc.number}</span>
                      <span className="flex-1">{highlight(script.elements[sc.start].x, [], search)}</span>
                      <span className="absolute -right-14 w-10">{sc.number}</span>
                      <span className="absolute -top-6 right-0 flex items-center gap-2 font-sans text-[11px] font-medium normal-case opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="tabular-nums text-slate-400">{fmtEighths(sc.eighths)} págs.</span>
                        {scene ? (
                          <Link href={`/slate/${draftId}/desglose?sec=${scene.id}`} className="flex items-center gap-1 rounded-md bg-[#E2762D]/10 px-2 py-0.5 text-[#8A3C17] hover:bg-[#E2762D]/20"><Check size={11} /> Hoja de desglose</Link>
                        ) : (
                          <button onClick={() => void ensureScene(sc)} className="rounded-md border border-slate-200 px-2 py-0.5 text-slate-600 hover:border-[#E2762D] hover:text-[#E2762D]">Añadir al desglose</button>
                        )}
                      </span>
                    </div>
                    <ScriptBlock elements={script.elements.slice(sc.start + 1, sc.end)} marks={marks} search={search} />
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Menú para marcar la selección */}
      {tag && (
        <div className="fixed z-50 w-56 -translate-x-1/2 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl" style={{ left: tag.x, top: tag.y }} onMouseDown={(e) => e.preventDefault()}>
          <p className="truncate border-b border-slate-100 px-3 pb-1.5 pt-0.5 text-[11.5px] text-slate-500">Marcar <span className="font-semibold text-slate-900">«{tag.text}»</span> como</p>
          <div className="max-h-[300px] overflow-y-auto pt-1">
            {[{ key: "cast" as const, label: "Reparto", color: CAST_COLOR }, ...ELEMENT_CATEGORIES].map((c) => (
              <button key={c.key} onClick={() => void applyTag(c.key)} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] text-slate-700 hover:bg-slate-50">
                <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c.color }} />{c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <SlateModal open={genOpen} onClose={() => setGenOpen(false)} title="Generar desglose" width="max-w-lg"
        footer={<><Button variant="ghost" onClick={() => setGenOpen(false)}>Cancelar</Button><ModalPrimary loading={generating} onClick={generate}>Generar</ModalPrimary></>}>
        {plan && (
          <div className="space-y-4 text-[13px] text-slate-700">
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {[
                ["Secuencias nuevas", plan.creates.length],
                ["Secuencias que se actualizan", plan.updates.length],
                ["Localizaciones nuevas", plan.newLocations.length],
                ["Personajes nuevos", plan.newCharacters.length],
              ].map(([l, n]) => (
                <li key={l} className="flex items-center justify-between px-3 py-2"><span>{l}</span><span className="font-semibold tabular-nums text-slate-900">{n}</span></li>
              ))}
            </ul>
            {plan.newCharacters.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {plan.newCharacters.map((c) => (
                  <span key={c.name} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px]"><span className="font-semibold text-slate-900">{c.name}</span> <span className="text-slate-500">{c.role}</span></span>
                ))}
              </div>
            )}
            {plan.updates.length > 0 && <p className="text-[12px] text-slate-500">En las secuencias que ya existen se actualizan encabezado y páginas y se suman personajes. Resumen, elementos, notas y día de rodaje se mantienen.</p>}
          </div>
        )}
      </SlateModal>
    </SectionPage>
  );
}
