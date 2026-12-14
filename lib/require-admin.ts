import { NextRequest, NextResponse } from "next/server";
import { adminAuth, db } from "@/lib/firebase-admin";
import { adminLevelOf, atLeast, can, minLevelFor, type AdminCapability, type AdminLevel } from "@/lib/admin/levels";

export type AdminCheckResult =
  | { ok: true; uid: string; level: AdminLevel; name: string }
  | { ok: false; response: NextResponse };

/**
 * Verifies the Firebase ID token sent in the Authorization: Bearer header
 * and confirms the caller's Firestore user doc has role "admin".
 * Use at the top of any API route that only admins should be able to call.
 *
 * Niveles (lib/admin/levels): por defecto hace falta "operations", porque casi
 * todas las rutas de admin cambian datos. Las que solo leen (estado, "Ver
 * como", simulaciones) piden `minLevel: "support"`. Con `capability` se exige
 * el nivel de esa capacidad.
 */
export async function requireAdmin(
  req: NextRequest,
  opts: { recentAuthMinutes?: number; minLevel?: AdminLevel; capability?: AdminCapability } = {},
): Promise<AdminCheckResult> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer (.+)$/);
  if (!match) {
    return { ok: false, response: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    const userDoc = await db.collection("users").doc(decoded.uid).get();
    const data = userDoc.data();
    const level = adminLevelOf(data);
    if (!level || decoded.impersonatedBy) {
      return { ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
    }
    const min = opts.capability ? minLevelFor(opts.capability) : opts.minLevel || "operations";
    if (!atLeast(level, min) || (opts.capability && !can(level, opts.capability))) {
      return { ok: false, response: NextResponse.json({ error: "Tu nivel de admin no permite esta acción", code: "level" }, { status: 403 }) };
    }
    // Acciones delicadas: hay que haber confirmado la contraseña hace poco.
    if (opts.recentAuthMinutes && decoded.auth_time * 1000 < Date.now() - opts.recentAuthMinutes * 60_000) {
      return { ok: false, response: NextResponse.json({ error: "Confirma tu contraseña para continuar", code: "reauth" }, { status: 401 }) };
    }
    return { ok: true, uid: decoded.uid, level, name: data?.name || data?.email || "Admin" };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Token inválido" }, { status: 401 }) };
  }
}

/**
 * Like requireAdmin, but also lets support agents through (role "support_agent").
 * Use for support-desk actions (closing/archiving chats, etc.).
 */
export async function requireSupportStaff(req: NextRequest): Promise<AdminCheckResult> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer (.+)$/);
  if (!match) {
    return { ok: false, response: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    const userDoc = await db.collection("users").doc(decoded.uid).get();
    const data = userDoc.data();
    const role = data?.role;
    if (role !== "admin" && role !== "support_agent") {
      return { ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
    }
    return { ok: true, uid: decoded.uid, level: adminLevelOf(data) || "support", name: data?.name || data?.email || "Soporte" };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Token inválido" }, { status: 401 }) };
  }
}

/**
 * Facturación de Filma: admins (nivel operaciones o más) y agentes de soporte
 * de Ventas (supportSpecialty "sales" o "both").
 */
export async function requireBillingStaff(req: NextRequest): Promise<AdminCheckResult> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer (.+)$/);
  if (!match) {
    return { ok: false, response: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    if (decoded.impersonatedBy) {
      return { ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
    }
    const data = (await db.collection("users").doc(decoded.uid).get()).data();
    if (data?.role === "support_agent" && (data.supportSpecialty === "sales" || data.supportSpecialty === "both")) {
      return { ok: true, uid: decoded.uid, level: "support", name: data.name || data.email || "Ventas" };
    }
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Token inválido" }, { status: 401 }) };
  }
  return requireAdmin(req);
}
