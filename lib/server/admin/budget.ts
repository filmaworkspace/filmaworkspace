// ─── Volcado de presupuestos (servidor) ──────────────────────────────────────
// Convierte un presupuesto importado (cuentas y subcuentas) en cambios sobre
// el proyecto, que luego aplica el carril seguro:
//
//   projects/{id}/accounts/{accId}                    { code, description }
//   projects/{id}/accounts/{accId}/subaccounts/{subId} { code, description, accountId, committed, actual }
//   projects/{id}/budgetLines/{subId}                  { budgeted, accountId, code }
//   projects/{id}/budgetVersions/{vId}                 { name, lines, total, current }
//
// Modos:
//   replace  el presupuesto queda como el archivo. Lo que sobra se borra,
//            salvo subcuentas con gasto imputado (se quedan con 0).
//   merge    añade lo nuevo y actualiza importes y nombres; no borra nada.
//   version  solo guarda el archivo como versión, sin tocar el presupuesto.
// En replace y merge se guarda antes una foto del presupuesto actual.

import { db } from "@/lib/firebase-admin";
import { flatten, unflatten, type FlatLine, type ImportAccount } from "@/lib/admin/budgetImport";
import { SERVER_NOW, type AdminChange } from "@/lib/admin/changes";
import type { AdminActor } from "./changeEngine";
import { docToPlain } from "./json";

export type ImportMode = "replace" | "merge" | "version";

interface LiveSub { id: string; accountId: string; code: string; description: string; budgeted: number; spent: number; data: Record<string, unknown> }
interface LiveAccount { id: string; code: string; description: string; subs: LiveSub[] }

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export async function loadLiveBudget(projectId: string): Promise<LiveAccount[]> {
  const base = `projects/${projectId}`;
  const [accSnap, linesSnap] = await Promise.all([db.collection(`${base}/accounts`).get(), db.collection(`${base}/budgetLines`).get()]);
  const figures = new Map(linesSnap.docs.map((d) => [d.id, Number(d.data().budgeted) || 0]));
  const subsSnaps = await Promise.all(accSnap.docs.map((a) => a.ref.collection("subaccounts").get()));
  return accSnap.docs.map((a, i) => ({
    id: a.id,
    code: String(a.data().code || ""),
    description: String(a.data().description || ""),
    subs: subsSnaps[i].docs.map((s) => {
      const d = s.data();
      return {
        id: s.id, accountId: a.id, code: String(d.code || ""), description: String(d.description || ""),
        // Cifra protegida; las subcuentas antiguas aún pueden tenerla dentro.
        budgeted: figures.get(s.id) ?? (Number(d.budgeted) || 0),
        spent: r2((Number(d.committed) || 0) + (Number(d.actual) || 0) + (Number(d.box) || 0)),
        data: docToPlain(d) || {},
      };
    }),
  }));
}

export const liveToLines = (live: LiveAccount[]): FlatLine[] =>
  flatten(live.map((a) => ({ code: a.code, description: a.description, subs: a.subs.map((s) => ({ code: s.code, description: s.description, budgeted: s.budgeted })) })));

export interface BudgetPlan {
  changes: AdminChange[];
  warnings: string[];
  stats: { accountsNew: number; accountsUpdated: number; accountsRemoved: number; subsNew: number; subsUpdated: number; subsMoved: number; subsRemoved: number; subsKept: number; totalBefore: number; totalAfter: number };
  versionId?: string;
}

