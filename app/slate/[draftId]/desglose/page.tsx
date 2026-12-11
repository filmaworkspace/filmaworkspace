"use client";

// ─── Desglose: secuencias del proyecto ───────────────────────────────────────
// Una fila por secuencia con su encabezado (INT/EXT, localización, momento),
// extensión en octavos, personajes y resumen. Se crean a mano; más adelante
// también saldrán del guion importado. Las localizaciones y personajes que se
// escriben aquí y no existen se crean solos en sus secciones.

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ListOrdered, Trash2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { IconButton } from "@/components/ds";
import { AddButton, EmptyHint, INLINE, InlineSelect, InlineText, SectionPage, TH } from "@/components/slate/ui";
import { SLATE_ACCENT } from "@/lib/slate";
import {
  SCENE_SETTINGS, SCENE_TIMES, addSlateItem, deleteSlateItem, episodeCodes, fmtEighths, nextOrder, parseEighths,
  sortScenes, updateSlateItem, useDraftSlate, useSlateItems, type CharacterItem, type SceneItem,
} from "@/lib/slate/production";

export default function DesglosePage() {
  const { draftId } = useParams<{ draftId: string }>();
  const info = useDraftSlate(draftId);
  const { items: scenes, loading } = useSlateItems(draftId, "scene");
  const { items: locations } = useSlateItems(draftId, "location");
  const { items: characters } = useSlateItems(draftId, "character");
  const episodes = episodeCodes(info);
  const series = episodes.length > 0;

  const sorted = useMemo(() => [...scenes].sort(sortScenes), [scenes]);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name || "";
  const totalEighths = scenes.reduce((s, x) => s + (x.eighths || 0), 0);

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
    <SectionPage title="Desglose" wide actions={scenes.length > 0 ? <AddButton onClick={addScene}>Secuencia</AddButton> : undefined}>
      {!loading && scenes.length === 0 ? (
        <EmptyHint icon={ListOrdered} title="Aún no hay secuencias" action={<AddButton onClick={addScene}>Primera secuencia</AddButton>} />
      ) : (
        <div className="overflow-x-auto">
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
                <th className={`${TH} w-[26%]`}>Resumen</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id} className="group">
                  <td className="border-t border-slate-100 py-1 pr-1">
                    <InlineText value={s.number} onSave={(v) => save(s.id, { number: v.trim() || s.number })} ariaLabel="Número de secuencia"
                      className="font-mono text-[12.5px] font-semibold" />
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
                    <InlineText value={s.summary} placeholder="Qué pasa" onSave={(v) => save(s.id, { summary: v })} />
                  </td>
                  <td className="border-t border-slate-100 py-1 text-right">
                    <span className="opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton label="Borrar secuencia" onClick={() => deleteSlateItem(draftId, s.id)}><Trash2 size={13} /></IconButton>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            {scenes.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={series ? 5 : 4} className="border-t border-slate-200 px-2 pt-2.5 text-[12px] text-slate-500">{scenes.length} {scenes.length === 1 ? "secuencia" : "secuencias"}</td>
                  <td className="border-t border-slate-200 px-2 pt-2.5 text-[12px] font-semibold tabular-nums text-slate-900">{fmtEighths(totalEighths) || "0"}</td>
                  <td colSpan={3} className="border-t border-slate-200" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </SectionPage>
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
