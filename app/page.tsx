import type { Metadata } from "next";
import Landing from "@/components/landing/Landing";

// Al compartir el enlace se ve el título y el lema; la tarjeta para redes
// (imagen, título y descripción) se define en app/layout.tsx.
export const metadata: Metadata = {
  title: "Filma Workspace",
  description: "Toda la producción, en un solo lugar.",
};

export default function Home() {
  return <Landing />;
}
