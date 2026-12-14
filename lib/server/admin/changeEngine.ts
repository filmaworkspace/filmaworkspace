// ─── Carril seguro del admin (servidor) ──────────────────────────────────────
// Toda escritura del admin nuevo pasa por aquí:
//
//   1. Valida rutas y permisos según el nivel del admin.
//   2. Lee el estado actual de cada documento (antes).
//   3. Simulación: devuelve qué cambiaría, campo a campo, sin escribir.
//   4. Aplicar: exige motivo; si toca dinero cerrado (facturas pagadas, POs
//      cerradas, pagos), además la segunda confirmación.
//   5. Escribe por lotes. Por cada documento guarda en la auditoría el antes y
//      el después reales (adminAuditLog/{id}/changes), para poder deshacer.
//   6. Lo borrado va a la papelera (adminTrash) y se puede restaurar.
//   7. Avisa al proyecto (projects/{id}/adminChanges): el equipo ve qué cambió
//      Filma y por qué.

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import {
  changeError, chunk, deepEqual, diffFields, DOUBLE_CONFIRM_PHRASE, isClosedMoney, projectChange, projectOfPath,
  type AdminChange, type FieldDiff,
} from "@/lib/admin/changes";
import { can, type AdminCapability, type AdminLevel } from "@/lib/admin/levels";
import { dataFromPlain, docToPlain, type Plain } from "./json";

export interface AdminActor { uid: string; name: string; level: AdminLevel }

export interface ChangePreview {
  path: string;
  kind: AdminChange["kind"];
  exists: boolean;
  diff: FieldDiff[];
  /** "factura pagada", "PO cerrada", "pago" si exige doble confirmación. */
  closedMoney: string | null;
  /** El cambio no altera nada (se omite al aplicar). */
  noop: boolean;
}

export interface ChangeSetResult {
  dryRun: boolean;
  previews: ChangePreview[];
  /** Rutas que exigen la segunda confirmación. */
  needsDoubleConfirm: string[];
  projects: string[];
  auditId?: string;
  applied: number;
  /** Documentos protegidos encontrados y aún sin la segunda confirmación. */
  blocked?: boolean;
}

export class ChangeError extends Error {
  constructor(message: string, public status = 400, public code?: string, public extra?: Record<string, unknown>) { super(message); }
}

const MAX_CHANGES = 3000;
const BATCH_OPS = 400;
// Un documento de Firestore admite ~1 MiB: lo que no cabe en la auditoría se
// marca como no reversible en vez de fallar.
const MAX_RECORD_CHARS = 450_000;

interface Opts {
  actor: AdminActor;
  changes: AdminChange[];
  dryRun: boolean;
  /** Obligatorio al aplicar. Queda en la auditoría y en el aviso al proyecto. */
  reason?: string;
  confirmPhrase?: string;
  /** Código de la acción en la auditoría (doc_edit, budget_import…). */
  action: string;
  /** Frase legible: "Arte · 3 POs editadas". */
  summary: string;
  /** Capacidad que exige el conjunto (write por defecto). */
  capability?: AdminCapability;
  /** Borrar documentos: por defecto exige "delete" (Superadmin). Los flujos guiados (importar, plantillas, deshacer) lo relajan. */
  deleteCapability?: AdminCapability;
  /** No avisar a los proyectos (p. ej. cambios en plantillas). */
  silent?: boolean;
  revertOf?: string;
  meta?: Record<string, unknown>;
}

function userFieldsTouched(c: AdminChange): boolean {
  const parts = c.path.split("/");
  if (parts[0] !== "users" || parts.length !== 2) return false;
  if (c.kind === "delete") return true;
  return Object.keys(c.data || {}).some((k) => k === "role" || k === "adminLevel" || k.startsWith("role.") || k.startsWith("adminLevel."));
}

/** Pasa "a.b": v a { a: { b: v } } para set con mergeFields. */
function nestDotted(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!k.includes(".")) { out[k] = v; continue; }
    const segs = k.split(".");
    let cur = out;
    for (let i = 0; i < segs.length - 1; i++) {
      const next = cur[segs[i]];
      cur[segs[i]] = next && typeof next === "object" && !Array.isArray(next) && !(next instanceof Timestamp) ? next : {};
      cur = cur[segs[i]] as Record<string, unknown>;
    }
    cur[segs[segs.length - 1]] = v;
  }
  return out;
}

