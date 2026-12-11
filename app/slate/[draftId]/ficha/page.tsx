"use client";

// ─── Ficha del proyecto en Slate ───────────────────────────────────────────────
// Portada con el póster (o el arte propio del proyecto), la parte creativa
// (logline, sinopsis, referencias) y la ficha técnica al lado. En series,
// temporadas y capítulos. Se guarda sola al salir de cada campo. De aquí
// salen el dossier y el archivo .slate.

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { doc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { Download, FileDown, ImagePlus, Plus, Trash2 } from "lucide-react";

import { db, storage } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";
import { toast } from "@/lib/toast";
import type { BudgetingDraft } from "@/lib/budgeting";
import { IconButton } from "@/components/ds";
import {
  FORMAT_LABEL, SLATE_ACCENT, SLATE_STAGES, STAGE_LABEL, episodeCode, fmtRuntime, indexFields, isSeries,
  newId, newSeason, slateArt, slateInfoOf, type SlateFormat, type SlateInfo, type SlateSeason, type SlateStage,
} from "@/lib/slate";

const INLINE =
  "w-full min-w-0 rounded-md bg-transparent px-2 py-1.5 -mx-2 text-[13px] text-slate-900 placeholder:text-slate-300 transition-colors hover:bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#E2762D]/50";
const LABEL = "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400";
const num = (v: string) => (v.trim() ? Number(v.replace(/\D/g, "")) || null : null);

export default function SlateFichaPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const { user } = useUser();
  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  const [info, setInfo] = useState<SlateInfo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [making, setMaking] = useState<"" | "dossier" | "file">("");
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
    setMaking("dossier");
    try {
      const { downloadDossier } = await import("@/lib/slate/dossier");
      await downloadDossier(draft.name, info);
    } catch (e) {
      console.error("[Slate] Error generando el dossier:", e);
      toast.error("No se ha podido generar el dossier");
    } finally { setMaking(""); }
  };

  const makeFile = async () => {
    if (!info || !draft || !draftId) return;
    setMaking("file");
    try {
      const { downloadSlateFile } = await import("@/lib/slate/file");
      await downloadSlateFile(draftId, draft, info);
    } catch (e) {
      console.error("[Slate] Error generando el .slate:", e);
      toast.error("No se ha podido descargar el proyecto");
    } finally { setMaking(""); }
  };

  // ── Temporadas y capítulos ───────────────────────────────────────────────
  const setSeasons = (seasons: SlateSeason[], now = false) => (now ? commit({ seasons }) : edit({ seasons }));
  const addSeason = () => info && setSeasons([...info.seasons, newSeason((info.seasons.at(-1)?.number || 0) + 1, info.seasons.at(-1)?.episodes.length || 6)], true);
  const removeSeason = (id: string) => info && setSeasons(info.seasons.filter((s) => s.id !== id).map((s, i) => ({ ...s, number: i + 1 })), true);
  const addEpisode = (sid: string) => info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: [...s.episodes, { id: newId(), number: (s.episodes.at(-1)?.number || 0) + 1, title: "" }] } : s)), true);
  const removeEpisode = (sid: string, eid: string) => info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: s.episodes.filter((e) => e.id !== eid).map((e, i) => ({ ...e, number: i + 1 })) } : s)), true);
  const editEpisode = (sid: string, eid: string, patch: { title?: string; durationMin?: number | null }) =>
    info && setSeasons(info.seasons.map((s) => (s.id === sid ? { ...s, episodes: s.episodes.map((e) => (e.id === eid ? { ...e, ...patch } : e)) } : s)));

  if (!info || !draft) return <div className="min-h-[60vh]" />;
  const series = isSeries(info.format);
  const greenlit = !!draft.sentToProjectId || info.stage === "greenlight";
  const stage: SlateStage = greenlit ? "greenlight" : info.stage;
  const overline = [FORMAT_LABEL[info.format], info.genre].filter(Boolean).join(" · ");
  const metaLine = [
    series ? `${info.seasons.length} ${info.seasons.length === 1 ? "temporada" : "temporadas"}` : "",
    info.durationMin ? (series ? `${info.durationMin} min por capítulo` : fmtRuntime(info.durationMin)) : "",
    info.director ? `Dirección: ${info.director}` : "",
  ].filter(Boolean);

  const tech: { label: string; key: keyof SlateInfo; placeholder?: string }[] = [
    { label: "Género", key: "genre", placeholder: "Drama" },
    { label: "Idioma", key: "language" },
    { label: "País", key: "country" },
  ];
  const crew: { label: string; key: keyof SlateInfo }[] = [
    { label: "Dirección", key: "director" },
    { label: "Guion", key: "writers" },
    { label: "Producción", key: "producers" },
    { label: "Reparto", key: "cast" },
  ];

  return (
    <div className="pb-20">
      {/* ── Portada ─────────────────────────────────────────────────────── */}
      <section className="relative isolate overflow-hidden" style={{ background: slateArt(draftId) }}>
        {info.posterUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={info.posterUrl} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover opacity-60 blur-2xl" />
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/70 via-black/40 to-black/10" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-black/40 to-transparent" />

        <div className="mx-auto flex max-w-6xl items-end gap-9 px-10 pb-10 pt-12">
          <button onClick={() => fileRef.current?.click()} disabled={uploading}
            className="group relative aspect-[2/3] w-[188px] flex-shrink-0 overflow-hidden rounded-xl shadow-[0_24px_48px_-16px_rgba(0,0,0,0.7)] ring-1 ring-white/15"
            style={{ background: slateArt(draftId) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {info.posterUrl && <img src={info.posterUrl} alt={`Póster de ${draft.name}`} className="h-full w-full object-cover" />}
            {!info.posterUrl && (
              <span className="absolute inset-x-3.5 bottom-3.5 text-left text-[17px] font-semibold leading-tight text-white">{draft.name}</span>
            )}
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/45 text-[12px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
              <ImagePlus size={18} /> {uploading ? "Subiendo…" : info.posterUrl ? "Cambiar póster" : "Subir póster"}
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadPoster(f); e.target.value = ""; }} />

          <div className="min-w-0 flex-1 pb-1 text-white">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75">{overline}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${stage === "greenlight" ? "bg-white text-[#8A3C17]" : "bg-white/15 text-white"}`}>
                {STAGE_LABEL[stage]}
              </span>
            </div>
            <h1 className="text-[44px] font-semibold leading-[1.05] tracking-tight">{draft.name}</h1>
            <textarea rows={2} value={info.logline} onChange={(e) => edit({ logline: e.target.value })} onBlur={blur}
              placeholder="Escribe la logline: la historia en una o dos frases" aria-label="Logline"
              className="-mx-2 mt-3 block w-full max-w-2xl resize-none rounded-md bg-transparent px-2 py-1.5 text-[16px] leading-relaxed text-white/90 placeholder:text-white/45 transition-colors hover:bg-white/10 focus:bg-white/10 focus:outline-none focus:ring-1 focus:ring-white/30" />
            {metaLine.length > 0 && <p className="mt-4 text-[13px] text-white/60">{metaLine.join("   ·   ")}</p>}
          </div>

          <div className="flex flex-shrink-0 flex-col gap-2 self-start">
            <button onClick={makeDossier} disabled={!!making}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-900 shadow-sm transition-colors hover:bg-white/90 disabled:opacity-60">
              <FileDown size={14} /> {making === "dossier" ? "Generando…" : "Dossier"}
            </button>
            <button onClick={makeFile} disabled={!!making}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-2 text-[13px] font-medium text-white backdrop-blur-md transition-colors hover:bg-white/25 disabled:opacity-60">
              <Download size={14} /> {making === "file" ? "Preparando…" : "Descargar .slate"}
            </button>
          </div>
        </div>
      </section>

      {/* ── Cuerpo: historia a la izquierda, ficha técnica a la derecha ─── */}
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_340px] gap-14 px-10 pt-12">
        <div className="space-y-10">
          <div>
            <p className={LABEL}>Sinopsis</p>
            <textarea rows={10} value={info.synopsis} onChange={(e) => edit({ synopsis: e.target.value })} onBlur={blur}
              placeholder="Qué pasa, a quién y por qué importa"
              className={`${INLINE} mt-2 resize-none text-[15px] leading-[1.7] text-slate-700`} />
          </div>
          <div>
            <p className={LABEL}>Referencias</p>
            <textarea rows={3} value={info.references} onChange={(e) => edit({ references: e.target.value })} onBlur={blur}
              placeholder="Películas, series, fotografía o tono"
              className={`${INLINE} mt-2 resize-none text-[14px] leading-relaxed text-slate-700`} />
          </div>
        </div>

        <aside className="self-start rounded-xl border border-slate-200">
          <TechGroup title="Ficha técnica">
            <TechRow label="Fase">
              {greenlit ? (
                <span className="px-0 py-1.5 text-[13px] font-medium" style={{ color: SLATE_ACCENT }}>{STAGE_LABEL.greenlight}</span>
              ) : (
                <select value={info.stage} onChange={(e) => commit({ stage: e.target.value as SlateStage })} className={`${INLINE} cursor-pointer`}>
                  {SLATE_STAGES.filter((s) => s.id !== "greenlight").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              )}
            </TechRow>
            <TechRow label="Formato">
              <select value={info.format} onChange={(e) => setFormat(e.target.value as SlateFormat)} className={`${INLINE} cursor-pointer`}>
                {(Object.keys(FORMAT_LABEL) as SlateFormat[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
              </select>
            </TechRow>
            <TechRow label={series ? "Min. por capítulo" : "Duración (min)"}>
              <input inputMode="numeric" value={info.durationMin ?? ""} onChange={(e) => edit({ durationMin: num(e.target.value) })} onBlur={blur} placeholder="—" className={`${INLINE} tabular-nums`} />
            </TechRow>
            {tech.map((t) => (
              <TechRow key={t.key} label={t.label}>
                <input value={(info[t.key] as string) || ""} onChange={(e) => edit({ [t.key]: e.target.value } as Partial<SlateInfo>)} onBlur={blur} placeholder={t.placeholder || "—"} className={INLINE} />
              </TechRow>
            ))}
          </TechGroup>
          <TechGroup title="Equipo">
            {crew.map((t) => (
              <TechRow key={t.key} label={t.label}>
                <input value={(info[t.key] as string) || ""} onChange={(e) => edit({ [t.key]: e.target.value } as Partial<SlateInfo>)} onBlur={blur} placeholder="—" className={INLINE} />
              </TechRow>
            ))}
          </TechGroup>
        </aside>
      </div>

      {/* ── Capítulos ───────────────────────────────────────────────────── */}
      {series && (
        <div className="mx-auto max-w-6xl px-10 pt-14">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-[18px] font-semibold tracking-tight text-slate-900">Capítulos</h2>
            <button onClick={addSeason} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50">
              <Plus size={13} /> Temporada
            </button>
          </div>
          <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))" }}>
            {info.seasons.map((s) => (
              <div key={s.id} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex items-center justify-between px-4 py-3" style={{ background: slateArt(`${draftId}-${s.number}`) }}>
                  <span className="text-[13px] font-semibold text-white">Temporada {s.number}</span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => addEpisode(s.id)} className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-white/85 transition-colors hover:bg-white/15">
                      <Plus size={12} /> Capítulo
                    </button>
                    {info.seasons.length > 1 && (
                      <button onClick={() => removeSeason(s.id)} aria-label="Quitar temporada" title="Quitar temporada" className="rounded-md p-1.5 text-white/70 transition-colors hover:bg-white/15 hover:text-white">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {s.episodes.map((e) => (
                    <div key={e.id} className="group flex items-center gap-3 px-4 py-1">
                      <span className="w-9 flex-shrink-0 font-mono text-[12px] font-medium" style={{ color: SLATE_ACCENT }}>{episodeCode(s.number, e.number)}</span>
                      <input value={e.title} placeholder={`Capítulo ${e.number}`} onChange={(ev) => editEpisode(s.id, e.id, { title: ev.target.value })} onBlur={blur} className={INLINE} />
                      <input inputMode="numeric" value={e.durationMin ?? ""} placeholder={info.durationMin ? String(info.durationMin) : "min"}
                        onChange={(ev) => editEpisode(s.id, e.id, { durationMin: num(ev.target.value) })} onBlur={blur}
                        className={`${INLINE} !w-14 flex-shrink-0 text-right tabular-nums`} aria-label="Minutos" />
                      <span className="opacity-0 transition-opacity group-hover:opacity-100">
                        <IconButton label="Quitar capítulo" onClick={() => removeEpisode(s.id, e.id)}><Trash2 size={13} /></IconButton>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TechGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-slate-100 px-5 pb-3 pt-4 last:border-0">
      <p className={`${LABEL} mb-1.5`}>{title}</p>
      <div>{children}</div>
    </div>
  );
}

function TechRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-3">
      <span className="text-[12px] text-slate-500">{label}</span>
      <div className="min-w-0 px-2">{children}</div>
    </div>
  );
}
