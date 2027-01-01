import { verifyAdminAuth } from "@/lib/adminAuth";
import { contractHeaders as headers } from "@/lib/contractV2Http";
import { postalSearchKey, provinciasCorreo } from "@/lib/correoArgentino";
import { findPostalCodes } from "@/lib/correoArgentinoServer";
import { normalizeLocality } from "@/lib/deliveryZones";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  const params = new URL(req.url).searchParams;
  const provincia = params.get("provincia");
  const localidad = normalizeLocality(params.get("localidad"));
  if (!provincia || !Object.hasOwn(provinciasCorreo, provincia) || provincia === "C" ||
      postalSearchKey(localidad).length < 3) {
    return Response.json({ error: "Revisá la provincia y la localidad." }, { status: 400, headers });
  }

  try {
    return Response.json(await findPostalCodes(provincia, localidad), { headers });
  } catch {
    return Response.json({ error: "No pudimos consultar Correo Argentino. Podés ingresar el CP a mano." },
      { status: 503, headers });
  }
}
