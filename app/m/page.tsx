"use client";

// Inicio móvil: tus proyectos. Como en la web, todo se ordena por proyecto y,
// dentro, por entorno (Contabilidad, Equipo). Lo único común a todos los
// proyectos es Aprobar (en la barra, solo para quien aprueba).

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Receipt, Users } from "lucide-react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { coverGradient } from "@/lib/projectCover";
import { auth } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";
import { toast, errorText } from "@/lib/toast";
import { useMobileData } from "@/components/mobile/MobileData";
import { Card, Empty, SectionTitle } from "@/components/mobile/ui";
import { ROLE_LABEL } from "@/components/mobile/project";
import { PullToRefresh } from "@/components/mobile/gestures";
import { InstallCard } from "@/components/mobile/pwa";

export default function MobileHome() {
  const { user } = useUser();
  const { data, invitations, loading, reload, online, updatedAt } = useMobileData();
  const [busy, setBusy] = useState<string | null>(null);
  const approvals = data?.approvals || [];
  // Datos de cada proyecto: fase, tu papel y entornos a los que tienes acceso.
  const [info, setInfo] = useState<Record<string, { phase: string; role: string; accounting: boolean; team: boolean; cover?: string | null }>>({});
  const ids = (data?.projects || []).map((p) => p.id).join(",");
  useEffect(() => {
    if (!user?.uid || !ids) return;
    let alive = true;
    getDocs(collection(db, `userProjects/${user.uid}/projects`)).then(async (ups) => {
      const rows = await Promise.all(ups.docs.filter((u) => ids.split(",").includes(u.id)).map(async (u) => {
        const p = await getDoc(doc(db, "projects", u.id)).catch(() => null);
        const ud = u.data(), pd = p?.data() || {};
        return [u.id, {
          phase: pd.phase || "", role: ROLE_LABEL[ud.role] || ud.role || ud.position || "",
          accounting: !!ud.permissions?.accounting && pd.modules?.accounting !== false,
          team: !!ud.permissions?.team && pd.modules?.team !== false,
          cover: pd.coverUrl || null,
        }] as const;
      }));
      if (alive) setInfo(Object.fromEntries(rows));
    }).catch(() => {});
    return () => { alive = false; };
  }, [user?.uid, ids]);

  const answerInvitation = async (id: string, accept: boolean) => {
    setBusy(id);
    try {
      if (accept) {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch("/api/accept-invitation", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ invitationId: id }) });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se ha podido aceptar la invitación");
        toast.success("Invitación aceptada");
      } else {
        const { doc, updateDoc, Timestamp } = await import("firebase/firestore");
        const { db } = await import("@/lib/firebase");
        await updateDoc(doc(db, "invitations", id), { status: "rejected", respondedAt: Timestamp.now() });
        toast.info("Invitación rechazada");
      }
      await reload();
    } catch (e) { toast.error(errorText(e, "No se ha podido responder")); } finally { setBusy(null); }
  };

  const first = (user?.name || "").split(" ")[0];

  return (
    <PullToRefresh onRefresh={reload}>
    <div className="space-y-7">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{first ? `Hola, ${first}` : "Hola"}</h1>
        {!online && updatedAt && <p className="mt-0.5 text-xs text-amber-700">Sin conexión · datos de las {new Date(updatedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</p>}
      </div>
      <InstallCard />

      {loading && !data ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>
      ) : (
        <>
          {invitations.length > 0 && (
            <section>
              <SectionTitle count={invitations.length}>Invitaciones</SectionTitle>
              <Card>
                {invitations.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{i.projectName}</p>
                      <p className="truncate text-xs text-slate-500">{[i.role || i.position, i.department, i.invitedByName && `de ${i.invitedByName}`].filter(Boolean).join(" · ")}</p>
                    </div>
                    <button disabled={busy === i.id} onClick={() => answerInvitation(i.id, false)} className="h-9 rounded-lg px-3 text-[13px] text-slate-500 disabled:opacity-50">Rechazar</button>
                    <button disabled={busy === i.id} onClick={() => answerInvitation(i.id, true)} className="h-9 rounded-lg border border-[#E4E4E7] bg-[#F1F1F3] px-3 text-[13px] font-medium disabled:opacity-50">Aceptar</button>
                  </div>
                ))}
              </Card>
            </section>
          )}

          <section>
            <SectionTitle count={data?.projects.length || 0}>Proyectos</SectionTitle>
            {!(data?.projects.length) ? <Empty>Aún no estás en ningún proyecto</Empty> : (
              <div className="space-y-3">
                {data!.projects.map((p) => {
                  const n = approvals.filter((a) => a.projectId === p.id).length;
                  const i = info[p.id];
                  return (
                    <Link key={p.id} href={`/m/p/${p.id}`} className="block overflow-hidden rounded-2xl border border-slate-200 bg-white active:bg-slate-50">
                      <div className="relative h-16" style={i?.cover ? { backgroundImage: `url(${i.cover})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: coverGradient(p.id) }}>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                        {i?.phase && <span className="absolute left-3 top-2.5 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">{i.phase}</span>}
                        {n > 0 && <span className="absolute right-3 top-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white ring-2 ring-white/60">{n}</span>}
                      </div>
                      <div className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[16px] font-semibold text-slate-900">{p.name}</p>
                          <p className="mt-0.5 flex items-center gap-3 text-xs text-slate-500">
                            {i?.role && <span className="truncate">{i.role}</span>}
                            {i?.accounting && <span className="flex items-center gap-1"><Receipt size={12} className="text-[#2F52E0]" /> Contabilidad</span>}
                            {i?.team && <span className="flex items-center gap-1"><Users size={12} className="text-slate-500" /> Equipo</span>}
                          </p>
                        </div>
                        <ChevronRight size={18} className="shrink-0 text-slate-300" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
    </PullToRefresh>
  );
}
