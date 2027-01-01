import { postalSearchKey, type PostalMatch, type PostalResults } from "./correoArgentino";
import { isPostalCode, normalizeLocality } from "./deliveryZones";

const endpoint = "https://www.correoargentino.com.ar/sites/all/modules/custom/ca_forms/api/wsFacade.php";
type Entry = PostalMatch & { key: string };

// El selector de Correo entrega una provincia por consulta. Compartimos la lectura
// entre búsquedas y descartamos errores, sin importar localidades a Firestore.
const cache = new Map<string, { expires: number; pending: Promise<Entry[]> }>();

function displayName(value: string) {
  return value.toLowerCase().replace(/(^|[\s-])\p{L}/gu, part => part.toUpperCase());
}

async function readProvince(provincia: string) {
  const response = await fetch(endpoint, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ action: "localidades", provincia, localidad: "none", calle: "", altura: "", departamento: "" }),
  });
  if (!response.ok) throw Error("POSTAL_SOURCE_UNAVAILABLE");
  // La respuesta puede incluir una marca de orden de bytes y no declara application/json.
  const data: unknown = JSON.parse((await response.text()).trim());
  if (!Array.isArray(data)) throw Error("INVALID_POSTAL_RESPONSE");
  const entries = new Map<string, Entry>();
  for (const row of data) {
    const nombre = normalizeLocality(row?.nombre);
    if (!nombre || !isPostalCode(row?.cp) || row.cp === "0000") continue;
    const key = postalSearchKey(nombre);
    const partido = displayName(normalizeLocality(row.partido) || normalizeLocality(row.municipio));
    const codigoPostal = row.cp;
    entries.set(JSON.stringify([key, partido, codigoPostal]), {
      key, partido, codigoPostal, localidad: displayName(nombre),
    });
  }
  if (!entries.size) throw Error("EMPTY_POSTAL_RESPONSE");
  return [...entries.values()];
}

async function provinceEntries(provincia: string) {
  const existing = cache.get(provincia);
  if (existing && existing.expires > Date.now()) return existing.pending;
  const pending = readProvince(provincia);
  cache.set(provincia, { expires: Date.now() + 60 * 60 * 1000, pending });
  try {
    return await pending;
  } catch (error) {
    cache.delete(provincia);
    throw error;
  }
}

export async function findPostalCodes(provincia: string, query: string): Promise<PostalResults> {
  const key = postalSearchKey(query);
  const rank = (entry: Entry) => entry.key === key ? 0 : entry.key.startsWith(key) ? 1 : 2;
  const matches = (await provinceEntries(provincia)).filter(entry => entry.key.includes(key))
    .sort((a, b) => rank(a) - rank(b) || a.localidad.localeCompare(b.localidad, "es-AR")
      || a.partido.localeCompare(b.partido, "es-AR") || a.codigoPostal.localeCompare(b.codigoPostal));
  const limit = 10;
  return {
    coincidencias: matches.slice(0, limit).map(({ localidad, partido, codigoPostal }) => ({ localidad, partido, codigoPostal })),
    hayMas: matches.length > limit,
  };
}
