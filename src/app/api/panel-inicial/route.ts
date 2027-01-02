import { contractHeaders } from "@/lib/contractV2Http";
import { admin } from "@/lib/firebaseAdmin";
import { activePortalAffiliate, LegacyPortalError, portalIdentity } from "@/lib/legacyPortalServer";

export const runtime = "nodejs";

// Sólo orienta la navegación de la sesión actual. Cada panel conserva sus
// controles de acceso y nunca se envían datos del registro de vendedores.
export async function GET(request: Request) {
  let actor;
  try {
    actor = await portalIdentity(request);
  } catch {
    return new Response(null, { status: 401, headers: contractHeaders });
  }

  try {
    await activePortalAffiliate(admin.firestore(), actor);
    return Response.json({ panel: "afiliado" }, { headers: contractHeaders });
  } catch (error) {
    if (error instanceof LegacyPortalError) {
      return Response.json({ panel: "cliente" }, { headers: contractHeaders });
    }
    return new Response(null, { status: 503, headers: contractHeaders });
  }
}
