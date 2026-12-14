"use client";

// ─── Admin · Cambios ─────────────────────────────────────────────────────────
// Todo lo que el admin ha cambiado por el carril seguro, con el antes y el
// después de cada documento y un botón para deshacerlo. Y la papelera
// universal: lo que se borró, para restaurarlo (o vaciarla, Superadmin).

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, getDocs, limit, orderBy, query, type Timestamp } from "firebase/firestore";
import { RotateCcw, Trash2, Undo2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { Badge, Button, Checkbox, EmptyState, Input, Page, PageHeader, PageLoading, Spinner } from "@/components/ds";
import { BlockTitle, Pills, adminFetch, fmtDate, timeAgo } from "@/components/admin/ui";
import { ConfirmModal } from "@/components/admin/ConfirmModal";
import { ChangeReview, DiffList, type PreviewItem, type Simulation } from "@/components/admin/ops/ChangeReview";
import { useAdminLevel } from "@/components/admin/ops/useAdminLevel";
import { usePathLabel } from "@/components/admin/ops/labels";
import { diffFields } from "@/lib/admin/changes";
import { ADMIN_LEVEL_LABEL, type AdminLevel } from "@/lib/admin/levels";
import { toast } from "@/lib/toast";

interface Entry {
  id: string; action: string; details: string; reason?: string; adminName: string; adminLevel?: AdminLevel;
  status?: string; changeCount?: number; applied?: number; projectIds?: string[]; closedMoney?: number;
  revertedAt?: Timestamp | null; revertedByName?: string; revertOf?: string | null; createdAt: Timestamp | null;
}
interface Rec { seq: number; path: string; kind: "set" | "merge" | "delete"; before: Record<string, unknown> | null; after: Record<string, unknown> | null; tooLarge?: boolean }
interface TrashItem { id: string; path: string; projectId: string | null; deletedAt: Timestamp | null; deletedByName: string; reason?: string; restoredAt: Timestamp | null; data: Record<string, unknown> }

const ACTION_LABEL: Record<string, string> = {
  doc_edit: "Edición de documentos", budget_import: "Importación de presupuesto", budget_restore: "Restaurar versión de presupuesto",
  template_apply: "Aplicar plantilla", project_create: "Alta de proyecto", project_clone: "Clonado de proyecto", bulk: "Acción masiva",
  revert: "Deshacer", trash_restore: "Restaurar de la papelera", import_suppliers: "Importación de proveedores", import_crew: "Importación de equipo",
  config_edit: "Configuración de proyecto", flags: "Flags", admin_level: "Nivel de admin",
};

export default function AdminChanges() {
  const params = useSearchParams();
  const label = usePathLabel();
  const { can } = useAdminLevel();
  const [tab, setTab] = useState<"changes" | "trash">(params.get("tab") === "trash" ? "trash" : "changes");
  const [status, setStatus] = useState<"all" | "partial" | "reverted">((params.get("status") as "partial") || "all");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [trash, setTrash] = useState<TrashItem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(params.get("id"));
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [force, setForce] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [restoring, setRestoring] = useState<TrashItem | null>(null);
  const [purge, setPurge] = useState<string[] | null>(null);
  const [search, setSearch] = useState(params.get("q") || "");
  const [showRestored, setShowRestored] = useState(false);

  const load = useCallback(async () => {
    const [a, t] = await Promise.all([
      getDocs(query(collection(db, "adminAuditLog"), orderBy("createdAt", "desc"), limit(400))),
      getDocs(query(collection(db, "adminTrash"), orderBy("deletedAt", "desc"), limit(400))).catch(() => null),
    ]);
    setEntries(a.docs.map((d) => ({ id: d.id, ...d.data() } as Entry & { kind?: string })).filter((e) => (e as { kind?: string }).kind === "changeset"));
    setTrash((t?.docs || []).map((d) => ({ id: d.id, ...d.data() } as TrashItem)));
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setRecs(null); setForce(false);
    if (!selected) return;
    getDocs(query(collection(db, `adminAuditLog/${selected}/changes`), orderBy("seq"), limit(600))).then((s) => setRecs(s.docs.map((d) => d.data() as Rec)));
  }, [selected]);

  const shown = useMemo(() => (entries || []).filter((e) => {
    if (status === "partial" && e.status !== "partial") return false;
    if (status === "reverted" && !e.revertedAt) return false;
    const q = search.trim().toLowerCase();
    return !q || `${e.details} ${e.reason} ${e.adminName} ${(e.projectIds || []).join(" ")}`.toLowerCase().includes(q);
  }), [entries, status, search]);
  const sel = entries?.find((e) => e.id === selected) || null;

  const recPreviews: PreviewItem[] = useMemo(() => (recs || []).map((r) => ({
    path: r.path, kind: r.kind, exists: !!r.before, diff: r.tooLarge ? [] : diffFields(r.before, r.after), closedMoney: null, noop: false,
  })), [recs]);

  const simulateRevert = async (): Promise<Simulation> => {
    const r = await adminFetch<{ conflicts: { path: string; fields: string[] }[]; untouchable: string[]; previews: PreviewItem[]; needsDoubleConfirm: string[] }>(
      "/api/admin/changes/revert", { auditId: selected, dryRun: true, force });
    const warnings = [
      ...r.conflicts.map((c) => `${label(c.path)} se ha vuelto a cambiar después (${c.fields.slice(0, 4).join(", ")})${force ? ": se pisará" : ": no se tocará"}`),
      ...r.untouchable.map((p) => `${label(p)} era demasiado grande para guardarlo y no se puede deshacer`),
    ];
    return { previews: r.previews, needsDoubleConfirm: r.needsDoubleConfirm, warnings };
  };

  const simulateRestore = async (): Promise<Simulation> => {
    const r = await adminFetch<{ previews: PreviewItem[]; needsDoubleConfirm: string[]; existsNow: boolean }>("/api/admin/trash", { action: "restore", trashId: restoring?.id, dryRun: true });
    return { ...r, warnings: r.existsNow ? ["Ya existe un documento en esa ruta: no se puede restaurar encima."] : [] };
  };

  if (!entries || !trash) return <PageLoading />;
  const pendingTrash = trash.filter((t) => showRestored || !t.restoredAt);

  return (
    <Page>
      <PageHeader title="Cambios" actions={<Pills value={tab} onChange={setTab} label="Vista" options={[
        { value: "changes", label: "Historial", count: entries.length },
        { value: "trash", label: "Papelera", count: trash.filter((t) => !t.restoredAt).length },
      ]} />} />

      {tab === "changes" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Pills value={status} onChange={setStatus} label="Estado" options={[
                { value: "all", label: "Todos" },
                { value: "partial", label: "A medias", count: entries.filter((e) => e.status === "partial").length },
                { value: "reverted", label: "Deshechos", count: entries.filter((e) => e.revertedAt).length },
              ]} />
              <Input className="w-44" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {shown.length === 0 ? <EmptyState title="No hay cambios con estos filtros" /> : (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                {shown.map((e) => (
                  <button key={e.id} onClick={() => setSelected(e.id)} className={`block w-full border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-[#FAFAFA] ${selected === e.id ? "bg-[#F4F4F5]" : ""}`}>
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-slate-900">{ACTION_LABEL[e.action] || e.action}</span>
                      {e.status === "partial" && <Badge tone="danger">A medias</Badge>}
                      {e.revertedAt && <Badge>Deshecho</Badge>}
                      {!!e.closedMoney && <Badge tone="warning">Dinero cerrado</Badge>}
                      <span className="ml-auto flex-shrink-0 text-[11px] text-slate-400">{timeAgo(e.createdAt)}</span>
                    </div>
                    <p className="truncate text-xs text-slate-600">{e.details}</p>
                    <p className="truncate text-[11px] text-slate-400">{e.adminName}{e.adminLevel ? ` · ${ADMIN_LEVEL_LABEL[e.adminLevel]}` : ""} · {e.applied ?? e.changeCount ?? 0} documentos</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0">
            {!sel ? <p className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-[13px] text-slate-400">Elige un cambio para ver el antes y el después.</p> : (
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900">{ACTION_LABEL[sel.action] || sel.action}</h2>
                    <p className="text-[13px] text-slate-600">{sel.details}</p>
                    <p className="mt-1 text-xs text-slate-500">{sel.adminName} · {fmtDate(sel.createdAt, true)}</p>
                    {sel.reason && <p className="mt-2 rounded-md bg-[#F7F7F8] px-3 py-2 text-[13px] text-slate-700">Motivo: {sel.reason}</p>}
                    {sel.revertedAt && <p className="mt-2 text-xs text-slate-500">Deshecho {timeAgo(sel.revertedAt)}{sel.revertedByName ? ` por ${sel.revertedByName}` : ""}</p>}
                    {sel.revertOf && <button className="mt-1 text-xs text-blue-700 hover:underline" onClick={() => setSelected(sel.revertOf!)}>Ver el cambio que deshizo →</button>}
                  </div>
                  {can("revert") && !sel.revertedAt && (
                    <div className="flex flex-col items-end gap-2">
                      <Button variant="danger" onClick={() => setReverting(true)}><Undo2 size={14} /> Deshacer</Button>
                      <Checkbox checked={force} onChange={setForce} label="Pisar cambios posteriores" />
                    </div>
                  )}
                </div>
                <div className="mt-5">
                  <BlockTitle count={recs?.length}>Documentos</BlockTitle>
                  {!recs ? <Spinner /> : <DiffList previews={recPreviews} labelFor={label} max={300} />}
                  {recs?.some((r) => r.tooLarge) && <p className="mt-2 text-xs text-amber-700">Algún documento era demasiado grande para guardar su contenido: ese no se puede deshacer.</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "trash" && (
        <div className="mt-6">
          <div className="mb-3 flex items-center gap-3">
            <Checkbox checked={showRestored} onChange={setShowRestored} label="Mostrar también los restaurados" />
            {can("purge") && pendingTrash.some((t) => !t.restoredAt) && (
              <Button variant="danger" size="sm" className="ml-auto" onClick={() => setPurge(pendingTrash.filter((t) => !t.restoredAt && (t.deletedAt?.toMillis?.() ?? 0) < Date.now() - 30 * 86_400_000).map((t) => t.id))}>
                <Trash2 size={13} /> Vaciar lo de hace más de 30 días
              </Button>
            )}
          </div>
          {pendingTrash.length === 0 ? <EmptyState title="La papelera está vacía" /> : (
            <div className="overflow-hidden rounded-lg border border-slate-200">
              {pendingTrash.map((t) => (
                <div key={t.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-slate-900">{label(t.path)}</p>
                    <p className="truncate text-xs text-slate-500">Borrado {timeAgo(t.deletedAt)} por {t.deletedByName}{t.reason ? ` · ${t.reason}` : ""}</p>
                  </div>
                  {t.restoredAt ? <Badge tone="success">Restaurado</Badge> : (
                    <>
                      {can("write") && <Button size="sm" onClick={() => setRestoring(t)}><RotateCcw size={13} /> Restaurar</Button>}
                      {can("purge") && <Button size="sm" variant="ghost" onClick={() => setPurge([t.id])}>Borrar para siempre</Button>}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ChangeReview
        open={reverting}
        onClose={() => setReverting(false)}
        title="Deshacer cambio"
        confirmLabel="Deshacer"
        labelFor={label}
        simulate={simulateRevert}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/changes/revert", { auditId: selected, dryRun: false, force, reason, confirmPhrase })}
        onDone={() => { toast.success("Cambio deshecho"); load(); }}
        reasonPlaceholder="Por qué se deshace"
      />
      <ChangeReview
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title="Restaurar de la papelera"
        confirmLabel="Restaurar"
        labelFor={label}
        simulate={simulateRestore}
        apply={({ reason, confirmPhrase }) => adminFetch("/api/admin/trash", { action: "restore", trashId: restoring?.id, dryRun: false, reason, confirmPhrase })}
        onDone={() => { toast.success("Restaurado"); load(); }}
      />
      <ConfirmModal
        open={!!purge}
        onClose={() => setPurge(null)}
        title="Borrar para siempre"
        notice={<>Se borrarán definitivamente {purge?.length} elemento{purge?.length === 1 ? "" : "s"} de la papelera. Esto no se puede deshacer.</>}
        confirmLabel="Borrar para siempre"
        onConfirm={async () => {
          if (!purge?.length) return;
          await adminFetch("/api/admin/trash", { action: "purge", trashIds: purge });
          toast.success("Papelera vaciada");
          load();
        }}
      />
    </Page>
  );
}
