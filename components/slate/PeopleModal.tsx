"use client";

// ─── Personas del proyecto ───────────────────────────────────────────────────
// Quién trabaja en el proyecto, quién está dentro ahora mismo y en qué
// sección, invitaciones pendientes y el formulario para invitar por email.
// Solo el dueño invita y quita; un colaborador puede salirse. Cabecera negra
// con el proyecto y la barra de invitar; debajo, quién tiene acceso.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, deleteDoc, doc, onSnapshot, query, where } from "firebase/firestore";
import { ArrowRight, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { initials, personColor, type Presence } from "@/lib/slate/presence";
import { inviteToProject, removeFromProject } from "@/lib/slate/members";
import type { BudgetingDraft } from "@/lib/budgeting";
import { FORMAT_LABEL, slateArt, slateInfoOf } from "@/lib/slate";

export const SECTION_LABEL: Record<string, string> = {
  ficha: "Resumen", guion: "Guion", desglose: "Desglose", personajes: "Personajes", localizaciones: "Localizaciones",
  necesidades: "Necesidades", equipo: "Equipo", plan: "Plan de rodaje", disponibilidad: "Disponibilidad", orden: "Órdenes de rodaje", presupuesto: "Presupuesto",
};

interface Invite { id: string; email: string; createdAt?: { toDate: () => Date } }

export function Avatar({ uid, name, size = 26, online, ring = "#121212" }: { uid: string; name: string; size?: number; online?: boolean; ring?: string }) {
  return (
    <span className="relative inline-flex flex-shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: personColor(uid), boxShadow: `0 0 0 2px ${ring}` }} title={name}>
      {initials(name)}
      {online && <span className="absolute -bottom-px -right-px h-2 w-2 rounded-full bg-[#EE9A5E]" style={{ boxShadow: `0 0 0 2px ${ring}` }} />}
    </span>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ago(d?: Date) {
  if (!d) return "";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "ahora mismo";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.round(h / 24);
  return days === 1 ? "ayer" : `hace ${days} días`;
}

export default function PeopleModal({ open, onClose, draftId, draft, me, online }: {
  open: boolean; onClose: () => void; draftId: string; draft: BudgetingDraft; me: { uid: string; name: string; email: string | null }; online: Presence[];
}) {
  const router = useRouter();
  const isOwner = draft.ownerUid === me.uid;
  const info = draft.memberInfo || {};
  const slate = slateInfoOf(draft.slate);
  const people = [draft.ownerUid, ...(draft.members || []).filter((u) => u !== draft.ownerUid)].map((uid) => ({
    uid,
    name: uid === me.uid ? me.name : info[uid]?.name || (uid === draft.ownerUid ? draft.ownerName : "") || "Sin nombre",
    email: uid === me.uid ? me.email || "" : info[uid]?.email || "",
    owner: uid === draft.ownerUid,
  }));
  const ownerName = people[0]?.name || "quien creó el proyecto";

  const [invites, setInvites] = useState<Invite[]>([]);
  useEffect(() => {
    if (!open || !isOwner) return;
    const q = query(collection(db, "slateInvites"), where("draftId", "==", draftId), where("invitedBy", "==", me.uid), where("status", "==", "pending"));
    return onSnapshot(q, (s) => setInvites(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, "id">) }))), () => setInvites([]));
  }, [open, isOwner, draftId, me.uid]);

  const [email, setEmail] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const valid = EMAIL_RE.test(email.trim());
  const invite = async (to: string, fromForm = false) => {
    const e = to.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) { toast.error("Escribe un email válido"); return; }
    setSending(e);
    try {
      await inviteToProject(draftId, e);
      toast.success(fromForm ? `Invitación enviada a ${e}` : `Invitación reenviada a ${e}`);
      if (fromForm) setEmail("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(null);
    }
  };
  const remove = async (uid: string, name: string) => {
    const self = uid === me.uid;
    if (!window.confirm(self ? "¿Salir de este proyecto? Dejarás de verlo en tu tablero." : `¿Quitar a ${name} del proyecto?`)) return;
    try {
      await removeFromProject(draftId, uid);
      if (self) router.replace("/slate");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-[#121212]/45 p-4 pt-[12vh] backdrop-blur-[3px]"
      style={{ animation: "slateFade 140ms ease-out" }}>
      <div role="dialog" aria-modal="true" aria-label="Compartir proyecto"
        className="w-full max-w-[460px] overflow-hidden rounded-2xl bg-white shadow-[0_30px_90px_-20px_rgba(0,0,0,0.5)] ring-1 ring-black/5"
        style={{ animation: "slateRise 180ms cubic-bezier(.2,.8,.2,1)" }}>

        {/* Cabecera: proyecto e invitar */}
        <div className="relative bg-[#121212] px-5 pb-5 pt-4 text-white">
          <div className="flex items-center gap-3">
            <span className="relative h-[42px] w-[28px] flex-shrink-0 overflow-hidden rounded-[5px] ring-1 ring-white/10" style={{ background: slateArt(draftId) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {slate.posterUrl && <img src={slate.posterUrl} alt="" className="h-full w-full object-cover" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight">{draft.name}</p>
              <p className="mt-0.5 text-[12px] text-white/45">{FORMAT_LABEL[slate.format]} · {people.length} {people.length === 1 ? "persona" : "personas"}</p>
            </div>
            <button onClick={onClose} aria-label="Cerrar" className="flex h-7 w-7 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white">
              <X size={15} />
            </button>
          </div>

          {isOwner ? (
            <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void invite(email, true); }}>
              <div className="flex h-10 items-center rounded-lg bg-white/[0.07] pl-3 pr-1 ring-1 ring-white/10 transition-shadow focus-within:ring-[#E2762D]/70">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Invitar por email" autoFocus aria-label="Email de la persona a invitar"
                  className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-white outline-none placeholder:text-white/35" style={{ caretColor: "#EE9A5E" }} />
                <button type="submit" disabled={!valid || !!sending}
                  className="flex h-8 items-center gap-1.5 rounded-md bg-gradient-to-b from-[#EE9A5E] to-[#E2762D] px-3 text-[12.5px] font-semibold text-white transition-opacity disabled:opacity-30">
                  {sending && sending === email.trim().toLowerCase()
                    ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    : <>Invitar <ArrowRight size={13} /></>}
                </button>
              </div>
              <p className="mt-2 text-[11.5px] leading-snug text-white/40">Recibe un email de Slate y, al aceptar, trabajáis a la vez en todo el proyecto.</p>
            </form>
          ) : (
            <p className="mt-4 text-[12px] text-white/45">Solo {ownerName} puede invitar a más personas.</p>
          )}
          <div className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-[#EE9A5E] to-[#E2762D]" />
        </div>

        {/* Quién tiene acceso */}
        <div className="max-h-[50vh] overflow-y-auto px-2 py-2">
          {people.map((p) => {
            const live = p.uid !== me.uid ? online.find((o) => o.uid === p.uid) : undefined;
            const canRemove = !p.owner && (isOwner || p.uid === me.uid);
            return (
              <div key={p.uid} className="group flex h-12 items-center gap-3 rounded-lg px-3 hover:bg-[#FAFAF9]">
                <Avatar uid={p.uid} name={p.name} size={30} online={!!live || p.uid === me.uid} ring="#FFFFFF" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium leading-tight text-slate-900">
                    {p.name}{p.uid === me.uid && <span className="font-normal text-slate-400"> · tú</span>}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] leading-tight text-slate-500">
                    {live ? <span className="text-[#C2621F]">Ahora en {SECTION_LABEL[live.section] || "el proyecto"}</span> : p.email}
                  </p>
                </div>
                {p.owner ? <span className="text-[11.5px] text-slate-400">Propietario</span>
                  : canRemove ? (
                    <button onClick={() => void remove(p.uid, p.name)}
                      className="text-[11.5px] text-slate-400 transition-colors hover:text-red-600">
                      {p.uid === me.uid ? "Salir" : "Quitar"}
                    </button>
                  ) : <span className="text-[11.5px] text-slate-400">Editor</span>}
              </div>
            );
          })}

          {invites.map((inv) => (
            <div key={inv.id} className="group flex h-12 items-center gap-3 rounded-lg px-3 hover:bg-[#FAFAF9]">
              <span className="flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-[11px] font-semibold uppercase text-slate-400">
                {inv.email.charAt(0)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] leading-tight text-slate-700">{inv.email}</p>
                <p className="mt-0.5 truncate text-[11.5px] leading-tight text-slate-400">Pendiente · enviada {ago(inv.createdAt?.toDate())}</p>
              </div>
              <div className="flex items-center gap-2.5 text-[11.5px]">
                <button onClick={() => void invite(inv.email)} disabled={!!sending} className="text-slate-500 transition-colors hover:text-slate-900 disabled:opacity-40">
                  {sending === inv.email ? "Enviando" : "Reenviar"}
                </button>
                <button onClick={() => deleteDoc(doc(db, "slateInvites", inv.id)).catch(() => toast.error("No se ha podido anular"))}
                  className="text-slate-400 transition-colors hover:text-red-600">Anular</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
