// ─── Slate: quién está dentro del proyecto ahora mismo ───────────────────────
// Cada persona con el proyecto abierto escribe budgetingDrafts/{id}/presence/{uid}
// con su nombre y la sección en la que está, y lo renueva cada 25 s. Se da por
// conectado a quien ha dado señal en el último minuto y medio. Al cerrar la
// pestaña se borra. Los datos del proyecto ya llegan en directo (onSnapshot),
// así que esto solo dice quién más está trabajando y dónde.

import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, type Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";

export interface Presence { uid: string; name: string; section: string; at: number }

const PALETTE = ["#E2762D", "#2563EB", "#DB2777", "#7C3AED", "#0E7490", "#CA8A04", "#DC2626", "#4F46E5"];
export function personColor(uid: string) {
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const initials = (name: string) =>
  (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

const FRESH_MS = 90_000;

export function usePresence(draftId: string | null, me: { uid: string; name: string } | null, section: string) {
  const [others, setOthers] = useState<Presence[]>([]);

  // Mi señal
  useEffect(() => {
    if (!draftId || !me) return;
    const ref = doc(db, `budgetingDrafts/${draftId}/presence/${me.uid}`);
    const beat = () => setDoc(ref, { name: me.name, section, at: serverTimestamp() }).catch(() => {});
    beat();
    const t = setInterval(beat, 25_000);
    const bye = () => { deleteDoc(ref).catch(() => {}); };
    window.addEventListener("pagehide", bye);
    return () => { clearInterval(t); window.removeEventListener("pagehide", bye); };
  }, [draftId, me?.uid, me?.name, section]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al salir del proyecto
  useEffect(() => {
    if (!draftId || !me) return;
    return () => { deleteDoc(doc(db, `budgetingDrafts/${draftId}/presence/${me.uid}`)).catch(() => {}); };
  }, [draftId, me?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Los demás
  useEffect(() => {
    if (!draftId || !me) { setOthers([]); return; }
    let raw: Presence[] = [];
    const compute = () => setOthers(raw.filter((p) => p.uid !== me.uid && Date.now() - p.at < FRESH_MS));
    const unsub = onSnapshot(collection(db, `budgetingDrafts/${draftId}/presence`), (snap) => {
      raw = snap.docs.map((d) => {
        const x = d.data() as { name?: string; section?: string; at?: Timestamp | null };
        return { uid: d.id, name: x.name || "", section: x.section || "", at: x.at ? x.at.toMillis() : Date.now() };
      });
      compute();
    }, () => setOthers([]));
    const t = setInterval(compute, 20_000);
    return () => { unsub(); clearInterval(t); };
  }, [draftId, me?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  return others;
}
