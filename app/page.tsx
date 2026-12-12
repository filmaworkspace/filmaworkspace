import type { Metadata } from "next";
import Landing from "@/components/landing/Landing";

const TITLE = "Filma · Toda la producción, en un solo lugar";
const DESCRIPTION = "Contabilidad, equipo y plan de rodaje para producciones audiovisuales. Del primer plan de rodaje al último día de cierre.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: "website", locale: "es_ES", images: [{ url: "/landing/og.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/landing/og.png"] },
};

export default function Home() {
  return <Landing />;
}
