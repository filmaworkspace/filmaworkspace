"use client";

// ─── Hojas de rodaje ─────────────────────────────────────────────────────────
// Una hoja por día, montada sola a partir del plan. Aquí se ajustan los
// horarios (general y por persona), los datos prácticos de cada localización
// y las notas; se descarga en PDF o se envía por email: cada persona recibe
// su citación y un enlace para verla en el móvil y confirmar que la tiene.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { AlertTriangle, Check, ClipboardList, ExternalLink, FileDown, MapPin, Send, Sun } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { EmptyHint, PlanTabs, SectionPage, TABLE, TD, TH } from "@/components/slate/ui";
import { SlateModal, ModalLabel, ModalPrimary } from "@/components/slate/SlateModal";
import { buildCallSheet, longDate, sheetRecipients, type CallSheet, type SheetRecipient } from "@/lib/slate/callSheet";
import { sendCallSheet } from "@/lib/slate/members";
import { updateSlateItem, usePlanSettings, useSlateItems, type DayItem } from "@/lib/slate/production";

const shortDate = (iso: string) => (iso ? new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)) : "Sin fecha");
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Lo que importa para saber si la orden ha cambiado desde que se envió. */
const digest = (s: CallSheet) => JSON.stringify([s.date, s.callTime, s.wrapTime, s.place, s.scenes.map((x) => x.id), s.cast.map((c) => [c.id, c.call]), s.crew.map((c) => [c.id, c.call]), s.notes]);

