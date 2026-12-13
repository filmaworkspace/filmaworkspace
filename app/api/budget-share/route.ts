// ─── Presupuesto compartido (público, solo lectura) ─────────────────────────
// Valida el enlace (existe, no revocado, no caducado) y devuelve la vista ya
// calculada. Quien lo abre nunca toca la base de datos directamente.
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase-admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { buildLiveShareView, buildVersionShareView } from "@/lib/slate/budgetShare";
import type { BudgetingAccount, BudgetingDetailLine, BudgetingDraft, BudgetingSnapshot, BudgetingSubchapter } from "@/lib/budgeting";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: HEADERS });

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!(await rateLimit(`budget-share:${ip}`, 120, 10 * 60 * 1000))) return fail("Demasiados intentos. Espera unos minutos.", 429);
  const body = await req.json().catch(() => ({}));
  const token = String(body.token || "");
  if (token.length < 20) return fail("Enlace no válido", 404);

  const ref = db.collection("budgetShares").doc(sha(token));
  const snap = await ref.get();
  if (!snap.exists) return fail("Este enlace no existe", 404);
  const link = snap.data()!;
  if (link.revoked) return fail("Este enlace se ha desactivado", 410);
  if (link.expiresAt && link.expiresAt.toMillis() < Date.now()) return fail("Este enlace ha caducado", 410);

  const draftSnap = await db.doc(`budgetingDrafts/${link.draftId}`).get();
  if (!draftSnap.exists) return fail("Este presupuesto ya no existe", 410);
  const draft = { id: draftSnap.id, ...draftSnap.data() } as BudgetingDraft;
  const head = { showDetail: !!link.showDetail, label: link.label || "", createdByName: link.createdByName || "" };

  let view;
  if (link.mode === "version") {
    const v = await db.doc(`budgetingDrafts/${link.draftId}/snapshots/${link.versionId}`).get();
    if (!v.exists) return fail("La versión compartida ya no existe", 410);
    view = buildVersionShareView(draft, { id: v.id, ...v.data() } as BudgetingSnapshot, head);
  } else {
    const base = `budgetingDrafts/${link.draftId}/accounts`;
    const chapters = (await db.collection(base).get()).docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingAccount));
    const subsByChapter: Record<string, BudgetingSubchapter[]> = {};
    const linesBySub: Record<string, BudgetingDetailLine[]> = {};
    await Promise.all(chapters.map(async (c) => {
      const subs = (await db.collection(`${base}/${c.id}/subchapters`).get()).docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingSubchapter));
      subsByChapter[c.id] = subs;
      await Promise.all(subs.map(async (s) => {
        linesBySub[s.id] = (await db.collection(`${base}/${c.id}/subchapters/${s.id}/detailLines`).get()).docs.map((d) => ({ id: d.id, ...d.data() } as BudgetingDetailLine));
      }));
    }));
    view = buildLiveShareView(draft, chapters, subsByChapter, linesBySub, head);
  }

  await ref.update({ opens: FieldValue.increment(1), lastAccessAt: FieldValue.serverTimestamp() }).catch(() => {});
  return NextResponse.json(view, { headers: HEADERS });
}
