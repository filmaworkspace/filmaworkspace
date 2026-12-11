// Recursos comunes de los PDF de Slate.

/** Rasteriza un SVG (el logo) a PNG: jsPDF no dibuja SVG. */
export async function logoPng(src: string, w: number, h: number): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = w * 3; c.height = h * 3;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } catch { return null; }
}