export async function planBudget(o: {
  projectId: string; accounts: ImportAccount[]; mode: ImportMode; actor: AdminActor;
  versionName?: string; fileName?: string; /** Restaurar esta versión (se marca como vigente). */ fromVersionId?: string;
}): Promise<BudgetPlan> {
  const base = `projects/${o.projectId}`;
  const live = await loadLiveBudget(o.projectId);
  const changes: AdminChange[] = [];
  const warnings: string[] = [];
  const stats: BudgetPlan["stats"] = { accountsNew: 0, accountsUpdated: 0, accountsRemoved: 0, subsNew: 0, subsUpdated: 0, subsMoved: 0, subsRemoved: 0, subsKept: 0, totalBefore: 0, totalAfter: 0 };
  const liveLines = liveToLines(live);
  stats.totalBefore = r2(liveLines.reduce((t, l) => t + l.b, 0));
  const importedLines = flatten(o.accounts);
  stats.totalAfter = o.mode === "version" ? stats.totalBefore : r2(importedLines.reduce((t, l) => t + l.b, 0));
  const now = SERVER_NOW;
  const who = { createdBy: o.actor.uid, createdByName: o.actor.name };
  const stamp = new Date().toLocaleString("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  // Versiones: la vigente pasa a no serlo; la nueva (importada o restaurada) es la vigente.
  const versions = await db.collection(`${base}/budgetVersions`).get();
  const newVersionId = db.collection(`${base}/budgetVersions`).doc().id;
  if (o.mode !== "version") {
    if (liveLines.length) {
      changes.push({ kind: "set", path: `${base}/budgetVersions/${db.collection(`${base}/budgetVersions`).doc().id}`, data: {
        name: `Antes de ${o.fromVersionId ? "restaurar" : "importar"} · ${stamp}`, source: "snapshot", lines: liveLines,
        total: stats.totalBefore, count: liveLines.filter((l) => l.c).length, current: false, createdAt: now, ...who,
      } });
    }
    versions.docs.filter((v) => v.data().current && v.id !== o.fromVersionId).forEach((v) => changes.push({ kind: "merge", path: v.ref.path, data: { current: false } }));
  }
  if (o.fromVersionId) {
    changes.push({ kind: "merge", path: `${base}/budgetVersions/${o.fromVersionId}`, data: { current: true, restoredAt: now, restoredBy: o.actor.uid } });
  } else {
    changes.push({ kind: "set", path: `${base}/budgetVersions/${newVersionId}`, data: {
      name: (o.versionName || "").trim().slice(0, 120) || `Importación · ${stamp}`, source: "import", fileName: (o.fileName || "").slice(0, 200),
      mode: o.mode, lines: importedLines, total: r2(importedLines.reduce((t, l) => t + l.b, 0)), count: importedLines.filter((l) => l.c).length,
      current: o.mode !== "version", createdAt: now, ...who,
    } });
  }
  if (o.mode === "version") return { changes, warnings, stats, versionId: newVersionId };

  // Presupuesto vivo.
  const accByCode = new Map<string, LiveAccount>();
  for (const a of live) {
    if (accByCode.has(a.code)) warnings.push(`El proyecto ya tenía dos cuentas con el código ${a.code}; se usa la primera`);
    else accByCode.set(a.code, a);
  }
  const subByCode = new Map<string, LiveSub>();
  for (const s of live.flatMap((a) => a.subs)) {
    if (subByCode.has(s.code)) warnings.push(`El proyecto ya tenía dos subcuentas con el código ${s.code}; se usa la primera`);
    else subByCode.set(s.code, s);
  }
  const usedAccounts = new Set<string>();
  const usedSubs = new Set<string>();

  for (const a of o.accounts) {
    let accId: string;
    const la = accByCode.get(a.code);
    if (la) {
      accId = la.id;
      usedAccounts.add(la.id);
      if (a.description && la.description !== a.description) { changes.push({ kind: "merge", path: `${base}/accounts/${accId}`, data: { description: a.description } }); stats.accountsUpdated++; }
    } else {
      accId = db.collection(`${base}/accounts`).doc().id;
      changes.push({ kind: "set", path: `${base}/accounts/${accId}`, data: { code: a.code, description: a.description, createdAt: now, createdBy: o.actor.uid, source: "admin_import" } });
      stats.accountsNew++;
    }
    for (const s of a.subs) {
      const ls = subByCode.get(s.code);
      const figure = { budgeted: r2(s.budgeted), accountId: accId, code: s.code };
      if (ls && ls.accountId === accId) {
        usedSubs.add(ls.id);
        const descChanged = !!s.description && ls.description !== s.description;
        const figChanged = Math.abs(ls.budgeted - s.budgeted) > 0.004;
        if (descChanged) changes.push({ kind: "merge", path: `${base}/accounts/${accId}/subaccounts/${ls.id}`, data: { description: s.description } });
        if (figChanged || "budgeted" in ls.data) changes.push({ kind: "merge", path: `${base}/budgetLines/${ls.id}`, data: figure });
        if ("budgeted" in ls.data) changes.push({ kind: "merge", path: `${base}/accounts/${accId}/subaccounts/${ls.id}`, data: { budgeted: { __delete: true } } });
        if (descChanged || figChanged) stats.subsUpdated++;
      } else if (ls) {
        // Cambia de cuenta: misma id (las POs y facturas siguen apuntando a ella) bajo la nueva cuenta.
        usedSubs.add(ls.id);
        const data = { ...ls.data, accountId: accId, description: s.description || ls.description };
        delete (data as Record<string, unknown>).budgeted;
        changes.push({ kind: "set", path: `${base}/accounts/${accId}/subaccounts/${ls.id}`, data });
        changes.push({ kind: "delete", path: `${base}/accounts/${ls.accountId}/subaccounts/${ls.id}` });
        changes.push({ kind: "merge", path: `${base}/budgetLines/${ls.id}`, data: figure });
        warnings.push(`${s.code} pasa de la cuenta ${live.find((x) => x.id === ls.accountId)?.code} a la ${a.code}`);
        stats.subsMoved++;
      } else {
        const subId = db.collection(`${base}/accounts/${accId}/subaccounts`).doc().id;
        changes.push({ kind: "set", path: `${base}/accounts/${accId}/subaccounts/${subId}`, data: { code: s.code, description: s.description, committed: 0, actual: 0, accountId: accId, createdAt: now, createdBy: o.actor.uid, source: "admin_import" } });
        changes.push({ kind: "set", path: `${base}/budgetLines/${subId}`, data: figure });
        stats.subsNew++;
      }
    }
  }

  if (o.mode === "replace") {
    for (const la of live) {
      let keepAccount = usedAccounts.has(la.id);
      for (const ls of la.subs) {
        if (usedSubs.has(ls.id)) continue;
        if (ls.spent !== 0) {
          // Tiene gasto imputado: no se borra; se queda sin presupuesto.
          keepAccount = true;
          stats.subsKept++;
          if (ls.budgeted !== 0) changes.push({ kind: "merge", path: `${base}/budgetLines/${ls.id}`, data: { budgeted: 0, accountId: la.id, code: ls.code } });
          warnings.push(`${ls.code} no está en el archivo pero tiene gasto imputado (${ls.spent.toLocaleString("es-ES")} €): se mantiene con presupuesto 0`);
          continue;
        }
        changes.push({ kind: "delete", path: `${base}/accounts/${la.id}/subaccounts/${ls.id}` });
        changes.push({ kind: "delete", path: `${base}/budgetLines/${ls.id}` });
        stats.subsRemoved++;
      }
      if (!keepAccount) { changes.push({ kind: "delete", path: `${base}/accounts/${la.id}` }); stats.accountsRemoved++; }
    }
  }

  // Un budgetLines puede no existir aún al borrarlo: el carril lo trata como "sin cambios".
  return { changes: dedupe(changes), warnings, stats, versionId: o.fromVersionId || newVersionId };
}

/** Si una ruta sale dos veces (p. ej. merge de descripción y de "budgeted"), se juntan. */
function dedupe(changes: AdminChange[]): AdminChange[] {
  const out = new Map<string, AdminChange>();
  for (const c of changes) {
    const prev = out.get(c.path);
    if (!prev) { out.set(c.path, c); continue; }
    if (prev.kind === "merge" && c.kind === "merge") out.set(c.path, { ...prev, data: { ...prev.data, ...c.data } });
    else if (c.kind === "delete" || prev.kind === "delete") out.set(c.path, c.kind === "delete" ? c : prev);
    else if (prev.kind === "set" && c.kind === "merge") out.set(c.path, { kind: "set", path: c.path, data: { ...prev.data, ...c.data } });
    else out.set(c.path, c);
  }
  return [...out.values()];
}

export async function versionAccounts(projectId: string, versionId: string): Promise<{ accounts: ImportAccount[]; name: string }> {
  const v = await db.doc(`projects/${projectId}/budgetVersions/${versionId}`).get();
  if (!v.exists) throw new Error("Versión no encontrada");
  const d = v.data() || {};
  return { accounts: unflatten((d.lines || []) as FlatLine[]), name: d.name || versionId };
}
