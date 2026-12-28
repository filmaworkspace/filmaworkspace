import localFont from "next/font/local";

// Instancia única compartida por todos los componentes.
// layout.tsx la usa como variable CSS (--font-inter); el resto puede
// usar inter.className o simplemente la clase Tailwind `font-sans`.
//
// Inter va dentro del proyecto (fuente variable, alfabeto latino, licencia
// SIL OFL en lib/fonts-files) para no depender de Google Fonts al compilar:
// una respuesta rara de Google rompía el build de Vercel.
export const inter = localFont({
  src: [{ path: "./fonts-files/inter-latin-wght-normal.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-inter",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
});
