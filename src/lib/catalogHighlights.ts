export const catalogHighlights = [
  { key: "destacado", label: "Destacados" },
  { key: "oportunidad", label: "Oportunidades" },
] as const;

// Optional editorial flags on productos and its catalogo_publico projection.
// Older references omit them and belong only to the general catalog.
export type CatalogHighlights = Partial<Record<typeof catalogHighlights[number]["key"], boolean>>;

export function readCatalogHighlights(raw: Readonly<Record<string, unknown>>): CatalogHighlights {
  return {
    ...(raw.destacado === true ? { destacado: true } : {}),
    ...(raw.oportunidad === true ? { oportunidad: true } : {}),
  };
}
