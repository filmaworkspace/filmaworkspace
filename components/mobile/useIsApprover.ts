"use client";

// ¿Aprueba en algún proyecto? Decide si se ve «Aprobar» en la barra. Aprueba
// quien tiene algo pendiente o un papel que suele estar en los circuitos
// (EP, PM, Controller, coordinación de producción, jefe de departamento).
// Se guarda en el dispositivo para que la pestaña no aparezca tarde.

import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useUser } from "@/contexts/UserContext";

const KEY = (uid: string) => `filma-aprueba:${uid}`;
const ROLES = ["EP", "PM", "Controller", "PC"];
const POSITIONS = ["HOD", "Coordinator"];

export function useIsApprover(pending: number) {
  const { user } = useUser();
  const [byRole, setByRole] = useState(false);
  useEffect(() => {
    if (!user?.uid) return;
    try { if (localStorage.getItem(KEY(user.uid)) === "1") setByRole(true); } catch { /* sin almacenamiento */ }
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    getDocs(collection(db, `userProjects/${user.uid}/projects`)).then((s) => {
      const yes = s.docs.some((d) => { const x = d.data(); return !x.archived && (ROLES.includes(x.role) || POSITIONS.includes(x.position)); });
      setByRole(yes);
      try { localStorage.setItem(KEY(user.uid), yes ? "1" : "0"); } catch { /* sin almacenamiento */ }
    }).catch(() => {});
  }, [user?.uid]);
  return pending > 0 || byRole;
}
