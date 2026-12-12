// ─── Framework ────────────────────────────────────────────────────────────────
import type { Metadata, Viewport } from "next";
import { inter } from "@/lib/fonts";

// ─── Internal ────────────────────────────────────────────────────────────────
import ClientLayout from "./layout-client";
import "./globals.css";

const SITE_URL = (process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://filmaworkspace.com").replace(/\/$/, "");
const SHARE_TITLE = "Filma Workspace";
const SHARE_DESCRIPTION = "Toda la producción, en un solo lugar.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SHARE_TITLE,
  description: SHARE_DESCRIPTION,
  // Tarjeta al compartir cualquier enlace de Filma en redes y mensajería
  openGraph: {
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    siteName: SHARE_TITLE,
    type: "website",
    locale: "es_ES",
    images: [{ url: "/landing/og.png", width: 1200, height: 630, alt: SHARE_TITLE }],
  },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION, images: ["/landing/og.png"] },
  applicationName: "Filma",
  appleWebApp: { capable: true, title: "Filma", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body
        suppressHydrationWarning
        className={`${inter.variable} font-sans antialiased`}
      >
        <a href="#contenido" className="skip-link">Saltar al contenido</a>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}