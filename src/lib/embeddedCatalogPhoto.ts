export const catalogPhotoSize = 600;

// El editor puede guardar la foto principal como Data URL si falla la subida.
// Solo aceptamos imágenes rasterizadas, nunca SVG, HTML ni ubicaciones remotas.
export function embeddedCatalogPhoto(source?: string): string | null {
  if (!source || source.length > 1_048_576) return null;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source.trim());
  if (!match) return null;
  const [, format, data] = match;
  if (data.length < 32 || data.length % 4 !== 0) return null;
  if (format === "jpeg" && data.startsWith("/9j/")) return data;
  if (format === "png" && data.startsWith("iVBORw0KGgo")) return data;
  if (format === "webp" && data.startsWith("UklGR")) return data;
  return null;
}
