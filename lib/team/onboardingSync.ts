// Pasa las fichas de alta recibidas (formulario público) a la ficha de Crew.
// Quien rellena el enlace no tiene sesión y no puede escribir en Crew: su
// respuesta queda en forms/{id}. Cuando alguien del equipo abre Crew, se
// aplican las respuestas pendientes y se marcan como pasadas.

import { collection, doc, getDocs, query, Timestamp, updateDoc, where, type Firestore } from "firebase/firestore";
import { crewPatchFromResponse } from "@/lib/forms/crewOnboarding";

/** Escribe en la ficha de Crew los datos de una respuesta (sin borrar documentos que ya hubiera). */
export async function applyOnboardingToCrew(db: Firestore, projectId: string, crewId: string, response: Record<string, unknown>) {
  const { documents, ...rest } = crewPatchFromResponse(response) as Record<string, unknown> & { documents?: Record<string, string> };
  const patch: Record<string, unknown> = { ...rest, formCompletedAt: Timestamp.now() };
  for (const [k, v] of Object.entries(documents || {})) patch[`documents.${k}`] = v;
  await updateDoc(doc(db, `projects/${projectId}/crew`, crewId), patch);
}

/** Aplica las fichas recibidas que aún no se han pasado. Devuelve cuántas. */
export async function syncPendingOnboarding(db: Firestore, projectId: string) {
  const snap = await getDocs(query(collection(db, "forms"),
    where("projectId", "==", projectId), where("type", "==", "crew_onboarding"), where("status", "==", "submitted")));
  let n = 0;
  for (const f of snap.docs) {
    const v = f.data();
    if (v.syncedAt || !v.crewMemberId || !v.responseData) continue;
    try {
      await applyOnboardingToCrew(db, projectId, v.crewMemberId, v.responseData);
      await updateDoc(f.ref, { syncedAt: Timestamp.now() });
      n++;
    } catch (e) { console.error("No se pudo pasar la ficha", f.id, e); }
  }
  return n;
}
