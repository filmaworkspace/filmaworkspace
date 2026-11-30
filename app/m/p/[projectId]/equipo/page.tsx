"use client";

// Equipo de un proyecto en el móvil: el crew por departamentos, con llamada y
// email a un toque, y lo próximo del calendario de producción.

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { CalendarDays, ChevronRight, Mail, Phone, QrCode, Search } from "lucide-react";
import Link from "next/link";
import { canScanAccreditations } from "@/components/mobile/roles";
import { db } from "@/lib/firebase";
import { PullToRefresh } from "@/components/mobile/gestures";
import { Card, Empty, SectionTitle } from "@/components/mobile/ui";
import { ENV_COLOR, MobileHeader, NoProjectAccess, ProjectSkeleton, useMobileProject } from "@/components/mobile/project";
import { useParams } from "next/navigation";

interface Person { id: string; name: string; role: string; department: string; phone: string; email: string; status: string }
interface Event { id: string; date: string; endDate?: string; title: string; category: string; time?: string; who?: string; where?: string }

const CATEGORY: Record<string, string> = { crew_join: "Alta", crew_leave: "Baja", scene: "Escena", location: "Localización", note: "Nota", milestone: "Hito" };
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dayLabel = (s: string) => {
  const d = new Date(`${s}T12:00:00`), t = new Date(`${todayIso()}T12:00:00`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
};

export default function MobileTeam() {
  const { projectId } = useParams() as { projectId: string };
  const mp = useMobileProject(projectId);
  const [crew, setCrew] = useState<Person[] | null>(null);
  const [events, setEvents] = useState<Event[] | null>(null);
  const [q, setQ] = useState("");

  const load = async () => {
    const [c, e] = await Promise.all([
      getDocs(collection(db, `projects/${projectId}/crew`)).catch(() => null),
      getDocs(collection(db, `projects/${projectId}/calendarEvents`)).catch(() => null),
    ]);
    setCrew((c?.docs || []).map((d) => {
      const x = d.data();
      return { id: d.id, name: (x.artisticName && String(x.artisticName).trim()) || [x.firstName, x.lastName1, x.lastName2].filter(Boolean).join(" ") || "Sin nombre", role: x.role || "", department: (x.department || "").trim() || "Sin departamento", phone: x.phone || "", email: x.email || "", status: x.status || "active" };
    }).filter((p) => p.status !== "inactive"));
    const t = todayIso();
    setEvents(e ? e.docs.map((d) => {
      const x = d.data();
      return { id: d.id, date: x.date, endDate: x.endDate, title: x.title || "", category: x.category || "note", time: x.allDay || !x.startTime ? "" : `${x.startTime}${x.endTime ? `–${x.endTime}` : ""}`, who: x.crewMemberName, where: x.location };
    }).filter((x) => (x.endDate || x.date) >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "")).slice(0, 20) : null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (mp?.team) void load(); }, [mp?.team, projectId]);

  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    const m = new Map<string, Person[]>();
    for (const p of crew || []) {
      if (t && !`${p.name} ${p.role} ${p.department}`.toLowerCase().includes(t)) continue;
      m.set(p.department, [...(m.get(p.department) || []), p]);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, "es")).map(([d, ps]) => [d, ps.sort((a, b) => a.name.localeCompare(b.name, "es"))] as const);
  }, [crew, q]);

  if (mp === undefined) return <ProjectSkeleton />;
  if (mp === null || !mp.team) return <NoProjectAccess />;

  return (
    <PullToRefresh onRefresh={load}>
      <div className="space-y-7">
        <MobileHeader back={`/m/p/${projectId}`} backLabel={mp.project.name} crumbs={[mp.project.name]} title="Equipo" accent={ENV_COLOR.team} />

        {canScanAccreditations(mp.member) && (
          <Link href={`/m/p/${projectId}/equipo/acreditaciones`} className="flex items-center gap-3 rounded-2xl px-4 py-3.5 text-white active:opacity-90" style={{ background: ENV_COLOR.team }}>
            <QrCode size={20} />
            <span className="flex-1 text-[15px] font-semibold">Escanear acreditaciones</span>
            <ChevronRight size={18} className="text-white/60" />
          </Link>
        )}

        {events !== null && (
          <section>
            <SectionTitle count={events.length}>Próximo en el calendario</SectionTitle>
            {events.length === 0 ? <Empty>Nada previsto</Empty> : (
              <Card>
                {events.slice(0, 8).map((e) => (
                  <div key={e.id} className="flex items-start gap-3 px-4 py-3">
                    <CalendarDays size={16} className="mt-0.5 flex-shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium capitalize text-slate-500">{dayLabel(e.date)}{e.time ? ` · ${e.time}` : ""}</p>
                      <p className="truncate text-[14px] font-medium text-slate-900">{e.title}</p>
                      <p className="truncate text-xs text-slate-500">{[CATEGORY[e.category] || "", e.who, e.where].filter(Boolean).join(" · ")}</p>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </section>
        )}

        <section>
          <SectionTitle count={crew?.length}>Crew</SectionTitle>
          <label className="relative mb-3 block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, puesto o departamento" aria-label="Buscar en el crew"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[14px] placeholder:text-slate-400" />
          </label>
          {crew === null ? <ProjectSkeleton /> : groups.length === 0 ? <Empty>{q ? "Sin resultados" : "Sin crew todavía"}</Empty> : (
            <div className="space-y-4">
              {groups.map(([dept, people]) => (
                <div key={dept}>
                  <p className="mb-1.5 text-[12px] font-medium text-slate-500">{dept} <span className="text-slate-400">· {people.length}</span></p>
                  <Card>
                    {people.map((p) => (
                      <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-medium text-slate-900">{p.name}</p>
                          <p className="truncate text-xs text-slate-500">{p.role || "—"}{p.status === "pending" ? " · pendiente de alta" : ""}</p>
                        </div>
                        {p.phone && <a href={`tel:${p.phone.replace(/\s+/g, "")}`} aria-label={`Llamar a ${p.name}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-700 active:bg-slate-50"><Phone size={15} /></a>}
                        {p.email && <a href={`mailto:${p.email}`} aria-label={`Escribir a ${p.name}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-700 active:bg-slate-50"><Mail size={15} /></a>}
                      </div>
                    ))}
                  </Card>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PullToRefresh>
  );
}
