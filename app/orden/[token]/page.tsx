"use client";

// ─── Hoja de rodaje en el móvil ──────────────────────────────────────────────
// Lo que abre cada persona desde el email: su citación grande arriba, el botón
// para confirmar que la tiene y, debajo, la hoja entera pensada para leerse de
// pie en el set. Sin cuenta: el enlace lleva su clave personal.

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Check, ChevronRight, FileDown, MapPin, Phone, Sun } from "lucide-react";
import { longDate, type CallSheet } from "@/lib/slate/callSheet";

interface Data {
  sheet: CallSheet;
  message: string;
  sentByName: string;
  sentAt: string | null;
  me: { id: string; kind: string; name: string; role: string; call: string; confirmed: boolean } | null;
}

export default function OrdenPublica() {
  const { token } = useParams<{ token: string }>();
  const p = useSearchParams().get("p") || "";
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/slate/callsheet/${token}?p=${encodeURIComponent(p)}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "No se ha podido abrir la orden"); setData(j); })
      .catch((e) => setError(e.message));
  }, [token, p]);

  const confirm = async () => {
    setConfirming(true);
    try {
      const r = await fetch(`/api/slate/callsheet/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ p }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se ha podido confirmar");
      setData((d) => d && d.me ? { ...d, me: { ...d.me, confirmed: true } } : d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setConfirming(false);
    }
  };

  const pdf = async () => {
    if (!data) return;
    setPdfBusy(true);
    try {
      const { callSheetPdf } = await import("@/lib/slate/callSheetPdf");
      (await callSheetPdf(data.sheet)).save(`${data.sheet.project} - Orden de rodaje dia ${data.sheet.dayNumber}.pdf`);
    } finally {
      setPdfBusy(false);
    }
  };

  if (!data) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#121212] px-6 text-center">
        <img src="/logo-slate-white.svg" alt="Slate" className="h-6 opacity-80" />
        <p className="mt-6 text-[14px] text-white/60">{error || "Abriendo la orden…"}</p>
      </main>
    );
  }

  const s = data.sheet;
  const me = data.me;
  const myCall = me?.call || s.callTime;
  const crewGroups: { dept: string; people: CallSheet["crew"] }[] = [];
  for (const c of s.crew) { if (crewGroups.at(-1)?.dept !== c.department) crewGroups.push({ dept: c.department, people: [] }); crewGroups.at(-1)!.people.push(c); }

  return (
    <main className="min-h-[100dvh] bg-[#F4F4F2] pb-10 text-slate-900">
      {/* Cabecera */}
      <header className="bg-[#121212] px-5 pb-6 pt-5 text-white">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between">
            <img src="/logo-slate-white.svg" alt="Slate" className="h-4 opacity-70" />
            <span className="text-[12px] text-white/50">Día {s.dayNumber} de {s.totalDays}</span>
          </div>
          <p className="mt-5 text-[13px] font-medium text-white/60">{s.project}</p>
          <p className="text-[15px] first-letter:uppercase text-white">{longDate(s.date) || "Fecha por confirmar"}</p>

          <div className="mt-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">{me ? `Tu citación, ${me.name.split(" ")[0]}` : "Citación general"}</p>
            <p className="mt-1 text-[56px] font-bold leading-none tabular-nums text-[#EE9A5E]">{myCall || "--:--"}</p>
            {s.place && <p className="mt-2 text-[14px] text-white/80">{s.place}</p>}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-white/10 text-center">
            <Fact label="General" value={s.callTime || "—"} />
            <Fact label="Fin" value={s.wrapTime || "—"} />
            <Fact label="Páginas" value={s.pages} />
          </div>

          {me && (
            me.confirmed ? (
              <p className="mt-5 flex h-12 items-center justify-center gap-2 rounded-xl bg-white/[0.08] text-[14px] font-medium text-white/80"><Check size={16} className="text-[#EE9A5E]" strokeWidth={3} /> Confirmado. Nos vemos en el set</p>
            ) : (
              <button onClick={confirm} disabled={confirming}
                className="mt-5 h-12 w-full rounded-xl bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] text-[15px] font-semibold text-white shadow-[0_6px_20px_-6px_rgba(226,118,45,0.6)] active:brightness-95 disabled:opacity-60">
                {confirming ? "Confirmando…" : "Confirmar que la he recibido"}
              </button>
            )
          )}
          {error && <p className="mt-2 text-center text-[13px] text-[#F59E8B]">{error}</p>}
        </div>
      </header>
      <div className="h-[2px] bg-gradient-to-r from-[#EE9A5E] to-[#E2762D]" />

      <div className="mx-auto max-w-lg space-y-3 px-3 pt-3">
        {data.message && (
          <Card title={data.sentByName ? `Mensaje de ${data.sentByName}` : "Mensaje"}>
            <p className="whitespace-pre-line px-4 py-3 text-[14px] leading-relaxed text-slate-800">{data.message}</p>
          </Card>
        )}

        {s.warnings.length > 0 && (
          <Card title="A tener en cuenta">
            <ul className="divide-y divide-slate-100">{s.warnings.map((w, i) => <li key={i} className="px-4 py-2.5 text-[13.5px] text-slate-700">{w}</li>)}</ul>
          </Card>
        )}

        {s.locations.length > 0 && (
          <Card title="Dónde">
            <div className="divide-y divide-slate-100">
              {s.locations.map((l) => (
                <div key={l.id} className="px-4 py-3">
                  <p className="text-[15px] font-semibold">{l.name}</p>
                  {l.address && <p className="mt-0.5 text-[13.5px] text-slate-600">{l.address}</p>}
                  {(l.parking || l.hospital || l.contact) && (
                    <dl className="mt-2 space-y-1 text-[13px]">
                      {l.parking && <Row label="Aparcamiento" value={l.parking} />}
                      {l.hospital && <Row label="Hospital" value={l.hospital} />}
                      {l.contact && <Row label="Contacto" value={l.contact} />}
                    </dl>
                  )}
                  {l.mapUrl && (
                    <a href={l.mapUrl} target="_blank" rel="noreferrer" className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-[14px] font-medium text-slate-800 active:bg-slate-50">
                      <MapPin size={15} /> Cómo llegar
                    </a>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        {s.sun && (
          <Card title="Luz">
            <div className="flex items-center gap-3 px-4 py-3">
              <Sun size={18} className="text-[#E2762D]" />
              <p className="text-[14px] tabular-nums">Sale a las <b>{s.sun.sunrise}</b> y se pone a las <b>{s.sun.sunset}</b></p>
            </div>
          </Card>
        )}

        <Card title={`Secuencias · ${s.pages} págs.`}>
          <div className="divide-y divide-slate-100">
            {s.scenes.map((x) => (
              <div key={x.id} className="flex gap-3 px-4 py-2.5">
                <span className="w-9 flex-shrink-0 text-[15px] font-bold tabular-nums">{x.code}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{x.setting}. {x.location}</p>
                  <p className="text-[12.5px] text-slate-500">{[x.time, x.storyDay, x.cast.length ? `Reparto ${x.cast.join(", ")}` : ""].filter(Boolean).join(" · ")}</p>
                  {x.summary && <p className="mt-0.5 text-[13px] text-slate-600">{x.summary}</p>}
                </div>
                <span className="text-[13px] tabular-nums text-slate-500">{x.pages}</span>
              </div>
            ))}
            {!s.scenes.length && <p className="px-4 py-4 text-center text-[13px] text-slate-400">Sin secuencias.</p>}
          </div>
        </Card>

        {s.cast.length > 0 && (
          <Card title="Reparto">
            <div className="divide-y divide-slate-100">
              {s.cast.map((c) => <Person key={c.id} me={me?.kind === "cast" && me.id === c.id} lead={c.number != null ? String(c.number) : ""} name={c.actor || c.name} sub={c.actor ? c.name : ""} call={c.call} phone={c.phone} />)}
            </div>
          </Card>
        )}

        {crewGroups.length > 0 && (
          <Card title="Equipo">
            {crewGroups.map((g) => (
              <div key={g.dept}>
                <p className="border-b border-slate-100 bg-[#FAFAF9] px-4 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">{g.dept}</p>
                <div className="divide-y divide-slate-100">
                  {g.people.map((c) => <Person key={c.id} me={me?.kind === "crew" && me.id === c.id} name={c.name} sub={c.position} call={c.call} phone={c.phone} />)}
                </div>
              </div>
            ))}
          </Card>
        )}

        {s.needs.length > 0 && (
          <Card title="Preparado para el día">
            <div className="divide-y divide-slate-100">
              {s.needs.map((n) => (
                <div key={n.label} className="px-4 py-2.5">
                  <p className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500"><span className="h-2 w-2 rounded-[2px]" style={{ background: n.color }} />{n.label}</p>
                  <p className="mt-0.5 text-[13.5px]">{n.items.join(", ")}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {s.notes && (
          <Card title="Notas">
            <p className="whitespace-pre-line px-4 py-3 text-[14px] leading-relaxed text-slate-800">{s.notes}</p>
          </Card>
        )}

        {s.next && s.next.scenes.length > 0 && (
          <Card title={`Avance · día ${s.next.dayNumber}`}>
            <div className="divide-y divide-slate-100">
              {s.next.scenes.map((x) => (
                <div key={x.code} className="flex gap-3 px-4 py-2 text-[13.5px]">
                  <span className="w-9 font-semibold tabular-nums">{x.code}</span>
                  <span className="min-w-0 flex-1 text-slate-700">{x.heading}</span>
                  <span className="tabular-nums text-slate-500">{x.pages}</span>
                </div>
              ))}
            </div>
          </Card>
        )}

        <button onClick={pdf} disabled={pdfBusy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-[14px] font-medium text-slate-800 active:bg-slate-50 disabled:opacity-60">
          <FileDown size={16} /> {pdfBusy ? "Generando…" : "Descargar PDF"}
        </button>
        <p className="pt-2 text-center text-[11.5px] text-slate-400">Hecho con Slate</p>
      </div>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[#121212] px-2 py-2.5">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/40">{label}</p>
      <p className="mt-0.5 text-[16px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-slate-200/70">
      <h2 className="border-b border-slate-100 px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-500">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex gap-2"><dt className="w-24 flex-shrink-0 text-slate-500">{label}</dt><dd className="min-w-0 flex-1 text-slate-800">{value}</dd></div>;
}

function Person({ me, lead, name, sub, call, phone }: { me: boolean; lead?: string; name: string; sub: string; call: string; phone: string }) {
  const body = (
    <>
      {lead !== undefined && <span className="w-6 text-[13px] font-semibold tabular-nums text-slate-400">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{name}{me && <span className="ml-1.5 rounded bg-[#FDEBDD] px-1.5 py-px text-[11px] font-semibold text-[#B45A1E]">Tú</span>}</span>
        {sub && <span className="block truncate text-[12.5px] text-slate-500">{sub}</span>}
      </span>
      <span className="text-[14px] font-semibold tabular-nums">{call}</span>
      {phone ? <Phone size={14} className="text-slate-400" /> : <ChevronRight size={14} className="invisible" />}
    </>
  );
  const cls = `flex items-center gap-3 px-4 py-2.5 ${me ? "bg-[#FFF8F3]" : ""}`;
  return phone ? <a href={`tel:${phone.replace(/\s+/g, "")}`} className={`${cls} active:bg-slate-50`}>{body}</a> : <div className={cls}>{body}</div>;
}
