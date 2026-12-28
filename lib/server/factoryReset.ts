// ─── Restablecer la app (borrado total) ──────────────────────────────────────
// Borra TODO: Firestore (todas las colecciones y subcolecciones), Storage
// (todos los archivos) y Authentication (todas las cuentas). Solo se quedan
// las cuentas con rol admin (su usuario de Auth y su documento en users, sin
// subcolecciones) y la colección factoryReset, que guarda el estado del
// borrado en curso y el registro de quién lo hizo.
//
// No hay copia: no se puede deshacer. Por eso exige, en el servidor:
//   1. ALLOW_FACTORY_RESET=1 en las variables de entorno (apagado por defecto).
//   2. Admin de nivel superadmin, fuera de «Ver como».
//   3. Contraseña confirmada hace menos de 5 minutos.
//   4. Un análisis previo de lo que se va a borrar (caduca a los 10 minutos).
//   5. Un código de 6 dígitos enviado al email del admin (3 intentos).
//   6. Escribir la frase «BORRAR TODO <id del proyecto de Firebase>».
// Además avisa por email a todos los admins al pedir el código, al empezar y
// al terminar, y en la interfaz hay una cuenta atrás de 10 segundos.

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { adminAuth, db } from "@/lib/firebase-admin";
import { sendEmail } from "@/lib/emails/send";

export const RESET_COLLECTION = "factoryReset";
const STATE = () => db.doc(`${RESET_COLLECTION}/state`);
const SCAN_TTL = 10 * 60_000;
const CODE_TTL = 10 * 60_000;
const MAX_CODE_ATTEMPTS = 3;
/** Tiempo de trabajo por llamada (la función tiene 300 s). */
const BUDGET_MS = 230_000;

export const resetEnabled = () => process.env.ALLOW_FACTORY_RESET === "1";
export const firebaseProjectId = () => process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.GCLOUD_PROJECT || "filma";
export const confirmPhrase = () => `BORRAR TODO ${firebaseProjectId()}`;
const bucket = () => getStorage().bucket(process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export type Phase = "auth" | "firestore" | "storage" | "done";
export const PHASES: Phase[] = ["auth", "firestore", "storage", "done"];

export interface ResetScan {
  projectId: string;
  collections: { name: string; docs: number }[];
  firestoreDocs: number;
  authUsers: number;
  adminsKept: { uid: string; email: string }[];
  storageFiles: number;
  storageFilesCapped: boolean;
  scannedAt: number;
}

export interface ResetProgress {
  status: "idle" | "armed" | "running" | "done";
  phase: Phase;
  deleted: { authUsers: number; collections: number; storageFiles: number };
  startedAt?: number; finishedAt?: number; startedByName?: string;
  errors: string[];
}

// ─── Administradores que se conservan ────────────────────────────────────────
async function adminUids() {
  const snap = await db.collection("users").where("role", "==", "admin").get();
  return snap.docs.map((d) => ({ uid: d.id, email: String(d.data().email || "") }));
}

// ─── Análisis ────────────────────────────────────────────────────────────────
export async function scanReset(): Promise<ResetScan> {
  const admins = await adminUids();
  const cols = (await db.listCollections()).filter((c) => c.id !== RESET_COLLECTION);
  const collections = await Promise.all(cols.map(async (c) => {
    const n = (await c.count().get()).data().count;
    return { name: c.id, docs: c.id === "users" ? Math.max(0, n - admins.length) : n };
  }));
  collections.sort((a, b) => b.docs - a.docs);

  let authUsers = 0; let token: string | undefined;
  do { const page = await adminAuth.listUsers(1000, token); authUsers += page.users.length; token = page.pageToken; } while (token);

  let storageFiles = 0; let capped = false;
  try {
    let pageToken: string | undefined;
    do {
      const res = await bucket().getFiles({ maxResults: 1000, autoPaginate: false, pageToken });
      storageFiles += res[0].length;
      if (storageFiles >= 20_000) { capped = true; break; }
      pageToken = (res[1] as { pageToken?: string } | null)?.pageToken;
    } while (pageToken);
  } catch (e) { console.warn("[factory-reset] Storage no disponible:", e); }

  return {
    projectId: firebaseProjectId(), collections, firestoreDocs: collections.reduce((s, c) => s + c.docs, 0),
    authUsers: Math.max(0, authUsers - admins.length), adminsKept: admins, storageFiles, storageFilesCapped: capped, scannedAt: Date.now(),
  };
}

// ─── Código por email ────────────────────────────────────────────────────────
export async function armReset(actor: { uid: string; name: string }, scan: ResetScan) {
  const cur = (await STATE().get()).data();
  if (cur?.status === "running") throw new Error("Ya hay un restablecimiento en curso");
  const me = await adminAuth.getUser(actor.uid);
  if (!me.email) throw new Error("Tu cuenta no tiene email");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await STATE().set({
    status: "armed", armedBy: actor.uid, armedByName: actor.name, scan,
    codeHash: hash(code), codeExpiresAt: Date.now() + CODE_TTL, codeAttempts: 0,
    phase: "auth", deleted: { authUsers: 0, collections: 0, storageFiles: 0 }, errors: [],
    updatedAt: FieldValue.serverTimestamp(),
  });
  await log("armed", actor, `Código enviado. Se borrarían ${scan.firestoreDocs} documentos, ${scan.authUsers} cuentas y ${scan.storageFiles}${scan.storageFilesCapped ? "+" : ""} archivos.`);
  // En el emulador local no hay email: el código sale en la consola del servidor.
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.NODE_ENV !== "production") {
    console.info(`[factory-reset] Código (solo emulador): ${code}`);
  } else {
    const sent = await sendEmail({
    to: me.email,
    subject: `Código para BORRAR TODOS LOS DATOS de Filma (${scan.projectId})`,
    html: `<p>Has pedido restablecer Filma (<b>${scan.projectId}</b>). Esto borra todos los proyectos, usuarios y archivos y <b>no se puede deshacer</b>.</p>
<p>Tu código es:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
<p>Caduca en 10 minutos. Si no has sido tú, cambia tu contraseña y quita ALLOW_FACTORY_RESET en Vercel.</p>`,
    tags: [{ name: "type", value: "verify-code" }],
    }).catch((e: Error) => ({ error: { message: e.message } }));
    if (sent.error) {
      await STATE().set({ status: "idle", updatedAt: FieldValue.serverTimestamp() });
      throw new Error("No se ha podido enviar el código por email. No se ha borrado nada.");
    }
  }
  await alertAdmins(`Se ha pedido un código para borrar todos los datos de Filma`,
    `${actor.name} ha pedido el código para restablecer Filma (${scan.projectId}). Si no lo esperabas, quita ALLOW_FACTORY_RESET en Vercel ya.`, me.email);
  return { email: me.email.replace(/^(.{2}).*(@.*)$/, "$1•••$2") };
}

