"use client";

// ─── Personas del proyecto ───────────────────────────────────────────────────
// Quién trabaja en el proyecto, quién está dentro ahora mismo y en qué
// sección, invitaciones pendientes y el formulario para invitar por email.
// Solo el dueño invita y quita; un colaborador puede salirse.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, deleteDoc, doc, onSnapshot, query, where } from "firebase/firestore";
import { Mail, RotateCw, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { toast } from "@/lib/toast";
import { SlateModal, ModalLabel, ModalPrimary } from "@/components/slate/SlateModal";
import { initials, personColor, type Presence } from "@/lib/slate/presence";
import { inviteToProject, removeFromProject } from "@/lib/slate/members";
import type { BudgetingDraft } from "@/lib/budgeting";

export const SECTION_LABEL: Record<string, string> = {
  ficha: "Resumen", guion: "Guion", desglose: "Desglose", personajes: "Personajes", localizaciones: "Localizaciones",
  necesidades: "Necesidades", equipo: "Equipo", plan: "Plan de rodaje", presupuesto: "Presupuesto",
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

export default function PeopleModal({ open, onClose, draftId, draft, me, online }: {
  open: boolean; onClose: () => void; draftId: string; draft: BudgetingDraft; me: { uid: string; name: string; email: string | null }; online: Presence[];
}) {
  const router = useRouter();
  const isOwner = draft.ownerUid === me.uid;
  const info = draft.memberInfo || {};
  const people = [draft.ownerUid, ...(draft.members || []).filter((u) => u !== draft.ownerUid)].map((uid) => ({
    uid,
    name: uid === me.uid ? me.name : info[uid]?.name || (uid === draft.ownerUid ? draft.ownerName : "") || "Sin nombre",
    email: uid === me.uid ? me.email || "" : info[uid]?.email || "",
    owner: uid === draft.ownerUid,
  }));

  const [invites, setInvites] = useState<Invite[]>([]);
  useEffect(() => {
    if (!open || !isOwner) return;
    const q = query(collection(db, "slateInvites"), where("draftId", "==", draftId), where("invitedBy", "==", me.uid), where("status", "==", "pending"));
    return onSnapshot(q, (s) => setInvites(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, "id">) }))), () => setInvites([]));
  }, [open, isOwner, draftId, me.uid]);

  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const invite = async (to = email) => {
    const e = to.trim();
    if (!e) return;
    setSending(true);
    try {
      await inviteToProject(draftId, e);
      toast.success(`Invitación enviada a ${e}`);
      if (to === email) setEmail("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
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

  return (
    <SlateModal open={open} onClose={onClose} eyebrow="Trabajo en equipo" title="Personas en el proyecto" width="max-w-lg">
      <div className="-mx-1 divide-y divide-slate-100">
        {people.map((p) => {
          const live = p.uid === me.uid ? { section: "" } : online.find((o) => o.uid === p.uid);
          return (
            <div key={p.uid} className="group flex items-center gap-3 px-1 py-2.5">
              <Avatar uid={p.uid} name={p.name} size={32} online={!!live} ring="#FFFFFF" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-slate-900">{p.name}{p.uid === me.uid && <span className="font-normal text-slate-400"> (tú)</span>}</p>
                <p className="truncate text-[12px] text-slate-500">
                  {p.email}
                  {live && p.uid !== me.uid && <span className="text-[#C2621F]"> · {live.section ? `en ${SECTION_LABEL[live.section] || live.section}` : "conectado"}</span>}
                </p>
              </div>
              {p.owner ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">Propietario</span>
                : (isOwner || p.uid === me.uid) && (
                  <button onClick={() => void remove(p.uid, p.name)}
                    className="rounded px-1.5 py-0.5 text-[12px] text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100">
                    {p.uid === me.uid ? "Salir" : "Quitar"}
                  </button>
                )}
            </div>
          );
        })}
        {invites.map((inv) => (
          <div key={inv.id} className="group flex items-center gap-3 px-1 py-2.5">
            <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400"><Mail size={14} /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] text-slate-700">{inv.email}</p>
              <p className="text-[12px] text-slate-400">Invitación pendiente</p>
            </div>
            <button onClick={() => void invite(inv.email)} title="Reenviar" aria-label="Reenviar invitación" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><RotateCw size={13} /></button>
            <button onClick={() => deleteDoc(doc(db, "slateInvites", inv.id)).catch(() => toast.error("No se ha podido anular"))} title="Anular" aria-label="Anular invitación"
              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X size={14} /></button>
          </div>
        ))}
      </div>

      {isOwner ? (
        <form className="mt-5 rounded-xl bg-[#FAFAF9] p-4 ring-1 ring-slate-100" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
          <ModalLabel>Invitar por email</ModalLabel>
          <div className="flex gap-2">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@productora.com" autoFocus
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-300 focus:border-[#E2762D] focus:ring-2 focus:ring-[#E2762D]/15" />
            <ModalPrimary type="submit" loading={sending} disabled={!email.trim()}>Invitar</ModalPrimary>
          </div>
          <p className="mt-2 text-[12px] text-slate-500">Le llega un email de Slate. Al aceptar, trabajáis a la vez en todo el proyecto y veis los cambios del otro al momento.</p>
        </form>
      ) : (
        <p className="mt-4 text-[12.5px] text-slate-500">Solo quien creó el proyecto puede invitar a más personas.</p>
      )}
    </SlateModal>
  );
}
