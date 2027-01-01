import { verifyAdminAuth } from "@/lib/adminAuth";
import { ContractError, exact } from "@/lib/contractV2";
import { contractHeaders as headers, contractJson } from "@/lib/contractV2Http";
import { isPostalCode, normalizeLocality } from "@/lib/deliveryZones";
import { listDeliveryZones, saveDeliveryZone, ZoneConflict } from "@/lib/deliveryZonesServer";
import { admin } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  try {
    return Response.json({ zonas: await listDeliveryZones(admin.firestore()) }, { headers });
  } catch {
    return Response.json({ error: "No pudimos cargar las zonas de entrega." }, { status: 503, headers });
  }
}

async function save(req: Request, creating: boolean) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  try {
    const fields = ["localidad", "codigoPostal"];
    if (!creating) fields.push("activa");
    const body = exact(await contractJson(req), fields);
    const localidad = normalizeLocality(body.localidad);
    const codigoPostal = body.codigoPostal;
    if (!localidad || !isPostalCode(codigoPostal) || (!creating && typeof body.activa !== "boolean")) {
      throw new ContractError();
    }
    const zona = await saveDeliveryZone(admin.firestore(), { localidad, codigoPostal },
      typeof body.activa === "boolean" ? body.activa : undefined);
    return Response.json({ zona }, { status: creating ? 201 : 200, headers });
  } catch (error) {
    if (error instanceof ContractError) return Response.json({
      error: "Revisá la localidad y el código postal de cuatro dígitos.",
    }, { status: 400, headers });
    if (error instanceof ZoneConflict) return Response.json({ error: error.message }, { status: 409, headers });
    return Response.json({ error: "No pudimos confirmar el guardado. Actualizá la lista y reintentá." }, { status: 503, headers });
  }
}

export function POST(req: Request) { return save(req, true); }
export function PATCH(req: Request) { return save(req, false); }
