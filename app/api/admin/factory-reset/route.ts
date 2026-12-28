import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { rateLimit } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/server/securityLog";
import {
  armReset, confirmPhrase, continueReset, disarmReset, firebaseProjectId, resetEnabled, resetState, scanReset, startReset,
} from "@/lib/server/factoryReset";

// Restablecer la app (borrado total). Ver lib/server/factoryReset.ts.
// POST { action: "status" | "scan" | "arm" | "start" | "continue" | "cancel", code?, phrase? }

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "status");

  // Iniciar exige contraseña de hace menos de 5 minutos; el resto, superadmin.
  const admin = await requireAdmin(req, action === "start" ? { minLevel: "superadmin", recentAuthMinutes: 5 } : { minLevel: "superadmin" });
  if (!admin.ok) return admin.response;
  const actor = { uid: admin.uid, name: admin.name };

  const enabled = resetEnabled();
  if (action === "status") {
    return NextResponse.json({ enabled, projectId: firebaseProjectId(), phrase: confirmPhrase(), state: await resetState() });
  }
  if (!enabled && action !== "cancel") {
    return NextResponse.json({ error: "El restablecimiento está desactivado. Añade ALLOW_FACTORY_RESET=1 en Vercel para activarlo." }, { status: 403 });
  }

  try {
    switch (action) {
      case "scan":
        return NextResponse.json({ scan: await scanReset() });
      case "arm": {
        if (!(await rateLimit(`factory-reset:${admin.uid}`, 3, 60 * 60 * 1000))) {
          return NextResponse.json({ error: "Has pedido demasiados códigos. Espera una hora." }, { status: 429 });
        }
        const scan = await scanReset();
        const r = await armReset(actor, scan);
        await logSecurityEvent("factory_reset_armed", { req, target: firebaseProjectId(), details: `${actor.name} pidió el código de borrado total` }).catch(() => {});
        return NextResponse.json({ ...r, scan });
      }
      case "start":
        await startReset(actor, String(body.code || ""), String(body.phrase || ""));
        return NextResponse.json({ state: await resetState() });
      case "continue":
        return NextResponse.json({ state: await continueReset(actor) });
      case "cancel":
        await disarmReset(actor);
        return NextResponse.json({ state: await resetState() });
      default:
        return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Error" }, { status: 400 });
  }
}
