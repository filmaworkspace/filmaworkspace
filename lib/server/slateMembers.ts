// ─── Slate: miembros de un proyecto (servidor) ───────────────────────────────
// Un proyecto de Slate (budgetingDrafts/{id}) es de su dueño (ownerUid) y
// puede tener colaboradores en `members` (uids) con su nombre y email en
// `memberInfo`. Las invitaciones van en slateInvites/{id} (el id es el token
// del enlace del email). Todo lo que da o quita acceso pasa por aquí, con el
// SDK de administración: las reglas no dejan a nadie tocar `members`.

import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, db } from "@/lib/firebase-admin";
import { FORMAT_LABEL, STAGE_LABEL, indexFields, slateInfoOf } from "@/lib/slate";

export const MAX_MEMBERS = 12;

export async function displayName(uid: string) {
  const [u, profile] = await Promise.all([adminAuth.getUser(uid), db.doc(`users/${uid}`).get()]);
  const name = (profile.data()?.name as string) || u.displayName || (u.email || "").split("@")[0];
  return { name, email: (u.email || "").toLowerCase() };
}

export function projectMeta(draft: FirebaseFirestore.DocumentData) {
  const info = slateInfoOf(draft.slate);
  return { info, meta: [FORMAT_LABEL[info.format], STAGE_LABEL[info.stage]].filter(Boolean).join(" · ") };
}

/** Añade a `uid` como colaborador del proyecto y le pone el proyecto en su tablero. */
export async function addMember(draftId: string, uid: string) {
  const ref = db.doc(`budgetingDrafts/${draftId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("El proyecto ya no existe");
  const draft = snap.data()!;
  const me = await displayName(uid);
  const owner = await displayName(draft.ownerUid).catch(() => ({ name: "", email: "" }));
  const { info } = projectMeta(draft);
  const b = db.batch();
  b.update(ref, {
    members: FieldValue.arrayUnion(uid),
    [`memberInfo.${uid}`]: { name: me.name, email: me.email, joinedAt: new Date().toISOString() },
    [`memberInfo.${draft.ownerUid}`]: { name: owner.name, email: owner.email, owner: true },
  });
  b.set(db.doc(`userBudgetingDrafts/${uid}/drafts/${draftId}`), {
    name: draft.name || "Proyecto", status: "draft", sentToProjectName: null,
    shared: true, sharedByName: owner.name || null, ...indexFields(info), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  // Sin acceso propio a Slate entra como invitado: solo ve lo que le comparten.
  const profile = await db.doc(`users/${uid}`).get();
  if (!profile.data()?.budgetingAccess) b.set(db.doc(`users/${uid}`), { slateGuest: true }, { merge: true });
  await b.commit();
}

export async function removeMember(draftId: string, uid: string) {
  const b = db.batch();
  b.update(db.doc(`budgetingDrafts/${draftId}`), { members: FieldValue.arrayRemove(uid), [`memberInfo.${uid}`]: FieldValue.delete() });
  b.delete(db.doc(`userBudgetingDrafts/${uid}/drafts/${draftId}`));
  b.delete(db.doc(`budgetingDrafts/${draftId}/presence/${uid}`));
  await b.commit();
}
