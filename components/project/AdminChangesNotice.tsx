"use client";

// ─── Cambios hechos por Filma en el proyecto ────────────────────────────────
// Cuando un admin de Filma cambia algo del proyecto (configuración,
// presupuesto, documentos…), el servidor deja aquí qué cambió, cuándo y por
// qué. Lo ven quienes gestionan el proyecto (EP, PM o permiso de
// configuración); para el resto la regla no deja leerlo y no se muestra nada.

import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, type Timestamp } from "firebase/firestore";
import { ShieldCheck, X } from "lucide-react";
import { db } from "@/lib/firebase";

interface Notice { id: string; summary: string; reason: string; adminName: string; count: number; createdAt: Timestamp | null; revertedAt: Timestamp | null }

const DAY = 86_400_000;
const fmt = (t: Timestamp | null) => (t?.toDate ? t.toDate().toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export default function AdminChangesNotice({ projectId, days = 14, compact = false }: { projectId: string; days?: number; compact?: boolean }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const key = `adminChanges:seen:${projectId}`;

  useEffect(() => {
    if (!projectId) return;
    const q = query(collection(db, `projects/${projectId}/adminChanges`), orderBy("createdAt", "desc"), limit(30));
    return onSnapshot(q, (s) => setItems(s.docs.map((d) => ({ id: d.id, ...d.data() } as Notice))), () => setItems([]));
  }, [projectId]);

  const recent = items.filter((n) => (n.createdAt?.toMillis?.() ?? Date.now()) > Date.now() - days * DAY);
  let seen = 0;
  try { seen = Number(localStorage.getItem(key) || 0); } catch { /* sin almacenamiento */ }
  const unseen = recent.filter((n) => (n.createdAt?.toMillis?.() ?? 0) > seen).length;
  if (!recent.length || hidden || (compact && !unseen)) return null;

  const dismiss = () => {
    try { localStorage.setItem(key, String(Date.now())); } catch { /* sin almacenamiento */ }
    setHidden(true);
  };

  return (
    <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3 text-[13px] text-slate-700">
      <div className="flex items-start gap-2">
        <ShieldCheck size={15} className="mt-0.5 flex-shrink-0 text-blue-600" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">
            Filma ha hecho {recent.length} cambio{recent.length === 1 ? "" : "s"} en este proyecto en los últimos {days} días
            {unseen > 0 && unseen < recent.length && <span className="font-normal text-slate-500"> · {unseen} nuevo{unseen === 1 ? "" : "s"}</span>}
          </p>
          <button className="text-xs text-blue-700 hover:underline" onClick={() => setOpen((o) => !o)}>{open ? "Ocultar" : "Ver qué ha cambiado"}</button>
          {open && (
            <ul className="mt-2 space-y-2">
              {recent.map((n) => (
                <li key={n.id} className="rounded-md bg-white/70 px-3 py-2">
                  <p className="text-slate-900">{n.summary}{n.revertedAt && <span className="ml-1.5 text-xs text-slate-500">(deshecho)</span>}</p>
                  <p className="text-xs text-slate-500">{fmt(n.createdAt)} · {n.adminName} · {n.count} elemento{n.count === 1 ? "" : "s"}</p>
                  {n.reason && <p className="mt-0.5 text-xs text-slate-600">Motivo: {n.reason}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button aria-label="Entendido" title="Entendido" onClick={dismiss} className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"><X size={14} /></button>
      </div>
    </div>
  );
}