// ─── Empezar ─────────────────────────────────────────────────────────────────
export async function startReset(actor: { uid: string; name: string }, code: string, phrase: string) {
  return db.runTransaction(async (tx) => {
    const ref = STATE(); const s = (await tx.get(ref)).data();
    if (!s || s.status !== "armed") throw new Error("Primero pide el código");
    if (s.armedBy !== actor.uid) throw new Error("El código lo pidió otro admin");
    if (Date.now() > s.codeExpiresAt || Date.now() > s.scan.scannedAt + SCAN_TTL) {
      tx.update(ref, { status: "idle", codeHash: FieldValue.delete() });
      throw new Error("El código o el análisis han caducado. Vuelve a empezar.");
    }
    if (phrase.trim() !== confirmPhrase()) throw new Error("La frase de confirmación no coincide");
    const a = Buffer.from(hash(code.trim())); const b = Buffer.from(String(s.codeHash));
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      const n = (s.codeAttempts || 0) + 1;
      tx.update(ref, n >= MAX_CODE_ATTEMPTS ? { status: "idle", codeHash: FieldValue.delete(), codeAttempts: n } : { codeAttempts: n });
      throw new Error(n >= MAX_CODE_ATTEMPTS ? "Código incorrecto. Has agotado los intentos: vuelve a empezar." : `Código incorrecto. Te quedan ${MAX_CODE_ATTEMPTS - n} intentos.`);
    }
    tx.update(ref, {
      status: "running", phase: "auth", codeHash: FieldValue.delete(),
      startedAt: Date.now(), startedBy: actor.uid, startedByName: actor.name, updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  }).then(async () => {
    await log("started", actor, "Borrado iniciado");
    await alertAdmins("Se está borrando todo Filma", `${actor.name} ha iniciado el restablecimiento completo de Filma (${firebaseProjectId()}).`);
  });
}

// ─── Trabajo por fases (reanudable) ──────────────────────────────────────────
export async function continueReset(actor: { uid: string; name: string }): Promise<ResetProgress> {
  const t0 = Date.now();
  const left = () => BUDGET_MS - (Date.now() - t0);
  const s = (await STATE().get()).data();
  if (!s || s.status !== "running") return progressOf(s);
  const keep = new Set((await adminUids()).map((a) => a.uid));
  keep.add(actor.uid);
  let phase: Phase = s.phase;
  const deleted = { ...s.deleted };
  const errors: string[] = [...(s.errors || [])];
  const save = (extra: Record<string, unknown> = {}) => STATE().update({ phase, deleted, errors: errors.slice(-30), updatedAt: FieldValue.serverTimestamp(), ...extra });

  // 1. Authentication: todas las cuentas menos las de admin.
  if (phase === "auth") {
    let token: string | undefined;
    do {
      const page = await adminAuth.listUsers(1000, token);
      const uids = page.users.map((u) => u.uid).filter((u) => !keep.has(u));
      if (uids.length) {
        const r = await adminAuth.deleteUsers(uids);
        deleted.authUsers += r.successCount;
        r.errors.slice(0, 5).forEach((e) => errors.push(`Auth: ${e.error.message}`));
      }
      token = page.pageToken;
    } while (token && left() > 0);
    if (!token) phase = "firestore";
    await save();
  }

  // 2. Firestore: cada colección raíz con todo lo que cuelga de ella.
  if (phase === "firestore" && left() > 0) {
    const cols = (await db.listCollections()).filter((c) => c.id !== RESET_COLLECTION);
    for (const c of cols) {
      if (left() <= 0) break;
      try {
        if (c.id === "users") {
          const docs = await c.listDocuments();
          for (const d of docs) {
            if (left() <= 0) break;
            if (keep.has(d.id)) { for (const sub of await d.listCollections()) await db.recursiveDelete(sub); }
            else await db.recursiveDelete(d);
          }
          if (left() > 0) deleted.collections++;
        } else {
          await db.recursiveDelete(c);
          deleted.collections++;
        }
      } catch (e) { errors.push(`Firestore ${c.id}: ${(e as Error).message}`); }
      await save();
    }
    const rest = (await db.listCollections()).filter((c) => c.id !== RESET_COLLECTION && c.id !== "users");
    const users = await db.collection("users").listDocuments();
    if (!rest.length && users.every((u) => keep.has(u.id))) phase = "storage";
    await save();
  }

  // 3. Storage: todos los archivos del bucket.
  if (phase === "storage" && left() > 0) {
    try {
      for (;;) {
        if (left() <= 0) break;
        const [files] = await bucket().getFiles({ maxResults: 500, autoPaginate: false });
        if (!files.length) { phase = "done"; break; }
        const res = await Promise.allSettled(files.map((f) => f.delete({ ignoreNotFound: true })));
        deleted.storageFiles += res.filter((r) => r.status === "fulfilled").length;
        const bad = res.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        if (bad.length) { errors.push(`Storage: ${bad.length} archivos no se pudieron borrar (${String(bad[0].reason).slice(0, 120)})`); if (bad.length === files.length) { phase = "done"; break; } }
        await save();
      }
    } catch (e) { errors.push(`Storage: ${(e as Error).message}`); phase = "done"; }
    await save();
  }

  if (phase === "done") {
    await save({ status: "done", finishedAt: Date.now() });
    const summary = `${deleted.authUsers} cuentas, ${deleted.collections} colecciones y ${deleted.storageFiles} archivos borrados${errors.length ? ` · ${errors.length} avisos` : ""}.`;
    await log("finished", actor, summary);
    await alertAdmins("Filma se ha restablecido", `El restablecimiento iniciado por ${s.startedByName || actor.name} ha terminado: ${summary}`);
    // El aviso deja su rastro en emailLog: también fuera.
    await db.recursiveDelete(db.collection("emailLog")).catch(() => {});
  }
  return progressOf((await STATE().get()).data());
}

export async function resetState(): Promise<ResetProgress & { scan?: ResetScan; armedByName?: string; codeExpiresAt?: number }> {
  const s = (await STATE().get()).data();
  return { ...progressOf(s), scan: s?.status === "armed" ? s.scan : undefined, armedByName: s?.armedByName, codeExpiresAt: s?.status === "armed" ? s.codeExpiresAt : undefined };
}

/** Deja el estado en reposo (cancelar un código pedido o cerrar un borrado terminado). */
export async function disarmReset(actor: { uid: string; name: string }) {
  const s = (await STATE().get()).data();
  if (s?.status === "running") throw new Error("No se puede cancelar un borrado en curso");
  if (s?.status === "armed") await log("cancelled", actor, "Código anulado");
  await STATE().set({ status: "idle", updatedAt: FieldValue.serverTimestamp() });
}

function progressOf(s: Record<string, unknown> | undefined): ResetProgress {
  return {
    status: (s?.status as ResetProgress["status"]) || "idle",
    phase: (s?.phase as Phase) || "auth",
    deleted: (s?.deleted as ResetProgress["deleted"]) || { authUsers: 0, collections: 0, storageFiles: 0 },
    startedAt: s?.startedAt as number | undefined, finishedAt: s?.finishedAt as number | undefined,
    startedByName: s?.startedByName as string | undefined, errors: (s?.errors as string[]) || [],
  };
}

async function log(action: string, actor: { uid: string; name: string }, details: string) {
  await db.collection(`${RESET_COLLECTION}`).doc("state").collection("log").add({
    action, details, uid: actor.uid, name: actor.name, projectId: firebaseProjectId(), at: Timestamp.now(),
  }).catch((e) => console.error("[factory-reset] log", e));
}

async function alertAdmins(subject: string, text: string, skip?: string) {
  try {
    const to = (await adminUids()).map((a) => a.email).filter((e) => e && e !== skip);
    if (!to.length) return;
    await sendEmail({ to, subject, html: `<p>${text}</p>`, tags: [{ name: "type", value: "factory-reset" }] });
  } catch (e) { console.error("[factory-reset] aviso", e); }
}