async function readMany(paths: string[]): Promise<Map<string, Record<string, Plain> | null>> {
  const out = new Map<string, Record<string, Plain> | null>();
  for (const group of chunk([...new Set(paths)], 300)) {
    const snaps = await db.getAll(...group.map((p) => db.doc(p)));
    snaps.forEach((s, i) => out.set(group[i], s.exists ? docToPlain(s.data()) : null));
  }
  return out;
}

export function validateChanges(changes: unknown): AdminChange[] {
  if (!Array.isArray(changes) || !changes.length) throw new ChangeError("No hay cambios");
  if (changes.length > MAX_CHANGES) throw new ChangeError(`Demasiados cambios de una vez (máximo ${MAX_CHANGES})`);
  for (const c of changes) {
    const e = changeError(c);
    if (e) throw new ChangeError(e);
  }
  const seen = new Set<string>();
  for (const c of changes as AdminChange[]) {
    if (seen.has(c.path)) throw new ChangeError(`El documento ${c.path} aparece dos veces`);
    seen.add(c.path);
  }
  return changes as AdminChange[];
}

export async function applyChangeSet(o: Opts): Promise<ChangeSetResult> {
  const changes = validateChanges(o.changes);
  const cap = o.capability || "write";
  if (!can(o.actor.level, cap)) throw new ChangeError("Tu nivel de admin no permite esta acción", 403, "level");
  if (changes.some((c) => c.kind === "delete") && !can(o.actor.level, o.deleteCapability || "delete")) {
    throw new ChangeError("Borrar documentos es solo para Superadmin", 403, "level");
  }
  if (changes.some(userFieldsTouched) && !can(o.actor.level, "manageAdmins")) {
    throw new ChangeError("Cambiar el rol o el nivel de un usuario es solo para Superadmin", 403, "level");
  }

  const before = await readMany(changes.map((c) => c.path));
  const now = new Date();
  const previews: ChangePreview[] = changes.map((c) => {
    const b = before.get(c.path) ?? null;
    const after = projectChange(b, c, now);
    const diff = diffFields(b, after);
    return {
      path: c.path, kind: c.kind, exists: b !== null, diff,
      closedMoney: isClosedMoney(c.path, b),
      noop: c.kind === "delete" ? b === null : diff.length === 0,
    };
  });
  const needsDoubleConfirm = previews.filter((p) => p.closedMoney && !p.noop).map((p) => p.path);
  const projects = [...new Set(changes.map((c) => projectOfPath(c.path)).filter((x): x is string => !!x))];
  const base: ChangeSetResult = { dryRun: o.dryRun, previews, needsDoubleConfirm, projects, applied: 0 };
  if (o.dryRun) return base;

  const reason = (o.reason || "").trim();
  if (reason.length < 3) throw new ChangeError("Escribe el motivo del cambio (queda en la auditoría y lo verá el proyecto)");
  if (needsDoubleConfirm.length) {
    if (!can(o.actor.level, "money")) throw new ChangeError("Tu nivel no permite tocar dinero cerrado", 403, "level");
    if ((o.confirmPhrase || "").trim().toUpperCase() !== DOUBLE_CONFIRM_PHRASE) {
      throw new ChangeError(`Este cambio toca dinero cerrado: escribe ${DOUBLE_CONFIRM_PHRASE} para confirmarlo`, 409, "double_confirm", { needsDoubleConfirm });
    }
  }

  const todo = changes.filter((_, i) => !previews[i].noop);
  if (!todo.length) return { ...base, dryRun: false };

  // Cabecera de la auditoría: se crea antes de escribir nada.
  const auditRef = db.collection("adminAuditLog").doc();
  await auditRef.set({
    action: o.action,
    details: o.summary.slice(0, 1000),
    reason: reason.slice(0, 1000),
    adminId: o.actor.uid,
    adminName: o.actor.name,
    adminLevel: o.actor.level,
    kind: "changeset",
    status: "applying",
    changeCount: todo.length,
    projectIds: projects.slice(0, 50),
    closedMoney: needsDoubleConfirm.length,
    revertOf: o.revertOf || null,
    revertedAt: null,
    meta: o.meta ? docToPlain(o.meta) : null,
    createdAt: FieldValue.serverTimestamp(),
  });

  let applied = 0;
  let seq = 0;
  try {
    // Cada cambio: 1 escritura (+1 a la papelera si borra). Lotes de ~400.
    for (const group of chunk(todo, Math.floor(BATCH_OPS / 2))) {
      const batch = db.batch();
      for (const c of group) {
        const ref = db.doc(c.path);
        const b = before.get(c.path) ?? null;
        if (c.kind === "delete") {
          batch.delete(ref);
          if (b) {
            batch.set(db.collection("adminTrash").doc(), {
              path: c.path, data: b, projectId: projectOfPath(c.path), auditId: auditRef.id,
              deletedAt: FieldValue.serverTimestamp(), deletedBy: o.actor.uid, deletedByName: o.actor.name,
              reason: reason.slice(0, 300), restoredAt: null,
            });
          }
        } else if (c.kind === "set") {
          batch.set(ref, dataFromPlain(c.data as Record<string, Plain>, false));
        } else {
          const data = dataFromPlain(c.data as Record<string, Plain>, true);
          batch.set(ref, nestDotted(data), { mergeFields: Object.keys(c.data || {}) });
        }
      }
      await batch.commit();

      // El después real (con las horas del servidor) para poder deshacer.
      const after = await readMany(group.map((c) => c.path));
      const rec = db.batch();
      for (const c of group) {
        const b = before.get(c.path) ?? null;
        const a = after.get(c.path) ?? null;
        const tooLarge = JSON.stringify(b ?? "").length + JSON.stringify(a ?? "").length > MAX_RECORD_CHARS;
        rec.set(auditRef.collection("changes").doc(String(seq).padStart(5, "0")), {
          seq, path: c.path, kind: c.kind,
          before: tooLarge ? null : b, after: tooLarge ? null : a,
          existedBefore: b !== null, tooLarge,
          fields: diffFields(b, a).map((d) => d.field).slice(0, 60),
        });
        seq++;
      }
      await rec.commit();
      applied += group.length;
    }

    const notices = db.batch();
    if (!o.silent) {
      for (const pid of projects) {
        const n = todo.filter((c) => projectOfPath(c.path) === pid).length;
        notices.set(db.doc(`projects/${pid}/adminChanges/${auditRef.id}`), {
          auditId: auditRef.id, action: o.action, summary: o.summary.slice(0, 300), reason: reason.slice(0, 300),
          adminName: o.actor.name, count: n, createdAt: FieldValue.serverTimestamp(), revertedAt: null,
        });
      }
    }
    notices.update(auditRef, { status: "applied", applied });
    await notices.commit();
  } catch (e) {
    await auditRef.update({ status: "partial", applied, error: String((e as Error).message || e).slice(0, 500) }).catch(() => {});
    throw new ChangeError(`Se aplicaron ${applied} de ${todo.length} cambios antes de un error: ${(e as Error).message}. Puedes deshacer lo aplicado desde Cambios.`, 500);
  }

  return { ...base, dryRun: false, auditId: auditRef.id, applied };
}

