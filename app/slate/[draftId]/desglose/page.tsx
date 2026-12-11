"use client";

// ─── Desglose: secuencias del proyecto ───────────────────────────────────────
// Una fila por secuencia con su encabezado (INT/EXT, localización, momento),
// extensión en octavos, personajes, elementos y resumen. Salen del guion
// importado o se crean a mano; las localizaciones y personajes que se
// escriben aquí y no existen se crean solos en sus secciones. Cada secuencia
// abre su hoja de desglose en un panel lateral, y las hojas se exportan en PDF.

import { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { FileDown, ListOrdered, PanelRightOpen, Search, Trash2, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { Button, Checkbox, IconButton, Modal, Segmented } from "@/components/ds";
import SceneSheet from "@/components/slate/SceneSheet";
import { AddButton, EmptyHint, INLINE, InlineSelect, InlineText, SectionPage, TH } from "@/components/slate/ui";
import { SLATE_ACCENT } from "@/lib/slate";
import {
  ELEMENT_CATEGORIES, SCENE_SETTINGS, SCENE_TIMES, addSlateItem, deleteSlateItem, episodeCodes, fmtEighths, nextOrder, parseEighths,
  sortScenes, updateSlateItem, useDraftSlate, useScripts, useSlateItems, type CharacterItem, type SceneItem,
} from "@/lib/slate/production";

export default function DesglosePage() {
  const { draftId } = useParams<{ draftId: string }>();
  const info = useDraftSlate(draftId);
  const { items: scenes, loading } = useSlateItems(draftId, "scene");
  const { items: locations } = useSlateItems(draftId, "location");
  const { items: characters } = useSlateItems(draftId, "character");
  const { items: days } = useSlateItems(draftId, "day");
  const { scripts } = useScripts(draftId);
  const episodes = episodeCodes(info);
  const series = episodes.length > 0;

  // Filtros
  const [q, setQ] = useState("");
  const [fSetting, setFSetting] = useState("");
  const [fTime, setFTime] = useState("");
  const [fLoc, setFLoc] = useState("");
  const [fChar, setFChar] = useState("");
  const [fPlan, setFPlan] = useState("");
  const filtering = !!(q.trim() || fSetting || fTime || fLoc || fChar || fPlan);
  const all = useMemo(() => [...scenes].sort(sortScenes), [scenes]);
  const sorted = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter((s) => {
      if (fSetting && s.setting !== fSetting) return false;
      if (fTime && s.time !== fTime) return false;
      if (fLoc && s.locationId !== fLoc) return false;
      if (fChar && !s.characterIds.includes(fChar)) return false;
      if (fPlan === "si" && !(s.dayId && days.some((d) => d.id === s.dayId))) return false;
      if (fPlan === "no" && s.dayId && days.some((d) => d.id === s.dayId)) return false;
      if (!t) return true;
      const hay = [s.number, s.summary, s.notes || "", locations.find((l) => l.id === s.locationId)?.name || "",
        ...s.characterIds.map((id) => characters.find((c) => c.id === id)?.name || ""), ...Object.values(s.elements || {}).flat()].join(" ").toLowerCase();
      return hay.includes(t);
    });
  }, [all, q, fSetting, fTime, fLoc, fChar, fPlan, days, locations, characters]);
  const clearFilters = () => { setQ(""); setFSetting(""); setFTime(""); setFLoc(""); setFChar(""); setFPlan(""); };

  // Hoja de desglose abierta (?sec=id, para poder enlazarla desde el guion)
  const router = useRouter();
  const params = useSearchParams();
  const openId = params.get("sec");
  const openScene = scenes.find((x) => x.id === openId);
  const openAt = sorted.findIndex((x) => x.id === openId);
  const openSheet = (id: string | null) => router.replace(id ? `?sec=${id}` : "?", { scroll: false });

  // Exportar hojas
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfBw, setPdfBw] = useState<"color" | "bw">("color");
  const [pdfEmpty, setPdfEmpty] = useState(false);
  const [pdfFormat, setPdfFormat] = useState<"list" | "sheets">("list");
  const [pdfBusy, setPdfBusy] = useState(false);
  const exportSheets = async () => {
    setPdfBusy(true);
    try {
      const name = ((await getDoc(doc(db, "budgetingDrafts", draftId))).data()?.name as string) || "Proyecto";
      const { downloadBreakdownSheets, downloadBreakdownList } = await import("@/lib/slate/breakdownPdf");
      if (pdfFormat === "list") await downloadBreakdownList(name, sorted, { characters, locations, days }, { bw: pdfBw === "bw" });
      else await downloadBreakdownSheets(name, sorted, { characters, locations, days }, { bw: pdfBw === "bw", emptyBoxes: pdfEmpty });
      setPdfOpen(false);
    } catch {
      toast.error("No se ha podido generar el PDF");
    } finally {
      setPdfBusy(false);
    }
  };
  useEffect(() => { if (openId && !loading && !openScene) openSheet(null); }, [openId, loading, openScene]); // eslint-disable-line react-hooks/exhaustive-deps
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name || "";
  const totalEighths = useMemo(() => sorted.reduce((s, x) => s + (x.eighths || 0), 0), [sorted]);

  const save = (id: string, patch: Partial<SceneItem>) => updateSlateItem(draftId, id, patch).catch(() => toast.error("No se ha podido guardar"));

  const addScene = async () => {
    const last = sorted.at(-1);
    const nums = scenes.map((s) => parseInt(s.number, 10)).filter((n) => !isNaN(n));
    await addSlateItem(draftId, "scene", {
      number: String(nums.length ? Math.max(...nums) + 1 : 1),
      episode: series ? last?.episode || episodes[0]?.code : undefined,
      setting: "INT", locationId: null, time: "DÍA", eighths: 8, summary: "", characterIds: [], dayId: null,
    } as Omit<SceneItem, "id" | "kind" | "order">, nextOrder(scenes)).catch(() => toast.error("No se ha podido crear la secuencia"));
  };

  /** Localización por nombre: si no existe se crea. */
  const setLocation = async (scene: SceneItem, name: string) => {
    const n = name.trim();
    if (!n) return save(scene.id, { locationId: null });
    const found = locations.find((l) => l.name.trim().toLowerCase() === n.toLowerCase());
    const id = found?.id || await addSlateItem(draftId, "location", { name: n, address: "", status: "Buscando", contact: "", notes: "" }, nextOrder(locations));
    await save(scene.id, { locationId: id });
  };

  const addCharacter = async (scene: SceneItem, name: string) => {
    const n = name.trim();
    if (!n) return;
    const found = characters.find((c) => c.name.trim().toLowerCase() === n.toLowerCase());
    const id = found?.id || await addSlateItem(draftId, "character", { name: n.toUpperCase(), role: "Secundario", actor: "", notes: "" }, nextOrder(characters));
    if (!scene.characterIds.includes(id)) await save(scene.id, { characterIds: [...scene.characterIds, id] });
  };

  return (
    <SectionPage title="Desglose" actions={scenes.length > 0 ? (
      <>
        <div className="relative w-52">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar"
            className="h-[34px] w-full rounded-lg border border-slate-200 pl-8 pr-2 text-[12.5px] text-slate-700 outline-none focus:border-[#E2762D]" />
        </div>
        <button onClick={() => setPdfOpen(true)} className="flex h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-slate-300">
          <FileDown size={14} /> PDF
        </button>
        <AddButton onClick={addScene}>Secuencia</AddButton>
      </>
    ) : undefined}>
      {!loading && scenes.length === 0 ? (
        <EmptyHint icon={ListOrdered} title="Aún no hay secuencias" action={<AddButton onClick={addScene}>Primera secuencia</AddButton>} />
      ) : (
        <div className="overflow-x-auto">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <FilterSelect label="Int/Ext" value={fSetting} onChange={setFSetting} options={SCENE_SETTINGS.map((x) => ({ value: x, label: x }))} />
            <FilterSelect label="Momento" value={fTime} onChange={setFTime} options={SCENE_TIMES.map((x) => ({ value: x, label: x }))} />
            <FilterSelect label="Localización" value={fLoc} onChange={setFLoc} options={locations.map((l) => ({ value: l.id, label: l.name }))} />
            <FilterSelect label="Personaje" value={fChar} onChange={setFChar} options={characters.map((c) => ({ value: c.id, label: c.name }))} />
            <FilterSelect label="Plan" value={fPlan} onChange={setFPlan} options={[{ value: "si", label: "Planificadas" }, { value: "no", label: "Sin planificar" }]} />
            {filtering && <button onClick={clearFilters} className="flex items-center gap-1 px-1 text-[12px] font-medium text-slate-500 hover:text-[#E2762D]"><X size={12} /> Quitar filtros</button>}
          </div>
          <datalist id="slate-locations">{locations.map((l) => <option key={l.id} value={l.name} />)}</datalist>
          <datalist id="slate-characters">{characters.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr>
                <th className={`${TH} w-16`}>Sec.</th>
                {series && <th className={`${TH} w-20`}>Cap.</th>}
                <th className={`${TH} w-24`}>Int/Ext</th>
                <th className={`${TH} w-56`}>Localización</th>
                <th className={`${TH} w-28`}>Momento</th>
                <th className={`${TH} w-20`}>Págs.</th>
                <th className={TH}>Personajes</th>
                <th className={`${TH} w-[17%]`}>Elementos</th>
                <th className={`${TH} w-[20%]`}>Resumen</th>
                <th className="w-16" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id} className={`group ${openId === s.id ? "bg-[#E2762D]/[0.05]" : ""}`}>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <div className="flex items-center">
                      <InlineText value={s.number} onSave={(v) => save(s.id, { number: v.trim() || s.number })} ariaLabel="Número de secuencia"
                        className="font-mono text-[12.5px] font-semibold" />
                    </div>
                  </td>
                  {series && (
                    <td className="border-t border-slate-100 py-1 pr-1">
                      <select value={s.episode || ""} onChange={(e) => save(s.id, { episode: e.target.value })} aria-label="Capítulo" className={`${INLINE} cursor-pointer font-mono text-[12.5px]`}>
                        {episodes.map((e) => <option key={e.code} value={e.code}>{e.code}</option>)}
                      </select>
                    </td>
                  )}
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <InlineSelect value={s.setting} ariaLabel="Interior o exterior" onChange={(v) => save(s.id, { setting: v })} options={SCENE_SETTINGS.map((x) => ({ value: x, label: x }))} />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <LocationInput value={locName(s.locationId)} onSave={(v) => setLocation(s, v)} />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <InlineSelect value={s.time} ariaLabel="Momento del día" onChange={(v) => save(s.id, { time: v })} options={SCENE_TIMES.map((x) => ({ value: x, label: x }))} />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <InlineText value={fmtEighths(s.eighths)} placeholder="1 3/8" ariaLabel="Páginas" className="tabular-nums"
                      onSave={(v) => { const n = parseEighths(v); if (n === null) toast.error("Escribe las páginas como 1 3/8, 3/8 o 1,5"); else save(s.id, { eighths: n }); }} />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <CharacterChips ids={s.characterIds} characters={characters}
                      onRemove={(id) => save(s.id, { characterIds: s.characterIds.filter((x) => x !== id) })}
                      onAdd={(name) => addCharacter(s, name)} />
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <button onClick={() => openSheet(s.id)} className="flex min-h-[30px] w-full flex-wrap items-center gap-1 rounded-md px-1.5 py-1 text-left hover:bg-slate-50" aria-label="Elementos de la secuencia">
                      <ElementPills scene={s} />
                    </button>
                  </td>
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <InlineText value={s.summary} placeholder="Qué pasa" onSave={(v) => save(s.id, { summary: v })} />
                  </td>
                  <td className="border-t border-slate-100 py-1 text-right">
                    <span className="flex items-center justify-end">
                      <IconButton label="Abrir hoja de desglose" onClick={() => openSheet(s.id)}><PanelRightOpen size={13} /></IconButton>
                      <span className="opacity-0 transition-opacity group-hover:opacity-100">
                        <IconButton label="Borrar secuencia" onClick={() => deleteSlateItem(draftId, s.id)}><Trash2 size={13} /></IconButton>
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            {scenes.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={series ? 5 : 4} className="border-t border-slate-200 px-2 pt-2.5 text-[12px] text-slate-500">{sorted.length} {sorted.length === 1 ? "secuencia" : "secuencias"}{filtering ? ` de ${scenes.length}` : ""}</td>
                  <td className="border-t border-slate-200 px-2 pt-2.5 text-[12px] font-semibold tabular-nums text-slate-900">{fmtEighths(totalEighths) || "0"}</td>
                  <td colSpan={4} className="border-t border-slate-200" />
                </tr>
              </tfoot>
            )}
          </table>
          {filtering && sorted.length === 0 && <p className="py-10 text-center text-[13px] text-slate-400">Ninguna secuencia cumple los filtros</p>}
        </div>
      )}

      {openScene && (
        <SceneSheet draftId={draftId} scene={openScene} characters={characters} locations={locations} days={days}
          script={scripts[openScene.episode || "main"]}
          onClose={() => openSheet(null)}
          onPrev={openAt > 0 ? () => openSheet(sorted[openAt - 1].id) : undefined}
          onNext={openAt >= 0 && openAt < sorted.length - 1 ? () => openSheet(sorted[openAt + 1].id) : undefined}
          onAddCharacter={(name) => void addCharacter(openScene, name)} />
      )}

      <Modal open={pdfOpen} onClose={() => setPdfOpen(false)} title="Desglose en PDF" width="max-w-md"
        footer={<>
          <span className="mr-auto text-[11.5px] text-slate-400">{pdfFormat === "list" ? `${sorted.length} ${sorted.length === 1 ? "secuencia" : "secuencias"} · A4 apaisado` : `${sorted.length} ${sorted.length === 1 ? "hoja" : "hojas"} · A4`}</span>
          <Button variant="ghost" onClick={() => setPdfOpen(false)}>Cancelar</Button>
          <Button variant="primary" loading={pdfBusy} onClick={exportSheets} disabled={!sorted.length}>Descargar PDF</Button>
        </>}>
        <div className="space-y-4">
          {filtering && <p className="text-[12.5px] text-slate-500">Solo las secuencias que cumplen los filtros.</p>}
          <div>
            <p className="mb-1.5 text-[11.5px] font-medium text-slate-500">Formato</p>
            <Segmented value={pdfFormat} onChange={setPdfFormat} options={[{ value: "list", label: "Listado" }, { value: "sheets", label: "Hojas por secuencia" }]} />
          </div>
          <Segmented value={pdfBw} onChange={setPdfBw} options={[{ value: "color", label: "Color" }, { value: "bw", label: "Blanco y negro" }]} />
          {pdfFormat === "sheets" && <Checkbox checked={pdfEmpty} onChange={setPdfEmpty} label="Incluir departamentos vacíos" hint="Para rellenar a mano en el rodaje" />}
        </div>
      </Modal>
    </SectionPage>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
      className={`h-[30px] max-w-[200px] cursor-pointer rounded-full border px-3 text-[12px] font-medium outline-none transition-colors ${value ? "border-[#E2762D] bg-[#E2762D]/[0.06] text-[#8A3C17]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
      <option value="">{label}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Elementos de la hoja en pequeño: punto de color del departamento y nombre. */
function ElementPills({ scene }: { scene: SceneItem }) {
  const list = ELEMENT_CATEGORIES.flatMap((c) => (scene.elements?.[c.key] || []).map((t) => ({ t, color: c.color, label: c.label })));
  if (!list.length) return <span className="text-[12px] text-slate-300">Añadir</span>;
  return (
    <>
      {list.slice(0, 4).map((e) => (
        <span key={`${e.label}-${e.t}`} title={e.label} className="flex max-w-[140px] items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11.5px] text-slate-700">
          <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: e.color }} /><span className="truncate">{e.t}</span>
        </span>
      ))}
      {list.length > 4 && <span className="text-[11.5px] font-medium text-slate-400">+{list.length - 4}</span>}
    </>
  );
}

function LocationInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) { setPrev(value); setV(value); }
  return (
    <input list="slate-locations" value={v} placeholder="Localización" aria-label="Localización"
      onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={`${INLINE} uppercase`} />
  );
}

function CharacterChips({ ids, characters, onAdd, onRemove }: {
  ids: string[]; characters: CharacterItem[]; onAdd: (name: string) => void; onRemove: (id: string) => void;
}) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim()) { onAdd(v); setV(""); } };
  return (
    <div className="flex flex-wrap items-center gap-1 py-0.5">
      {ids.map((id) => {
        const c = characters.find((x) => x.id === id);
        if (!c) return null;
        return (
          <span key={id} className="group/chip flex items-center gap-1 rounded-md bg-[#E2762D]/10 py-0.5 pl-1.5 pr-1 text-[11.5px] font-medium" style={{ color: "#8A3C17" }}>
            {c.name}
            <button onClick={() => onRemove(id)} aria-label={`Quitar ${c.name}`} className="rounded text-[#8A3C17]/50 hover:text-[#8A3C17]"><X size={11} /></button>
          </span>
        );
      })}
      <input list="slate-characters" value={v} placeholder={ids.length ? "+" : "Añadir"} aria-label="Añadir personaje"
        onChange={(e) => setV(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        className="w-20 min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-[12px] uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-300 hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]/50"
        style={{ caretColor: SLATE_ACCENT }} />
    </div>
  );
}
