"use client";

// ─── Panel de coordinación ───────────────────────────────────────────────────
// Lo que coordinación necesita ver al empezar el día: qué pasa esta semana
// (incorporaciones, bajas, eventos del calendario), qué queda pendiente
// (altas por aprobar, fichas sin completar, documentación) y cómo va el
// control horario de hoy.

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { ClipboardCheck, FolderDown, Plus, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { auth, db } from "@/lib/firebase";
import { Page, PageHeader, PageLoading, buttonClass } from "@/components/ds";
import { DEFAULT_CERT_MONTHS, expiryIssues, expiryText } from "@/lib/team/docExpiry";

type CrewSection = "technical" | "cast" | "specialists";

interface CrewMember {
  id: string;
  crewNumber: string;
  section: CrewSection;
  name: string;
  role: string;
  department: string;
  status: "active" | "inactive" | "pending";
  approvalStatus?: string;
  startDate?: string;
  endDateApprox?: string;
  docs: number;
  formSent: boolean;
  phone?: string;
  dniExpiry?: string;
  drivingExpiry?: string;
  sexOffencesIssued?: string;
}

interface AgendaItem {
  date: string;
  kind: "join" | "leave" | "event";
  label: string;
  detail: string;
  href?: string;
}

const REQUIRED_DOC_KEYS = ["photoAccreditation", "dniFront", "dniBack", "drivingFront", "drivingBack", "bankCertificate"] as const;
const REQUIRED_DOC_COUNT = REQUIRED_DOC_KEYS.length;
const EVENT_LABEL: Record<string, string> = {
  scene: "Escena", location: "Localización", note: "Nota", milestone: "Hito", crew_join: "Incorporación", crew_leave: "Baja",
};

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDaysISO = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayLabel = (iso: string) => {
  const t = todayISO();
  if (iso === t) return "Hoy";
  if (iso === addDaysISO(t, 1)) return "Mañana";
  const d = new Date(iso + "T12:00:00");
  const s = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "").replace(/\./g, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function TeamPanelPage() {
  const { id } = useParams() as { id: string };
  const [loading, setLoading] = useState(true);
  const [crew, setCrew] = useState<CrewMember[]>([]);
  const [certMonths, setCertMonths] = useState(DEFAULT_CERT_MONTHS);
  const [events, setEvents] = useState<{ date: string; endDate?: string; category: string; title: string; location?: string }[]>([]);
  const [timesheet, setTimesheet] = useState<{ sent: boolean; recipients: number; responded: number; waiting: string[]; ausencias: number } | null>(null);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) return;
      try {
        const today = todayISO();
        const [crewSnap, eventsSnap, daySnap, formsSnap, formCfgSnap] = await Promise.all([
          getDocs(collection(db, `projects/${id}/crew`)),
          getDocs(query(collection(db, `projects/${id}/calendarEvents`), where("date", ">=", addDaysISO(today, -30)))).catch(() => null),
          getDoc(doc(db, `projects/${id}/horario`, today)).catch(() => null),
          getDocs(query(collection(db, `projects/${id}/horarioForms`), where("date", "==", today))).catch(() => null),
          getDoc(doc(db, `projects/${id}/teamConfig`, "formConfig")).catch(() => null),
        ]);
        setCertMonths(Number(formCfgSnap?.data()?.certMonths) || DEFAULT_CERT_MONTHS);
        setCrew(crewSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            crewNumber: v.crewNumber || "",
            section: v.section || "technical",
            name: [v.firstName || v.name, v.lastName1, v.lastName2].filter(Boolean).join(" "),
            role: v.role || "",
            department: v.department || "",
            status: v.status || "active",
            approvalStatus: v.approvalStatus,
            startDate: v.startDate || "",
            endDateApprox: v.endDateApprox || "",
            docs: REQUIRED_DOC_KEYS.filter((k) => v.documents?.[k]).length,
            formSent: !!v.formSentAt,
            phone: v.phone || "",
            dniExpiry: v.dniExpiry || "",
            drivingExpiry: v.drivingExpiry || "",
            sexOffencesIssued: v.sexOffencesIssued || "",
          };
        }));
        setEvents((eventsSnap?.docs || []).map((d) => d.data() as any));
        if (daySnap?.exists()) {
          const day = daySnap.data();
          const forms = (formsSnap?.docs || []).map((f) => f.data());
          const responded = forms.filter((f) => f.submittedAt).length;
          setTimesheet({
            sent: day.status === "sent", recipients: (day.recipients || []).length, responded,
            waiting: forms.filter((f) => !f.submittedAt).map((f) => f.recipientName || "").filter(Boolean).sort((a, b) => a.localeCompare(b)),
            ausencias: forms.filter((f) => f.submittedAt && f.ausencia).length,
          });
        }
      } catch (e) {
        console.error("Error cargando el panel de equipo:", e);
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [id]);

  const today = todayISO();
  const horizon = addDaysISO(today, 13);
  const live = crew.filter((m) => m.status !== "inactive");
  const person = (m: CrewMember) => `/project/${id}/team/crew/${m.id}`;

  // Movimientos de las dos próximas semanas, agrupados por día.
  const agenda = useMemo(() => {
    const items: AgendaItem[] = [];
    const who = (m: CrewMember) => [m.role, m.department].filter(Boolean).join(" · ");
    for (const m of crew) {
      if (m.startDate && m.startDate >= today && m.startDate <= horizon)
        items.push({ date: m.startDate, kind: "join", label: m.name, detail: who(m), href: person(m) });
      if (m.endDateApprox && m.status !== "inactive" && m.endDateApprox >= today && m.endDateApprox <= horizon)
        items.push({ date: m.endDateApprox, kind: "leave", label: m.name, detail: who(m), href: person(m) });
    }
    for (const e of events) {
      if (e.category === "crew_join" || e.category === "crew_leave") continue; // ya salen de las fechas de la ficha
      const end = e.endDate || e.date;
      if (end < today || e.date > horizon) continue;
      items.push({ date: e.date < today ? today : e.date, kind: "event", label: e.title, detail: [EVENT_LABEL[e.category] || "Evento", e.location].filter(Boolean).join(" · "), href: `/project/${id}/team/calendar` });
    }
    items.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
    const days = new Map<string, AgendaItem[]>();
    for (const it of items) days.set(it.date, [...(days.get(it.date) || []), it]);
    return [...days.entries()];
  }, [crew, events, today, horizon, id]);

  const onSet = live.filter((m) => m.status === "active" && (!m.startDate || m.startDate <= today) && (!m.endDateApprox || m.endDateApprox >= today));
  const joins = crew.filter((m) => m.startDate && m.startDate >= today && m.startDate <= horizon).length;
  const leaves = live.filter((m) => m.endDateApprox && m.endDateApprox >= today && m.endDateApprox <= horizon).length;

  // Lo que hay que resolver, persona a persona.
  const todo: { key: string; title: string; href: string; people: { m: CrewMember; note: ReactNode }[] }[] = [
    { key: "approve", title: "Altas por aprobar", href: `/project/${id}/team/approvals`,
      people: crew.filter((m) => m.approvalStatus === "pending_approval").map((m) => ({ m, note: "Revisar" })) },
    { key: "send", title: "Ficha de alta sin enviar", href: `/project/${id}/team/crew?f=pending`,
      people: live.filter((m) => m.status === "pending" && !m.formSent).map((m) => ({ m, note: m.startDate ? `alta ${new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(new Date(m.startDate + "T12:00:00")).replace(".", "")}` : "" })) },
    { key: "wait", title: "Ficha enviada, sin completar", href: `/project/${id}/team/crew?f=pending`,
      people: live.filter((m) => m.status === "pending" && m.formSent).map((m) => ({ m, note: "Esperando" })) },
    { key: "docs", title: "Documentación incompleta", href: `/project/${id}/team/crew?f=missing`,
      people: live.filter((m) => m.docs < REQUIRED_DOC_COUNT).sort((a, b) => a.docs - b.docs).map((m) => ({ m, note: <DocBar n={m.docs} /> })) },
    { key: "expiry", title: "Documentos que caducan", href: `/project/${id}/team/crew?f=expiry`,
      people: live.map((m) => ({ m, ex: expiryIssues(m, today, certMonths) })).filter((x) => x.ex.length).sort((a, b) => a.ex[0].days - b.ex[0].days)
        .map(({ m, ex }) => ({ m, note: <span className={ex[0].kind === "expired" ? "text-red-600" : "text-amber-700"}>{expiryText(ex[0]).replace(" durante el contrato", " en rodaje").replace("Certificado de delitos sexuales", "Cert. delitos sexuales")}</span> })) },
    { key: "phone", title: "Sin teléfono", href: `/project/${id}/team/crew`,
      people: live.filter((m) => !m.phone).map((m) => ({ m, note: "" })) },
  ].filter((g) => g.people.length > 0);
  const todoTotal = todo.reduce((s, g) => s + g.people.length, 0);

  if (loading) return <PageLoading />;

  const iconLink = "flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-slate-900";
  const cell = "min-w-0 px-4 py-3 text-left transition-colors hover:bg-[#FAFAFA]";

  return (
    <Page>
      <PageHeader
        title={<>Panel de coordinación</>}
        actions={
          <>
            <Link href={`/project/${id}/team/approvals`} className={iconLink} title="Aprobaciones de altas" aria-label="Aprobaciones de altas"><ClipboardCheck size={17} /></Link>
            <Link href={`/project/${id}/team/document-center`} className={iconLink} title="Centro de documentación" aria-label="Centro de documentación"><FolderDown size={17} /></Link>
            <Link href={`/project/${id}/team/config`} className={iconLink} title="Configuración de equipo" aria-label="Configuración de equipo"><Settings size={17} /></Link>
            <Link href={`/project/${id}/team/crew`} className={buttonClass("primary")}><Plus size={14} /> Añadir miembro</Link>
          </>
        }
      />

      {/* Hoy */}
      <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-200 lg:grid-cols-4">
        <Link href={`/project/${id}/team/crew`} className={cell}>
          <span className="block text-xs text-slate-500">En producción hoy</span>
          <span className="mt-0.5 block text-xl font-semibold tabular-nums text-slate-900">{onSet.length}</span>
          <span className="block truncate text-xs text-slate-400">{live.length} en el equipo</span>
        </Link>
        <Link href={`/project/${id}/team/timesheet`} className={`${cell} border-l border-slate-200`}>
          <span className="block text-xs text-slate-500">Fichaje de hoy</span>
          {timesheet?.sent ? (
            <>
              <span className="mt-0.5 block text-xl font-semibold tabular-nums text-slate-900">{timesheet.responded}<span className="text-sm font-normal text-slate-400"> / {timesheet.recipients}</span></span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-slate-100">
                <span className="block h-full bg-[#6BA319]" style={{ width: `${timesheet.recipients ? Math.round((timesheet.responded / timesheet.recipients) * 100) : 0}%` }} />
              </span>
            </>
          ) : (
            <>
              <span className="mt-0.5 block text-xl font-semibold text-slate-300">—</span>
              <span className={`block truncate text-xs ${timesheet ? "text-amber-700" : "text-slate-400"}`}>{timesheet ? "Preparada, sin enviar" : "Sin jornada"}</span>
            </>
          )}
        </Link>
        <a href="#movimientos" className={`${cell} border-t border-slate-200 lg:border-l lg:border-t-0`}>
          <span className="block text-xs text-slate-500">Movimientos 14 días</span>
          <span className="mt-0.5 block text-xl font-semibold tabular-nums text-slate-900">{joins + leaves}</span>
          <span className="block truncate text-xs text-slate-400">{joins} {joins === 1 ? "entra" : "entran"} · {leaves} {leaves === 1 ? "sale" : "salen"}</span>
        </a>
        <a href="#pendiente" className={`${cell} border-l border-t border-slate-200 lg:border-t-0`}>
          <span className="block text-xs text-slate-500">Por resolver</span>
          <span className={`mt-0.5 block text-xl font-semibold tabular-nums ${todoTotal ? "text-amber-700" : "text-slate-900"}`}>{todoTotal}</span>
          <span className="block truncate text-xs text-slate-400">{todoTotal ? `${todo.length} ${todo.length === 1 ? "tema" : "temas"}` : "Todo al día"}</span>
        </a>
      </div>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-2">
        {/* Movimientos */}
        <section id="movimientos" className="min-w-0 scroll-mt-24">
          <Heading title="Próximas dos semanas" link={{ href: `/project/${id}/team/calendar`, label: "Calendario" }} />
          {agenda.length === 0 ? (
            <Empty>Sin incorporaciones, salidas ni eventos</Empty>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200">
              {agenda.map(([date, items]) => (
                <div key={date} className="grid grid-cols-[96px_minmax(0,1fr)] border-b border-slate-100 last:border-0">
                  <div className={`whitespace-nowrap border-r border-slate-100 px-3 py-2 text-xs ${date === today ? "font-semibold text-slate-900" : "text-slate-500"}`}>{dayLabel(date)}</div>
                  <ul className="divide-y divide-slate-100">
                    {items.map((a, i) => (
                      <li key={i}>
                        <Link href={a.href || "#"} className="flex items-center gap-2.5 px-3 py-2 text-[13px] hover:bg-[#FAFAFA]">
                          <span className={`w-11 flex-shrink-0 rounded px-1 py-px text-center text-[11px] font-medium ${a.kind === "join" ? "bg-[#6BA319]/10 text-[#4C7A0F]" : a.kind === "leave" ? "bg-[#E2762D]/10 text-[#B4561A]" : "bg-slate-100 text-slate-500"}`}>
                            {a.kind === "join" ? "Entra" : a.kind === "leave" ? "Sale" : "Evento"}
                          </span>
                          <span className="flex-shrink-0 font-medium text-slate-900">{a.label}</span>
                          <span className="truncate text-xs text-slate-400">{a.detail}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-8">
          {/* Fichaje */}
          {timesheet?.sent && (
            <section>
              <Heading title="Fichaje de hoy" link={{ href: `/project/${id}/team/timesheet`, label: "Control horario" }} />
              <div className="rounded-lg border border-slate-200 px-4 py-3 text-[13px]">
                {timesheet.waiting.length === 0 ? (
                  <p className="text-slate-600">Han respondido todos{timesheet.ausencias ? ` · ${timesheet.ausencias} con ausencia` : ""}.</p>
                ) : (
                  <>
                    <p className="text-xs text-slate-500">Sin responder · {timesheet.waiting.length}</p>
                    <p className="mt-1 leading-relaxed text-slate-800">{timesheet.waiting.slice(0, 12).join(", ")}{timesheet.waiting.length > 12 ? ` y ${timesheet.waiting.length - 12} más` : ""}</p>
                  </>
                )}
              </div>
            </section>
          )}

          {/* Por resolver */}
          <section id="pendiente" className="scroll-mt-24">
            <Heading title="Por resolver" />
            {todo.length === 0 ? (
              <Empty>Nada pendiente. Fichas y documentación al día.</Empty>
            ) : (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                {todo.map((g) => (
                  <div key={g.key} className="border-b border-slate-200 last:border-0">
                    <Link href={g.href} className="flex items-center justify-between bg-[#FAFAFA] px-4 py-1.5 text-xs text-slate-500 hover:text-slate-900">
                      <span className="font-medium">{g.title}</span>
                      <span className="tabular-nums">{g.people.length}</span>
                    </Link>
                    <ul className="divide-y divide-slate-100">
                      {g.people.slice(0, 4).map(({ m, note }) => (
                        <li key={m.id}>
                          <Link href={person(m)} className="flex items-center gap-2 px-4 py-1.5 text-[13px] hover:bg-[#FAFAFA]">
                            <span className="flex-shrink-0 text-slate-900">{m.name}</span>
                            <span className="truncate text-xs text-slate-400">{m.role}</span>
                            <span className="ml-auto flex-shrink-0 text-xs text-slate-500">{note}</span>
                          </Link>
                        </li>
                      ))}
                      {g.people.length > 4 && (
                        <li><Link href={g.href} className="block px-4 py-1.5 text-xs text-slate-500 hover:text-slate-900">Ver {g.people.length - 4} más</Link></li>
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </Page>
  );
}

function Heading({ title, link }: { title: string; link?: { href: string; label: string } }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <h2 className="text-[13px] font-semibold text-slate-900">{title}</h2>
      {link && <Link href={link.href} className="text-xs text-slate-500 hover:text-slate-900">{link.label}</Link>}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-slate-200 px-4 py-8 text-center text-[13px] text-slate-500">{children}</p>;
}

function DocBar({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex gap-px">
        {Array.from({ length: REQUIRED_DOC_COUNT }, (_, k) => <span key={k} className={`h-2.5 w-1.5 rounded-[1px] ${k < n ? "bg-amber-500" : "bg-slate-200"}`} />)}
      </span>
      <span className="tabular-nums">{n}/{REQUIRED_DOC_COUNT}</span>
    </span>
  );
}
