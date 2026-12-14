import { doc, getDoc, type Firestore } from "firebase/firestore";

// ─────────────────────────────────────────────────────────────────────────────
// Flags de función: generaliza lo que `budgetingAccess` en `users/{uid}` ya
// hacía de forma binaria y de un solo uso (ver contexts/UserContext.tsx) a un
// mecanismo reutilizable para la próxima función nueva — activarla para un
// grupo reducido de usuarios antes de abrirla a todos, sin tocar código.
// Se guardan todos juntos en un único doc (`meta/featureFlags`) porque nunca
// van a ser muchos ni van a cambiar a la vez que otra cosa.
// ─────────────────────────────────────────────────────────────────────────────

export interface FeatureFlag {
  id: string;
  label: string;
  description: string;
  enabledGlobally: boolean;
  /** uids de usuarios concretos para los que está activo, aunque `enabledGlobally` sea false. */
  enabledUserIds: string[];
  /** Proyectos en los que está activo para todos sus miembros. */
  enabledProjectIds?: string[];
  /** Cuentas (productoras) en cuyos proyectos y usuarios está activo. */
  enabledProducerIds?: string[];
}

export type FeatureFlags = Record<string, FeatureFlag>;

export async function fetchFeatureFlags(db: Firestore): Promise<FeatureFlags> {
  try {
    const snap = await getDoc(doc(db, "meta", "featureFlags"));
    return snap.exists() ? (snap.data() as FeatureFlags) : {};
  } catch {
    return {};
  }
}

/**
 * Resuelve si un flag está activo: global, para el usuario, para el proyecto
 * en el que está o para la cuenta (productora) del usuario o del proyecto.
 */
export function isFeatureEnabled(
  flags: FeatureFlags, flagId: string, uid?: string | null,
  ctx: { projectId?: string | null; producerIds?: (string | null | undefined)[] } = {},
): boolean {
  const flag = flags[flagId];
  if (!flag) return false;
  if (flag.enabledGlobally) return true;
  if (uid && (flag.enabledUserIds || []).includes(uid)) return true;
  if (ctx.projectId && (flag.enabledProjectIds || []).includes(ctx.projectId)) return true;
  return (ctx.producerIds || []).some((p) => !!p && (flag.enabledProducerIds || []).includes(p));
}
