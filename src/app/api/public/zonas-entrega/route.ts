import { ContractError, exact } from "@/lib/contractV2";
import { contractHeaders as headers, contractJson } from "@/lib/contractV2Http";
import { DeliveryUnavailable, isPostalCode, normalizeLocality } from "@/lib/deliveryZones";
import { listDeliveryZones, requireActiveDelivery } from "@/lib/deliveryZonesServer";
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
    const { localidad, codigoPostal } = exact(await contractJson(req), ["localidad", "codigoPostal"]);
    if (typeof localidad !== "string" || !localidad || normalizeLocality(localidad) !== localidad ||
        !isPostalCode(codigoPostal)) throw new ContractError();
    await requireActiveDelivery(admin.firestore(), { localidad, codigoPostal });
    return Response.json({ activa: true }, { headers });
  } catch (error) { return failure(error); }
}
