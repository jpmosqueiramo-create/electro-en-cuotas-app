export type DeliveryDestination = { localidad: string; codigoPostal: string };
export type GetnetSelection = { id: string; name: string; visaPayment: number; visaCfteaBps: number };
export type DeliveryZone = DeliveryDestination & { activa: boolean };

export const noDeliveryMessage = "Por el momento, no hacemos entregas en esa zona. Revisá tu código postal.";
export class DeliveryUnavailable extends Error {
  constructor() { super(noDeliveryMessage); }
}

export function isPostalCode(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{4}$/.test(value);
}

export function normalizeLocality(value: unknown): string {
  if (typeof value !== "string") return "";
  const name = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  return name.length <= 150 && /\p{L}/u.test(name) && !/[\p{Cc}\p{Cf}<>]/u.test(name) ? name : "";
}

export function compareDestinations(a: DeliveryDestination, b: DeliveryDestination) {
  return a.localidad.localeCompare(b.localidad, "es-AR") || a.codigoPostal.localeCompare(b.codigoPostal);
}