export default function OrdenPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { items: days, loading } = useSlateItems(draftId, "day");
  const { items: scenes } = useSlateItems(draftId, "scene");
  const { items: characters } = useSlateItems(draftId, "character");
  const { items: locations } = useSlateItems(draftId, "location");
  const { items: crew } = useSlateItems(draftId, "crew");
  const { settings } = usePlanSettings(draftId);
  const [project, setProject] = useState("Proyecto");
  useEffect(() => { getDoc(doc(db, "budgetingDrafts", draftId)).then((s) => setProject((s.data()?.name as string) || "Proyecto")).catch(() => {}); }, [draftId]);

  const ordered = useMemo(() => [...days].sort((a, b) => a.order - b.order), [days]);
  // Día abierto: el de la URL, o el próximo con fecha, o el primero
  const wanted = search.get("dia");
  const day = ordered.find((d) => d.id === wanted) || ordered.find((d) => d.date && d.date >= todayIso()) || ordered[0];
  const pick = (id: string) => router.replace(`/slate/${draftId}/orden?dia=${id}`, { scroll: false });

  const sheet = useMemo(() => day ? buildCallSheet({ project, dayId: day.id, days, scenes, characters, locations, crew, settings }) : null,
    [project, day, days, scenes, characters, locations, crew, settings]);

  const [sendOpen, setSendOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const downloadPdf = async () => {
    if (!sheet) return;
    setPdfBusy(true);
    try {
      const { callSheetPdf } = await import("@/lib/slate/callSheetPdf");
      (await callSheetPdf(sheet)).save(`${project} - Orden de rodaje dia ${sheet.dayNumber}.pdf`);
    } catch {
      toast.error("No se ha podido generar el PDF");
    } finally {
      setPdfBusy(false);
    }
  };

  if (!loading && ordered.length === 0) {
    return (
      <SectionPage title="Plan de rodaje" tabs={<PlanTabs draftId={draftId} active="orden" />}>
        <EmptyHint icon={ClipboardList} title="Crea días en el plan de rodaje y aquí tendrás su orden lista para enviar"
          action={<Link href={`/slate/${draftId}/plan`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50">Ir al plan de rodaje</Link>} />
      </SectionPage>
    );
  }

  return (
    <SectionPage title="Plan de rodaje" tabs={<PlanTabs draftId={draftId} active="orden" />} actions={sheet && (
      <>
        <button onClick={downloadPdf} disabled={pdfBusy} className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <FileDown size={13} /> {pdfBusy ? "Generando…" : "PDF"}
        </button>
        <button onClick={() => setSendOpen(true)} className="flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] px-3 text-[12px] font-semibold text-white shadow-sm hover:brightness-105">
          <Send size={13} /> Enviar
        </button>
      </>
    )}>
      <div className="grid grid-cols-[200px_minmax(0,1fr)] items-start gap-6">
        {/* Días */}
        <nav className="sticky top-6 overflow-hidden rounded-lg border border-slate-200">
          {ordered.map((d, i) => (
            <button key={d.id} onClick={() => pick(d.id)}
              className={`flex w-full items-center gap-2.5 border-b border-slate-100 px-3 py-2 text-left last:border-b-0 ${d.id === day?.id ? "bg-[#121212] text-white" : "hover:bg-[#FAFAF9]"}`}>
              <span className={`w-6 text-[13px] font-semibold tabular-nums ${d.id === day?.id ? "text-[#EE9A5E]" : "text-slate-900"}`}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[12.5px] first-letter:uppercase ${d.id === day?.id ? "text-white" : "text-slate-700"}`}>{shortDate(d.date)}</span>
                {d.sheetSentAt && <span className={`block text-[11px] ${d.id === day?.id ? "text-white/50" : "text-slate-400"}`}>Enviada</span>}
              </span>
              {d.sheetSentAt && <Check size={12} className={d.id === day?.id ? "text-[#EE9A5E]" : "text-slate-400"} />}
            </button>
          ))}
        </nav>

        {day && sheet && <SheetView draftId={draftId} day={day} sheet={sheet} />}
      </div>

      {day && sheet && <SendModal open={sendOpen} onClose={() => setSendOpen(false)} draftId={draftId} day={day} sheet={sheet} />}
    </SectionPage>
  );
}

// ── Hoja de un día ───────────────────────────────────────────────────────────

const TIME_IN = "h-7 w-[62px] rounded border border-transparent bg-transparent px-1.5 text-[12.5px] tabular-nums text-slate-900 outline-none placeholder:text-slate-300 hover:border-slate-200 focus:border-[#E2762D] focus:bg-white";
const DARK_IN = "h-8 rounded-md bg-white/[0.07] px-2 text-[13px] text-white outline-none ring-1 ring-white/10 placeholder:text-white/30 focus:ring-[#E2762D]/70";

function TimeInput({ value, placeholder, onSave, label }: { value: string; placeholder: string; onSave: (v: string) => void; label: string }) {
  return (
    <input key={value} defaultValue={value} placeholder={placeholder} aria-label={label} inputMode="numeric"
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== value) onSave(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={TIME_IN} />
  );
}

function SheetView({ draftId, day, sheet }: { draftId: string; day: DayItem; sheet: CallSheet }) {
  const save = (patch: Record<string, unknown>) => updateSlateItem(draftId, day.id, patch).catch(() => toast.error("No se ha podido guardar"));
  const field = (key: "callTime" | "wrapTime" | "place", v: string) => { if (v !== (day[key] || "")) void save({ [key]: v }); };
  const [notes, setNotes] = useState(day.sheetNotes || "");
  useEffect(() => setNotes(day.sheetNotes || ""), [day.id, day.sheetNotes]);

  // Grupos del equipo por departamento
  const crewGroups = useMemo(() => {
    const g: { dept: string; people: CallSheet["crew"] }[] = [];
    for (const c of sheet.crew) { if (g.at(-1)?.dept !== c.department) g.push({ dept: c.department, people: [] }); g.at(-1)!.people.push(c); }
    return g;
  }, [sheet.crew]);

  return (
    <div className="min-w-0 space-y-5">
      {/* Cabecera */}
      <div className="overflow-hidden rounded-xl bg-[#121212] text-white">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4 px-5 pb-5 pt-4">
          <div className="min-w-[180px]">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">Día de rodaje</p>
            <p className="mt-0.5 flex items-baseline gap-1.5"><span className="text-[34px] font-bold leading-none text-[#EE9A5E]">{sheet.dayNumber}</span><span className="text-[13px] text-white/45">de {sheet.totalDays}</span></p>
            <p className="mt-1.5 text-[13px] first-letter:uppercase text-white/80">{longDate(sheet.date) || "Sin fecha"}</p>
          </div>
          <label className="block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">Citación</span>
            <input key={`c${day.callTime}`} defaultValue={day.callTime || ""} placeholder="07:00" onBlur={(e) => field("callTime", e.target.value.trim())} className={`${DARK_IN} w-20 text-[15px] font-semibold`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">Fin</span>
            <input key={`w${day.wrapTime}`} defaultValue={day.wrapTime || ""} placeholder="18:00" onBlur={(e) => field("wrapTime", e.target.value.trim())} className={`${DARK_IN} w-20`} />
          </label>
          <label className="block min-w-[200px] flex-1">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">Lugar de citación</span>
            <input key={`p${day.place}`} defaultValue={day.place || ""} placeholder="Dónde se cita al equipo" onBlur={(e) => field("place", e.target.value.trim())} className={`${DARK_IN} w-full`} />
          </label>
          {sheet.sun && (
            <div className="text-[12px] text-white/60">
              <span className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45"><Sun size={11} className="text-[#EE9A5E]" /> Luz</span>
              <p className="tabular-nums"><span className="text-white">{sheet.sun.sunrise}</span> – <span className="text-white">{sheet.sun.sunset}</span></p>
              <p className="tabular-nums text-white/40">Primera luz {sheet.sun.dawn} · oscuro {sheet.sun.dusk}</p>
            </div>
          )}
        </div>
        <div className="h-[2px] bg-gradient-to-r from-[#EE9A5E] to-[#E2762D]" />
      </div>

      {sheet.warnings.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-[#F3D3BC] bg-[#FFF8F3]">
          {sheet.warnings.map((w, i) => (
            <li key={i} className="flex items-center gap-2.5 border-b border-[#F3D3BC]/70 px-3 py-1.5 text-[12.5px] text-slate-700 last:border-b-0">
              <AlertTriangle size={13} className="flex-shrink-0 text-[#C2410C]" />{w}
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Block title={`Secuencias · ${sheet.pages} págs.`}>
            <table className={`${TABLE} table-fixed`}>
              <thead><tr>
                <th className={`${TH} w-14`}>Sec.</th><th className={TH}>Decorado</th><th className={`${TH} w-[92px]`}>Momento</th>
                <th className={`${TH} w-14 text-right`}>Págs.</th><th className={`${TH} w-20`}>Reparto</th>
              </tr></thead>
              <tbody>
                {sheet.scenes.map((x) => (
                  <tr key={x.id}>
                    <td className={`${TD} px-2.5 py-1.5 font-semibold tabular-nums`}>{x.code}</td>
                    <td className={`${TD} px-2.5 py-1.5`}><span className="block truncate font-medium text-slate-900">{x.setting}. {x.location}</span>{x.summary && <span className="block truncate text-[12px] text-slate-500">{x.summary}</span>}</td>
                    <td className={`${TD} px-2.5`}>{x.time}{x.storyDay && <span className="block text-[11.5px] text-slate-400">{x.storyDay}</span>}</td>
                    <td className={`${TD} px-2.5 text-right tabular-nums`}>{x.pages}</td>
                    <td className={`${TD} px-2.5 tabular-nums text-slate-600`}>{x.cast.join(", ")}</td>
                  </tr>
                ))}
                {!sheet.scenes.length && <tr><td colSpan={5} className={`${TD} px-2.5 py-4 text-center text-slate-400`}>Este día aún no tiene secuencias en el plan.</td></tr>}
              </tbody>
            </table>
          </Block>

          <Block title="Reparto" hint="Si no pones una citación propia, va con la general">
            <table className={TABLE}>
              <thead><tr>
                <th className={`${TH} w-10`}>Nº</th><th className={TH}>Personaje</th><th className={TH}>Intérprete</th>
                <th className={`${TH} w-24`}>Citación</th><th className={TH}>Contacto</th>
              </tr></thead>
              <tbody>
                {sheet.cast.map((c) => (
                  <tr key={c.id}>
                    <td className={`${TD} px-2.5 tabular-nums text-slate-500`}>{c.number ?? ""}</td>
                    <td className={`${TD} px-2.5 py-1.5 font-medium text-slate-900`}>{c.name}</td>
                    <td className={`${TD} px-2.5`}>{c.actor || <span className="text-slate-300">Por decidir</span>}</td>
                    <td className={TD}><TimeInput value={day.castCalls?.[c.id] || ""} placeholder={day.callTime || "--:--"} label={`Citación de ${c.name}`} onSave={(v) => save({ [`castCalls.${c.id}`]: v })} /></td>
                    <td className={`${TD} px-2.5 text-[12px] text-slate-500`}>{[c.phone, c.email].filter(Boolean).join(" · ") || <span className="text-slate-300">Sin contacto</span>}</td>
                  </tr>
                ))}
                {!sheet.cast.length && <tr><td colSpan={5} className={`${TD} px-2.5 py-4 text-center text-slate-400`}>Nadie del reparto este día.</td></tr>}
              </tbody>
            </table>
          </Block>

          <Block title="Equipo">
            {crewGroups.length ? (
              <table className={TABLE}>
                <thead><tr><th className={TH}>Puesto</th><th className={TH}>Nombre</th><th className={`${TH} w-24`}>Citación</th><th className={TH}>Contacto</th></tr></thead>
                <tbody>
                  {crewGroups.map((g) => [
                    <tr key={g.dept}><td colSpan={4} className="border-b border-slate-100 bg-[#FAFAF9] px-2.5 py-1 text-[11.5px] font-semibold text-slate-600">{g.dept}</td></tr>,
                    ...g.people.map((c) => (
                      <tr key={c.id}>
                        <td className={`${TD} px-2.5 py-1.5 text-slate-600`}>{c.position || "—"}</td>
                        <td className={`${TD} px-2.5 font-medium text-slate-900`}>{c.name}</td>
                        <td className={TD}><TimeInput value={day.crewCalls?.[c.id] || ""} placeholder={day.callTime || "--:--"} label={`Citación de ${c.name}`} onSave={(v) => save({ [`crewCalls.${c.id}`]: v })} /></td>
                        <td className={`${TD} px-2.5 text-[12px] text-slate-500`}>{[c.phone, c.email].filter(Boolean).join(" · ") || <span className="text-slate-300">Sin contacto</span>}</td>
                      </tr>
                    )),
                  ])}
                </tbody>
              </table>
            ) : <p className="px-3 py-4 text-center text-[12.5px] text-slate-400">Añade el equipo en <Link href={`/slate/${draftId}/equipo`} className="font-medium text-slate-700 underline-offset-2 hover:underline">Equipo</Link>.</p>}
          </Block>
        </div>

        <div className="space-y-5">
          <SentStatus day={day} sheet={sheet} />

          <Block title="Dónde">
            {sheet.locations.length ? sheet.locations.map((l) => (
              <LocationCard key={l.id} draftId={draftId} loc={l} />
            )) : <p className="px-3 py-4 text-center text-[12.5px] text-slate-400">Sin localizaciones este día.</p>}
          </Block>

          {sheet.needs.length > 0 && (
            <Block title="Preparado para el día">
              <div className="divide-y divide-slate-100">
                {sheet.needs.map((n) => (
                  <div key={n.label} className="px-3 py-2">
                    <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600"><span className="h-2 w-2 rounded-[2px]" style={{ background: n.color }} />{n.label}</p>
                    <p className="mt-0.5 text-[12.5px] text-slate-800">{n.items.join(", ")}</p>
                  </div>
                ))}
              </div>
            </Block>
          )}

          <Block title="Notas">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (day.sheetNotes || "") && save({ sheetNotes: notes })}
              placeholder="Seguridad, transporte, catering, vestuario de calle…" rows={4}
              className="block w-full resize-y bg-transparent px-3 py-2.5 text-[13px] text-slate-900 outline-none placeholder:text-slate-300" />
          </Block>

          {sheet.next && (
            <Block title={`Avance · día ${sheet.next.dayNumber}`} hint={sheet.next.date ? longDate(sheet.next.date) : undefined}>
              <div className="divide-y divide-slate-100">
                {sheet.next.scenes.map((x) => (
                  <div key={x.code} className="flex items-center gap-2.5 px-3 py-1.5 text-[12.5px]">
                    <span className="w-10 font-semibold tabular-nums text-slate-900">{x.code}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-700">{x.heading}</span>
                    <span className="tabular-nums text-slate-500">{x.pages}</span>
                  </div>
                ))}
                {!sheet.next.scenes.length && <p className="px-3 py-3 text-center text-[12.5px] text-slate-400">Sin secuencias todavía.</p>}
              </div>
            </Block>
          )}
        </div>
      </div>
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-baseline gap-2 border-b border-slate-200 bg-[#FAFAF9] px-3 py-2">
        <h2 className="text-[12.5px] font-semibold text-slate-900">{title}</h2>
        {hint && <span className="truncate text-[11.5px] text-slate-400">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function LocationCard({ draftId, loc }: { draftId: string; loc: CallSheet["locations"][number] }) {
  const save = (patch: Record<string, string>) => updateSlateItem(draftId, loc.id, patch).catch(() => toast.error("No se ha podido guardar"));
  const row = (label: string, key: "parking" | "hospital", value: string, ph: string) => (
    <label className="flex items-center gap-2 text-[12px]">
      <span className="w-[86px] flex-shrink-0 text-slate-500">{label}</span>
      <input key={value} defaultValue={value} placeholder={ph} onBlur={(e) => e.target.value.trim() !== value && save({ [key]: e.target.value.trim() })}
        className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 text-[12.5px] text-slate-900 outline-none placeholder:text-slate-300 hover:border-slate-200 focus:border-[#E2762D]" />
    </label>
  );
  return (
    <div className="border-b border-slate-100 px-3 py-2.5 last:border-b-0">
      <div className="flex items-start gap-2">
        <MapPin size={13} className="mt-0.5 flex-shrink-0 text-slate-400" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-900">{loc.name}</p>
          <p className="text-[12px] text-slate-500">{loc.address || "Sin dirección"}{loc.contact ? ` · ${loc.contact}` : ""}</p>
        </div>
        {loc.mapUrl && <a href={loc.mapUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900">Mapa <ExternalLink size={11} /></a>}
      </div>
      <div className="mt-1.5 space-y-0.5 pl-5">
        {row("Aparcamiento", "parking", loc.parking, "Dónde dejar los vehículos")}
        {row("Hospital", "hospital", loc.hospital, "El más cercano")}
      </div>
    </div>
  );
}

// ── Estado del envío ─────────────────────────────────────────────────────────

interface Published { sheet: CallSheet; sentByName: string; sentAt?: { toDate: () => Date }; recipients: Record<string, { name: string; role: string; call: string; confirmedAt: unknown }> }

function SentStatus({ day, sheet }: { day: DayItem; sheet: CallSheet }) {
  const [pub, setPub] = useState<Published | null>(null);
  useEffect(() => {
    setPub(null);
    if (!day.sheetToken) return;
    return onSnapshot(doc(db, "slateCallSheets", day.sheetToken), (s) => setPub(s.exists() ? (s.data() as Published) : null), () => setPub(null));
  }, [day.sheetToken]);
  if (!day.sheetToken || !pub) return null;
  const list = Object.values(pub.recipients || {}).sort((a, b) => Number(!!b.confirmedAt) - Number(!!a.confirmedAt) || a.name.localeCompare(b.name));
  const ok = list.filter((r) => r.confirmedAt).length;
  const changed = digest(pub.sheet) !== digest(sheet);
  const when = pub.sentAt?.toDate();
  return (
    <Block title="Enviada" hint={when ? new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(when) : undefined}>
      <div className="px-3 pb-1 pt-2.5">
        <div className="flex items-baseline justify-between">
          <p className="text-[13px] text-slate-700"><span className="font-semibold text-slate-900">{ok} de {list.length}</span> han confirmado</p>
          <a href={`/orden/${day.sheetToken}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900">Ver enlace <ExternalLink size={11} /></a>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#E2762D]" style={{ width: `${list.length ? (ok / list.length) * 100 : 0}%` }} /></div>
        {changed && <p className="mt-2.5 rounded-md bg-[#FFF8F3] px-2.5 py-1.5 text-[12px] text-[#8A3C17]">Has cambiado la orden desde el envío. Vuelve a enviarla para que les llegue la versión nueva.</p>}
      </div>
      <ul className="max-h-[220px] overflow-y-auto py-1">
        {list.map((r, i) => (
          <li key={i} className="flex items-center gap-2 px-3 py-1 text-[12.5px]">
            <span className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full ${r.confirmedAt ? "bg-[#E2762D] text-white" : "border border-slate-300"}`}>{r.confirmedAt ? <Check size={10} strokeWidth={3} /> : null}</span>
            <span className="min-w-0 flex-1 truncate text-slate-800">{r.name}<span className="text-slate-400"> · {r.role}</span></span>
            <span className="tabular-nums text-slate-500">{r.call}</span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ── Enviar ───────────────────────────────────────────────────────────────────

function SendModal({ open, onClose, draftId, day, sheet }: { open: boolean; onClose: () => void; draftId: string; day: DayItem; sheet: CallSheet }) {
  const all = useMemo(() => sheetRecipients(sheet), [sheet]);
  const withEmail = all.filter((r) => r.email);
  const without = all.filter((r) => !r.email);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => { if (open) { setChosen(new Set(withEmail.map((r) => r.id))); setMessage(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const send = async () => {
    const recipients = withEmail.filter((r) => chosen.has(r.id));
    if (!recipients.length) return;
    setSending(true);
    try {
      const r = await sendCallSheet({ draftId, dayId: day.id, sheet, recipients, message });
      toast.success(`Orden enviada a ${r.sent} ${r.sent === 1 ? "persona" : "personas"}`);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const row = (r: SheetRecipient, disabled = false) => (
    <label key={`${r.kind}${r.id}`} className={`flex items-center gap-2.5 px-1 py-1.5 text-[13px] ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" disabled={disabled} checked={!disabled && chosen.has(r.id)} onChange={() => toggle(r.id)} className="h-3.5 w-3.5 accent-[#E2762D]" />
      <span className="min-w-0 flex-1 truncate"><span className="font-medium text-slate-900">{r.name}</span><span className="text-slate-400"> · {r.role}</span></span>
      <span className="text-[12px] tabular-nums text-slate-500">{disabled ? "Sin email" : r.call || "—"}</span>
    </label>
  );

  return (
    <SlateModal open={open} onClose={onClose} eyebrow={`Día ${sheet.dayNumber} · ${longDate(sheet.date) || "sin fecha"}`} title="Enviar la orden de rodaje" width="max-w-lg"
      footer={<><span className="mr-auto text-[12px] text-slate-500">{chosen.size} de {withEmail.length} seleccionadas</span>
        <button onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] font-medium text-slate-600 hover:bg-slate-100">Cancelar</button>
        <ModalPrimary onClick={send} loading={sending} disabled={!chosen.size}><Send size={13} /> Enviar</ModalPrimary></>}>
      <p className="mb-3 text-[12.5px] leading-relaxed text-slate-500">Cada persona recibe un email con su citación y un enlace para ver la orden en el móvil y confirmar que la tiene.</p>
      <div className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 px-2">
        {withEmail.map((r) => row(r))}
        {without.map((r) => row(r, true))}
        {!all.length && <p className="py-4 text-center text-[12.5px] text-slate-400">No hay reparto ni equipo para este día.</p>}
      </div>
      {without.length > 0 && <p className="mt-2 text-[12px] text-slate-500">Para incluir a quien no tiene email, añádelo en Personajes o en Equipo.</p>}
      <div className="mt-4">
        <ModalLabel>Mensaje (opcional)</ModalLabel>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} placeholder="Algo que todos deban saber antes de mañana"
          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-[13px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15" />
      </div>
    </SlateModal>
  );
}
