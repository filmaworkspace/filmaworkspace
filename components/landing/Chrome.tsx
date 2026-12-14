import Link from "next/link";

// Barra superior y pie compartidos por la portada y la página de contacto.
export function LandingNav() {
  return (
    <div className="nav">
      <div className="navin">
        <Link href="/" aria-label="Filma, inicio"><img src="/logodark.svg" alt="Filma" /></Link>
        <div style={{ display: "flex", gap: 4 }}>
          <Link className="btn ghost" href="/login">Iniciar sesión</Link>
          <Link className="btn dark" href="/register">Crear cuenta</Link>
        </div>
      </div>
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="wrap foot">
      <img src="/logodark.svg" alt="Filma" />
      <span>© {new Date().getFullYear()} Filma Workspace</span>
      <span className="links"><Link href="/login">Iniciar sesión</Link><Link href="/contacto">Contacto</Link></span>
    </footer>
  );
}
