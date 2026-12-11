"use client";

// ─── Ficha del proyecto en Slate ───────────────────────────────────────────────
// Datos creativos y de producción del proyecto: fase, formato, logline,
// sinopsis, equipo principal, referencias y póster. En series, temporadas y
// capítulos. Se guarda sola al salir de cada campo. De aquí sale el dossier.

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { doc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { FileDown, ImagePlus, Plus, Trash2 } from "lucide-react";

import { db, storage } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";
import { toast } from "@/lib/toast";
import type { BudgetingDraft } from "@/lib/budgeting";
import { Button, Field, IconButton, Input, Select, Textarea } from "@/components/ds";
import {
  FORMAT_LABEL, SLATE_GRADIENT_CSS, SLATE_STAGES, STAGE_LABEL, episodeCode, episodeCount, indexFields, isSeries,
  newId, newSeason, slateInfoOf, type SlateFormat, type SlateInfo, type SlateSeason, type SlateStage,
} from "@/lib/slate";

export default function SlateFichaPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { user } = useUser();
  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [info, setInfo] = useState<SlateInfo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [making, setMaking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);

  useEffect(() => {
    if (!draftId) return;
    return onSnapshot(doc(db, "budgetingDrafts", draftId), (snap) => {
      if (!snap.exists()) return;
      const d = { id: snap.id, ...snap.data() } as BudgetingDraft;
      setDraft(d);
      // No pisar lo que se está escribiendo con el eco de nuestro propio guardado
      if (!dirty.current) setInfo(slateInfoOf(d.slate));
    });
  }, [draftId]);

  const save = async (next: SlateInfo) => {
    if (!user || !draftId) return;
    dirty.current = false;
    try {
      await updateDoc(doc(db, "budgetingDrafts", draftId), { slate: next, updatedAt: serverTimestamp() });
      await updateDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, draftId), { ...indexFields(next), updatedAt: serverTimestamp() }).catch(() => {});
    } catch (e) {
      console.error("[Slate] Error guardando la ficha:", e);
      toast.error("No se ha podido guardar la ficha");
    }
  };

  /** Cambio que se guarda al salir del campo. */
  const edit = (patch: Partial<SlateInfo>) => { dirty.current = true; setInfo((i) => (i ? { ...i, ...patch } : i)); };
  /** Cambio que se guarda al momento (selectores, botones). */
  const commit = (patch: Partial<SlateInfo>) => { if (!info) return; const next = { ...info, ...patch }; setInfo(next); void save(next); };
  const blur = () => { if (info && dirty.current) void save(info); };

  const setFormat = (format: SlateFormat) => {
    if (!info) return;
    commit({ format, seasons: isSeries(format) && info.seasons.length === 0 ? [newSeason(1, 6)] : info.seasons });
  };

  const uploadPoster = async (file: File) => {
    if (!user || !draftId) return;
    if (!file.type.startsWith("image/")) { toast.error("El póster tiene que ser una imagen"); return; }
    setUploading(true);
    try {
      const r = ref(storage, `users/${user.uid}/slate/${draftId}/poster-${Date.now()}.${(file.name.split(".").pop() || "jpg").toLowerCase()}`);
      await uploadBytes(r, file, { contentType: file.type });
      commit({ posterUrl: await getDownloadURL(r) });
    } catch (e) {
      console.error("[Slate] Error subiendo el póster:", e);
      toast.error("No se ha podido subir el póster");
    } finally { setUploading(false); }
  };

  const makeDossier = async () => {
    if (!info || !draft) return;
    setMaking(true);
    try {
      const { downloadDossier } = await import("@/lib/slate/dossier");
      await downloadDossier(draft.name, info);
    } catch (e) {
      console.error("[Slate] Error generando el dossier:", e);
      toast.error("No se ha podido generar el dossier");
    } finally { setMaking(false); }
  };

  // ── Temporadas y capítulos ───────────────────────────────────────────────
  const setSeasons = (seasons: SlateSeason[], now = false) => (now ? commit({ seasons }) : edit({ seasons }));
  const addSeason = () => info && setSeasons([...info.seasons, newSeason((info.seasons.at(-1)?.number || 0) + 1, info.seasons.at(-1)?.episodes.length || 6)], true);
  const removeSeason = (id: string) => info && setSeasons(info.seasons.filter((s) => s.id !== id), true);
  const addEpisode = (sid: string) => info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: [...s.episodes, { id: newId(), number: (s.episodes.at(-1)?.number || 0) + 1, title: "" }] } : s)), true);
  const removeEpisode = (sid: string, eid: string) => info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: s.episodes.filter((e) => e.id !== eid).map((e, i) => ({ ...e, number: i + 1 })) } : s)), true);
  const editEpisode = (sid: string, eid: string, patch: { title?: string; durationMin?: number | null }) =>
    info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: s.episodes.map((e) => (e.id === eid ? { ...e, ...patch } : e)) } : s)));

  const total = useMemo(() => (info ? episodeCount(info) : 0), [info]);

  if (!info || !draft) return <div className="min-h-[60vh]" />;
  const series = isSeries(info.format);
  const greenlit = draft.sentToProjectId || info.stage === "greenlight";

  return (
    <div className="mx-auto max-w-5xl px-10 py-8">
      <div className="grid grid-cols-[220px_1fr] gap-10">
        {/* Póster y dossier */}
        <div className="space-y-3">
          <button onClick={() => fileRef.current?.click()} disabled={uploading}
            className="group relative block aspect-[2/3] w-full overflow-hidden rounded-lg" style={{ background: SLATE_GRADIENT_CSS }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {info.posterUrl && <img src={info.posterUrl} alt={`Póster de ${draft.name}`} className="h-full w-full object-cover" />}
            {!info.posterUrl && <span className="absolute inset-x-4 bottom-4 text-left text-[18px] font-semibold leading-tight text-white">{draft.name}</span>}
            <span className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/40 text-[13px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
              <ImagePlus size={15} /> {uploading ? "Subiendo…" : info.posterUrl ? "Cambiar póster" : "Subir póster"}
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadPoster(f); e.target.value = ""; }} />
          <Button className="w-full" onClick={makeDossier} loading={making}><FileDown size={14} /> Dossier</Button>
        </div>

        {/* Ficha */}
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Fase">
              {greenlit ? (
                <div className="flex h-8 items-center text-[13px] text-slate-700">{STAGE_LABEL.greenlight}</div>
              ) : (
                <Select value={info.stage} onChange={(e) => commit({ stage: e.target.value as SlateStage })}>
                  {SLATE_STAGES.filter((s) => s.id !== "greenlight").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Formato">
              <Select value={info.format} onChange={(e) => setFormat(e.target.value as SlateFormat)}>
                {(Object.keys(FORMAT_LABEL) as SlateFormat[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
              </Select>
            </Field>
          </div>

          <Field label="Logline">
            <Textarea rows={2} value={info.logline} onChange={(e) => edit({ logline: e.target.value })} onBlur={blur} placeholder="La historia en una o dos frases" />
          </Field>
          <Field label="Sinopsis">
            <Textarea rows={8} value={info.synopsis} onChange={(e) => edit({ synopsis: e.target.value })} onBlur={blur} />
          </Field>

          <div className="grid grid-cols-4 gap-4">
            <Field label="Género"><Input value={info.genre} onChange={(e) => edit({ genre: e.target.value })} onBlur={blur} placeholder="Drama" /></Field>
            <Field label={series ? "Duración por capítulo (min)" : "Duración (min)"}>
              <Input inputMode="numeric" value={info.durationMin ?? ""} onChange={(e) => edit({ durationMin: e.target.value.trim() ? Number(e.target.value.replace(/\D/g, "")) || null : null })} onBlur={blur} />
            </Field>
            <Field label="Idioma"><Input value={info.language} onChange={(e) => edit({ language: e.target.value })} onBlur={blur} /></Field>
            <Field label="País"><Input value={info.country} onChange={(e) => edit({ country: e.target.value })} onBlur={blur} /></Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Dirección"><Input value={info.director} onChange={(e) => edit({ director: e.target.value })} onBlur={blur} /></Field>
            <Field label="Guion"><Input value={info.writers} onChange={(e) => edit({ writers: e.target.value })} onBlur={blur} /></Field>
            <Field label="Producción"><Input value={info.producers} onChange={(e) => edit({ producers: e.target.value })} onBlur={blur} /></Field>
            <Field label="Reparto principal"><Input value={info.cast} onChange={(e) => edit({ cast: e.target.value })} onBlur={blur} /></Field>
          </div>

          <Field label="Referencias">
            <Textarea rows={3} value={info.references} onChange={(e) => edit({ references: e.target.value })} onBlur={blur} placeholder="Películas, series, fotografía o tono que ayudan a entender el proyecto" />
          </Field>

          {series && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-t border-slate-100 pt-5">
                <h2 className="text-[14px] font-semibold text-slate-900">Temporadas <span className="font-normal text-slate-400">{total} capítulos</span></h2>
                <Button size="sm" onClick={addSeason}><Plus size={13} /> Temporada</Button>
              </div>
              {info.seasons.map((s) => (
                <div key={s.id} className="rounded-lg border border-slate-200">
                  <div className="flex h-10 items-center justify-between border-b border-slate-100 pl-3 pr-1.5">
                    <span className="text-[13px] font-medium text-slate-900">Temporada {s.number}</span>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" onClick={() => addEpisode(s.id)}><Plus size={13} /> Capítulo</Button>
                      {info.seasons.length > 1 && <IconButton label="Quitar temporada" onClick={() => removeSeason(s.id)}><Trash2 size={13} /></IconButton>}
                    </div>
                  </div>
                  <table className="w-full text-[13px]">
                    <tbody>
                      {s.episodes.map((e) => (
                        <tr key={e.id} className="border-b border-slate-50 last:border-0">
                          <td className="w-16 py-1.5 pl-3 font-mono text-[12px] text-slate-500">{episodeCode(s.number, e.number)}</td>
                          <td className="py-1.5 pr-2">
                            <Input value={e.title} placeholder={`Capítulo ${e.number}`} onChange={(ev) => editEpisode(s.id, e.id, { title: ev.target.value })} onBlur={blur} />
                          </td>
                          <td className="w-24 py-1.5 pr-2">
                            <Input inputMode="numeric" placeholder="min" value={e.durationMin ?? ""} onChange={(ev) => editEpisode(s.id, e.id, { durationMin: ev.target.value.trim() ? Number(ev.target.value.replace(/\D/g, "")) || null : null })} onBlur={blur} />
                          </td>
                          <td className="w-10 pr-1.5 text-right">
                            <IconButton label="Quitar capítulo" onClick={() => removeEpisode(s.id, e.id)}><Trash2 size={13} /></IconButton>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
