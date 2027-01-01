import type { DeliveryDestination } from "./deliveryZones";

export const correoCPA = "https://www.correoargentino.com.ar/formularios/cpa";

// Identificadores del selector de provincias del formulario oficial de CPA.
export const provinciasCorreo: Record<string, string> = {
  B: "Buenos Aires", C: "Ciudad Autónoma de Buenos Aires", K: "Catamarca",
  H: "Chaco", U: "Chubut", X: "Córdoba", W: "Corrientes", E: "Entre Ríos",
  P: "Formosa", Y: "Jujuy", L: "La Pampa", F: "La Rioja", M: "Mendoza",
  N: "Misiones", Q: "Neuquén", R: "Río Negro", A: "Salta", J: "San Juan",
  D: "San Luis", Z: "Santa Cruz", S: "Santa Fe", G: "Santiago del Estero",
  V: "Tierra del Fuego", T: "Tucumán",
};

export type PostalMatch = DeliveryDestination & { partido: string };
export type PostalResults = { coincidencias: PostalMatch[]; hayMas: boolean };

export function postalSearchKey(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}
