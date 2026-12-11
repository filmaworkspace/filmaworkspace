// Cliente de las rutas de miembros e invitaciones de Slate.
import { auth } from "@/lib/firebase";

async function call(url: string, body?: unknown, method = "POST") {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(url, {
    method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Algo ha fallado");
  return data;
}

export const inviteToProject = (draftId: string, email: string) => call("/api/slate/invite", { draftId, email });
export const removeFromProject = (draftId: string, uid: string) => call("/api/slate/members", { draftId, uid });
export const respondInvite = (id: string, action: "accept" | "decline") => call(`/api/slate/invite/${id}`, { action }) as Promise<{ draftId?: string }>;
export const inviteInfo = async (id: string) => {
  const r = await fetch(`/api/slate/invite/${id}`);
  if (!r.ok) throw new Error("No encontrada");
  return r.json() as Promise<{ projectName: string; projectMeta: string; posterUrl: string | null; invitedByName: string; email: string; status: string; draftId: string | null }>;
};

/** Publica la hoja de rodaje de un día y la envía por email a cada persona. */
export const sendCallSheet = (body: { draftId: string; dayId: string; sheet: unknown; recipients: unknown[]; message: string }) =>
  call("/api/slate/callsheet", body) as Promise<{ ok: boolean; token: string; sent: number }>;