// ─── Deshacer ────────────────────────────────────────────────────────────────

export interface RevertConflict { path: string; fields: string[] }

export async function revertChangeSet(o: { actor: AdminActor; auditId: string; dryRun: boolean; force?: boolean; reason?: string; confirmPhrase?: string }) {
  if (!can(o.actor.level, "revert")) throw new ChangeError("Tu nivel de admin no permite deshacer", 403, "level");
  const ref = db.collection("adminAuditLog").doc(o.auditId);
  const head = await ref.get();
  if (!head.exists) throw new ChangeError("Entrada de auditoría no encontrada", 404);
  const h = head.data() || {};
  if (h.kind !== "changeset") throw new ChangeError("Esta entrada no se puede deshacer (es anterior al carril seguro)");
  if (h.revertedAt) throw new ChangeError("Ya se deshizo");
  // Deshacer una acción masiva es tan delicado como hacerla.
  if (h.action === "bulk" && !can(o.actor.level, "bulk")) throw new ChangeError("Deshacer una acción masiva es solo para Superadmin", 403, "level");

  const recs = (await ref.collection("changes").orderBy("seq").get()).docs.map((d) => d.data());
  if (!recs.length) throw new ChangeError("No hay cambios guardados que deshacer");
  const untouchable = recs.filter((r) => r.tooLarge).map((r) => r.path as string);

  const current = await readMany(recs.map((r) => r.path as string));
  const conflicts: RevertConflict[] = [];
  const changes: AdminChange[] = [];
  for (const r of recs) {
    if (r.tooLarge) continue;
    const cur = current.get(r.path) ?? null;
    if (!deepEqual(cur, r.after ?? null)) {
      conflicts.push({ path: r.path, fields: diffFields(r.after ?? null, cur).map((d) => d.field) });
      if (!o.force) continue;
    }
    changes.push(r.before == null ? { kind: "delete", path: r.path } : { kind: "set", path: r.path, data: r.before });
  }

  if (o.dryRun || !changes.length) {
    const sim = changes.length
      ? await applyChangeSet({ actor: o.actor, changes, dryRun: true, action: "revert", summary: "", deleteCapability: "revert" })
      : null;
    return { dryRun: true, conflicts, untouchable, previews: sim?.previews || [], needsDoubleConfirm: sim?.needsDoubleConfirm || [], count: changes.length };
  }

  const res = await applyChangeSet({
    actor: o.actor, changes, dryRun: false, reason: o.reason, confirmPhrase: o.confirmPhrase,
    action: "revert", summary: `Deshacer: ${h.details || h.action}`, revertOf: o.auditId, deleteCapability: "revert",
  });
  await ref.update({ revertedAt: FieldValue.serverTimestamp(), revertedBy: o.actor.uid, revertedByName: o.actor.name, revertAuditId: res.auditId || null });
  for (const pid of (h.projectIds || []) as string[]) {
    await db.doc(`projects/${pid}/adminChanges/${o.auditId}`).set({ revertedAt: FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
  }
  // Los documentos que vuelven de la papelera quedan marcados como restaurados.
  const restored = changes.filter((c) => c.kind === "set" && recs.find((r) => r.path === c.path && r.kind === "delete")).map((c) => c.path);
  if (restored.length) {
    const trash = await db.collection("adminTrash").where("auditId", "==", o.auditId).get();
    const b = db.batch();
    trash.docs.filter((d) => restored.includes(d.data().path)).forEach((d) => b.update(d.ref, { restoredAt: FieldValue.serverTimestamp(), restoredBy: o.actor.uid }));
    if (trash.size) await b.commit();
  }
  return { dryRun: false, conflicts, untouchable, auditId: res.auditId, applied: res.applied };
}

// ─── Papelera ────────────────────────────────────────────────────────────────

export async function restoreFromTrash(o: { actor: AdminActor; trashId: string; dryRun: boolean; reason?: string; confirmPhrase?: string }) {
  const ref = db.collection("adminTrash").doc(o.trashId);
  const snap = await ref.get();
  if (!snap.exists) throw new ChangeError("No está en la papelera", 404);
  const t = snap.data() || {};
  if (t.restoredAt) throw new ChangeError("Ya se restauró");
  const exists = (await db.doc(t.path).get()).exists;
  if (exists && !o.dryRun) throw new ChangeError("Ya existe un documento en esa ruta: no se sobrescribe");
  const res = await applyChangeSet({
    actor: o.actor, changes: [{ kind: "set", path: t.path, data: t.data }], dryRun: o.dryRun, reason: o.reason, confirmPhrase: o.confirmPhrase,
    action: "trash_restore", summary: `Restaurado de la papelera: ${t.path}`,
  });
  if (!o.dryRun) await ref.update({ restoredAt: FieldValue.serverTimestamp(), restoredBy: o.actor.uid, restoreAuditId: res.auditId || null });
  return { ...res, existsNow: exists };
}

export async function purgeTrash(o: { actor: AdminActor; trashIds: string[] }) {
  if (!can(o.actor.level, "purge")) throw new ChangeError("Vaciar la papelera es solo para Superadmin", 403, "level");
  const ids = o.trashIds.filter((x) => typeof x === "string").slice(0, 400);
  const b = db.batch();
  ids.forEach((id) => b.delete(db.collection("adminTrash").doc(id)));
  await b.commit();
  await db.collection("adminAuditLog").add({
    action: "trash_purge", details: `${ids.length} elementos borrados definitivamente de la papelera`,
    adminId: o.actor.uid, adminName: o.actor.name, adminLevel: o.actor.level, createdAt: FieldValue.serverTimestamp(),
  });
  return { purged: ids.length };
}

/** Respuesta HTTP uniforme para los errores del carril. */
export function changeErrorBody(e: unknown) {
  if (e instanceof ChangeError) return { status: e.status, body: { error: e.message, code: e.code, ...(e.extra || {}) } };
  console.error("[admin-change]", e);
  return { status: 500, body: { error: (e as Error)?.message || "Error inesperado" } };
}
