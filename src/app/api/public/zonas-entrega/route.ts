import { ContractError, exact } from "@/lib/contractV2";
import { contractHeaders as headers, contractJson } from "@/lib/contractV2Http";
import { DeliveryUnavailable, isPostalCode, normalizeLocality } from "@/lib/deliveryZones";
import { listDeliveryZones, requireActiveDelivery } from "@/lib/deliveryZonesServer";
import { isPublicReferenceId } from "@/lib/publicCatalogContract";
import { readPublicCatalogReference } from "@/lib/publicCatalogReader";
import { getnetRequest } from "@/lib/storePrices";
import { admin } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

function failure(error: unknown) {
  if (error instanceof ContractError) return Response.json({ error: "Destino inválido." }, { status: 400, headers });
  if (error instanceof DeliveryUnavailable) return Response.json({ error: error.message }, { status: 409, headers });
  return Response.json({ error: "No pudimos verificar la cobertura." }, { status: 503, headers });
}

export async function GET(req: Request) {
  try {
    const cp = new URL(req.url).searchParams.get("cp");
    if (!isPostalCode(cp)) throw new ContractError();
    const zones = await listDeliveryZones(admin.firestore(), cp);
    return Response.json({ localidades: zones.map(zone => zone.localidad) }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const input = await contractJson(req);
    const withGetnet = !!input && typeof input === "object" && Object.hasOwn(input, "getnet");
    const { localidad, codigoPostal, getnet } = exact(input,
      withGetnet ? ["localidad", "codigoPostal", "getnet"] : ["localidad", "codigoPostal"]);
    if (typeof localidad !== "string" || !localidad || normalizeLocality(localidad) !== localidad ||
        !isPostalCode(codigoPostal)) throw new ContractError();
    const db = admin.firestore();
    let whatsapp: string | undefined;
    if (withGetnet) {
      const expected = exact(getnet, ["id", "name", "visaPayment", "visaCfteaBps"]);
      if (!isPublicReferenceId(expected.id)) throw new ContractError();
      const product = await readPublicCatalogReference(db, expected.id);
      const prices = product?.storePrices;
      if (!product || !prices || product.nombre !== expected.name ||
          prices.visaPayment !== expected.visaPayment || prices.visaCfteaBps !== expected.visaCfteaBps) {
        return Response.json({ code: "PRODUCT_CHANGED" }, { status: 409, headers });
      }
      const url = new URL(getnetRequest(product.referenciaId, product.nombre, prices));
      url.searchParams.set("text", url.searchParams.get("text") + "\nLocalidad de entrega: " + localidad + " (CP " + codigoPostal + ")");
      whatsapp = url.href;
    }
    await requireActiveDelivery(db, { localidad, codigoPostal });
    return Response.json({ activa: true, whatsapp }, { headers });
  } catch (error) { return failure(error); }
}
