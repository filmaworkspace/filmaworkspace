"use client";

// ─── Framework ────────────────────────────────────────────────────────────────
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

// ─── Firebase ────────────────────────────────────────────────────────────────
import { auth, db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { homePathFor } from "@/lib/homePath";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
} from "firebase/auth";

// ─── Icons ───────────────────────────────────────────────────────────────────
import { ArrowRight, Eye, EyeOff } from "lucide-react";

// ─── Internal ────────────────────────────────────────────────────────────────
import AuthShell, { AuthError, Spinner, authStyles as ui } from "@/components/AuthShell";

// ─────────────────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedEmail = localStorage.getItem("rememberedEmail");
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Set persistence explicitly on every login (never rely on whatever mode a
      // previous tab/session left behind) — local (survives closing the browser,
      // backed by a Firebase-managed refresh token, never the raw password) when
      // "Recordarme" is checked, session-only otherwise. Done BEFORE signIn and
      // not awaited together with router.push, to avoid the race condition where
      // a transient null auth state redirects the user back to login.
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);

      const cred = await signInWithEmailAndPassword(auth, email, password);

      if (rememberMe) {
        localStorage.setItem("rememberedEmail", email);
      } else {
        localStorage.removeItem("rememberedEmail");
      }

      // Directo a su página (admin, productora, usuario o móvil): nada de
      // pasar por /dashboard y redirigir después.
      const profile = await getDoc(doc(db, "users", cred.user.uid)).then((d) => d.data() || {}).catch(() => ({} as Record<string, unknown>));
      let path = homePathFor({ role: profile.role as string, companyId: profile.companyId as string }, { mobile: window.innerWidth < 768 });
      // Con Slate y sin ningún proyecto (ni invitación pendiente), su casa es Slate.
      if (path === "/dashboard" && (profile.budgetingAccess || profile.slateGuest)) {
        const hasProject = await getDocs(query(collection(db, `userProjects/${cred.user.uid}/projects`), limit(1))).then((s) => !s.empty).catch(() => true);
        const hasInvite = hasProject ? true : await getDocs(query(collection(db, "invitations"), where("invitedEmail", "==", cred.user.email), where("status", "==", "pending"), limit(1))).then((s) => !s.empty).catch(() => false);
        if (!hasProject && !hasInvite) path = "/slate";
      }
      // Vuelta a donde venía (p.ej. el enlace de una invitación de Slate). Solo rutas internas.
      const next = new URLSearchParams(window.location.search).get("next");
      if (next && /^\/(?!\/)/.test(next)) path = next;
      router.replace(path);
    } catch (err: any) {
      const errorMessages: Record<string, string> = {
        "auth/invalid-email": "Email no válido",
        "auth/user-disabled": "Cuenta deshabilitada",
        "auth/user-not-found": "No existe una cuenta con este email",
        "auth/wrong-password": "Contraseña incorrecta",
        "auth/invalid-credential": "Credenciales incorrectas",
        "auth/too-many-requests": "Demasiados intentos. Inténtalo más tarde",
      };
      setError(errorMessages[err.code] || "Error al iniciar sesión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className={ui.title}>Inicia sesión</h1>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        {/* Email */}
        <div>
          <label htmlFor="email" className={ui.label}>Email</label>
          <div className="relative">
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@productora.com"
              disabled={loading}
              autoComplete="email"
              className={ui.input}
            />
          </div>
        </div>

        {/* Contraseña */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">Contraseña</label>
            <Link href="/forgot-password" className="text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline">
              ¿La has olvidado?
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={loading}
              autoComplete="current-password"
              className={ui.inputWithButton}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              disabled={loading}
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              className={ui.iconButton}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {error && <AuthError>{error}</AuthError>}
        </div>

        {/* Recordarme */}
        <label className="flex cursor-pointer select-none items-center gap-2.5">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            disabled={loading}
            className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-slate-900"
          />
          <span className="text-sm text-slate-600">Mantener la sesión iniciada</span>
        </label>

        <button type="submit" disabled={loading} className={ui.primaryButton}>
          {loading ? (
            <><Spinner /> Accediendo…</>
          ) : (
            <>Iniciar sesión <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></>
          )}
        </button>
      </form>

      <p className={ui.footer}>
        ¿No tienes cuenta?{" "}
        <Link href="/register" className={ui.link}>Crear cuenta</Link>
      </p>
    </AuthShell>
  );
}
