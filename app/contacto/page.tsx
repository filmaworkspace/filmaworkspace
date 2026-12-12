import type { Metadata } from "next";
import ContactPage from "@/components/landing/ContactPage";

export const metadata: Metadata = {
  title: "Contacto · Filma",
  description: "Pide una demo de Filma: contabilidad, equipo y plan de rodaje para producciones audiovisuales.",
};

export default function Contacto() {
  return <ContactPage />;
}
