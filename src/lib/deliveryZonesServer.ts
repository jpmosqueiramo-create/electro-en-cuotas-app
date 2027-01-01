import { createHash } from "node:crypto";
import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { compareDestinations, DeliveryUnavailable, isPostalCode, normalizeLocality,
  type DeliveryDestination, type DeliveryZone } from "./deliveryZones";

const collection = "zonas_entrega";

// Un único documento por par, incluso ante dos altas simultáneas.
function zoneId({ localidad, codigoPostal }: DeliveryDestination) {
  const key = localidad.toLocaleLowerCase("es-AR").replaceAll(" ", "");
  return codigoPostal + "_" + createHash("sha256").update(key).digest("hex");
}

function readZone(doc: DocumentSnapshot): DeliveryZone | null {
  const data = doc.data();
  if (!data || !isPostalCode(data.codigoPostal) || !data.localidad ||
      normalizeLocality(data.localidad) !== data.localidad || typeof data.activa !== "boolean") return null;
  const zone = { localidad: data.localidad, codigoPostal: data.codigoPostal, activa: data.activa };
  return zoneId(zone) === doc.id ? zone : null;
}

export async function listDeliveryZones(db: Firestore, codigoPostal?: string) {
  const zones = db.collection(collection);
  const snapshot = await (codigoPostal === undefined ? zones : zones.where("codigoPostal", "==", codigoPostal)).get();
  return snapshot.docs.map(readZone).filter((zone): zone is DeliveryZone =>
    zone !== null && (codigoPostal === undefined || zone.activa)).sort(compareDestinations);
}

export class ZoneConflict extends Error {}

export async function saveDeliveryZone(db: Firestore, destination: DeliveryDestination, activa?: boolean) {
  const ref = db.collection(collection).doc(zoneId(destination));
  return db.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (activa === undefined) {
      if (current.exists) throw new ZoneConflict("Esa localidad ya está cargada con ese código postal.");
      const zone = { ...destination, activa: false };
      tx.create(ref, zone);
      return zone;
    }
    const zone = readZone(current);
    if (!zone) throw new ZoneConflict("No se encontró la zona. Actualizá la lista.");
    if (zone.activa !== activa) tx.update(ref, { activa });
    return { ...zone, activa };
  });
}

export async function requireActiveDelivery(db: Firestore, destination: DeliveryDestination, tx?: Transaction) {
  const ref = db.collection(collection).doc(zoneId(destination));
  const zone = readZone(await (tx ? tx.get(ref) : ref.get()));
  if (!zone?.activa || zone.codigoPostal !== destination.codigoPostal || zone.localidad !== destination.localidad) {
    throw new DeliveryUnavailable();
  }
}
