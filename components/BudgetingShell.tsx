"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { inter } from "@/lib/fonts";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { db } from "@/lib/firebase";
import { doc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";

// ─── Internal ────────────────────────────────────────────────────────────────
import { useUser } from "@/contexts/UserContext";
import { BudgetingDraft } from "@/lib/budgeting";
import BudgetingLibraryModal, { BudgetingLibraryTab } from "@/components/BudgetingLibraryModal";
import SlateRail, { type SlateSection } from "@/components/slate/SlateSidebar";
import PeopleModal from "@/components/slate/PeopleModal";
import { usePresence } from "@/lib/slate/presence";

const LIBRARY_TABS: BudgetingLibraryTab[] = ["categories", "phases", "fringes", "globals", "units", "currencies", "versions", "mine"];
const SECTIONS: SlateSection[] = ["ficha", "guion", "desglose", "personajes", "localizaciones", "necesidades", "equipo", "plan", "disponibilidad", "orden"];

// ─────────────────────────────────────────────────────────────────────────────
// Marco de Slate: sin la cabecera de Filma. Un raíl oscuro a la izquierda
// (ver SlateRail) con el logo, el proyecto abierto y sus secciones; el
// contenido ocupa el resto en blanco.
//  · /slate                 → el raíl solo lleva el Tablero.
//  · /slate/{draftId}/...   → proyecto, secciones y, en Presupuesto, Librería
//    y Reportes. La Librería abre en un modal grande (BudgetingLibraryModal);
//    un enlace profundo puede abrirla en una pestaña con ?library=<tab>.
// ─────────────────────────────────────────────────────────────────────────────

export default function BudgetingShell({ children }: { children: React.ReactNode }) {
  const { user } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const segments = pathname.split("/").filter(Boolean);
  const draftId = segments[0] === "slate" && segments[1] ? segments[1] : null;
  const section: SlateSection = SECTIONS.includes(segments[2] as SlateSection) ? (segments[2] as SlateSection) : "presupuesto";

  // Menú contraído: preferencia del usuario en este navegador
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem("slate.menu") === "collapsed"); } catch {} }, []);
  const toggleMenu = () => setCollapsed((c) => { try { localStorage.setItem("slate.menu", c ? "open" : "collapsed"); } catch {} return !c; });

  const [draft, setDraft] = useState<BudgetingDraft | null>(null);
  useEffect(() => {
    if (!draftId) { setDraft(null); return; }
    return onSnapshot(doc(db, "budgetingDrafts", draftId), (snap) => {
      if (snap.exists()) setDraft({ id: snap.id, ...snap.data() } as BudgetingDraft);
    });
  }, [draftId]);

  // Trabajo en directo: quién más está dentro y dónde
  const me = user ? { uid: user.uid, name: user.name } : null;
  const online = usePresence(draftId && draft ? draftId : null, me, section);
  const [peopleOpen, setPeopleOpen] = useState(false);

  const rename = async (name: string) => {
    if (!draft || !user) return;
    await Promise.all([
      updateDoc(doc(db, "budgetingDrafts", draft.id), { name, updatedAt: serverTimestamp() }),
      updateDoc(doc(db, `userBudgetingDrafts/${user.uid}/drafts`, draft.id), { name, updatedAt: serverTimestamp() }),
    ]).catch((e) => console.error("[Slate] Error renombrando:", e));
  };

  // ── Librería: abre por botón, o por enlace profundo ?library=tab (p.ej.
  // desde "Cargas sociales" en una línea de Detalle). Al consumirlo se limpia
  // el parámetro, para que no se reabra solo con back/refresh. ──
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<BudgetingLibraryTab>("categories");

  useEffect(() => {
    const requested = searchParams.get("library");
    if (requested && (LIBRARY_TABS as string[]).includes(requested)) {
      setLibraryTab(requested as BudgetingLibraryTab);
      setLibraryOpen(true);
      const next = new URLSearchParams(searchParams.toString());
      next.delete("library");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, pathname]);

  return (
    <div className={`flex min-h-screen bg-white ${inter.className}`}>
      <SlateRail draftId={draftId} draft={draft} active={draftId ? section : "board"} collapsed={collapsed} onToggle={toggleMenu}
        onRename={rename} onLibrary={() => { setLibraryTab("categories"); setLibraryOpen(true); }}
        online={online} meUid={user?.uid || ""} onPeople={() => setPeopleOpen(true)} />
      <main className="min-w-0 flex-1">{children}</main>

      {draftId && draft && user && (
        <PeopleModal open={peopleOpen} onClose={() => setPeopleOpen(false)} draftId={draftId} draft={draft}
          me={{ uid: user.uid, name: user.name, email: user.email }} online={online} />
      )}
      {draftId && (
        <BudgetingLibraryModal draftId={draftId} open={libraryOpen} initialTab={libraryTab} onClose={() => setLibraryOpen(false)} />
      )}
    </div>
  );
}
