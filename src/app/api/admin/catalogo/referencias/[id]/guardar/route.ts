import { catalogHighlights } from "@/lib/catalogHighlights";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminAuth } from "@/lib/adminAuth";
import { admin } from "@/lib/firebaseAdmin";
import { assertCatalogReferenceId } from "@/lib/catalogPublicationContent";
import { buildCatalogReferencePrivatePatch } from "@/lib/catalogReferenceEditor";
import { buildCatalogBulkPlanPatch } from "@/lib/catalogBulkPlans";
import { catalogCostChanged } from "@/lib/catalogPriceDate";
import { readStorePrices } from "@/lib/storePrices";
class InvalidEdit extends Error {}

export async function POST(req: NextRequest, context: {params: Promise<{id: string}>}) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authorized || auth.errorResponse) return auth.errorResponse ?? new Response(null,{status:401});
  const {id} = await context.params;
  try {
    assertCatalogReferenceId(id);
    const body = await req.json();
    const db = admin.firestore();
    const result = await db.runTransaction(async tx => {
      const privateRef = db.doc('productos/'+id), publicRef = db.doc('catalogo_publico/'+id);
      const [product, publication] = await tx.getAll(privateRef, publicRef);
      const original = product.data(), current = publication.data();
      if (!original) throw new InvalidEdit('La referencia ya no está disponible.');
      let patch: Record<string, unknown>;
      try {
        if (body.change && body.change.enabled !== undefined && typeof body.change.enabled !== 'boolean') throw Error('Estado de plan inválido.');
        if (body.change?.terms?.includes(12) && body.change.factor!==undefined && body.change.factor!==3)
          throw Error("El factor para 12 cuotas es 3.");
        if (!body.change && body.draft?.factoresPlanes?.[12]!==3) throw Error("Para 12 cuotas usá el factor 3.");
        patch = body.change ? buildCatalogBulkPlanPatch(original,body.change) : buildCatalogReferencePrivatePatch(body.draft,original);
        if (!body.change && body.highlights !== undefined) {
          if (!body.highlights || typeof body.highlights !== "object" || Array.isArray(body.highlights)) throw Error("Exhibición en catálogo inválida.");
          for (const {key} of catalogHighlights) {
            const value = body.highlights[key];
            if (value === undefined) continue;
            if (typeof value !== "boolean") throw Error("Exhibición en catálogo inválida.");
            patch[key] = value;
          }
        }
      } catch(error) { throw new InvalidEdit(error instanceof Error ? error.message : 'Ficha inválida.'); }
      if (!body.change && body.storePrices !== undefined) {
        const incoming=readStorePrices(body.storePrices);
        const saved=readStorePrices(original.storePrices);
        if (JSON.stringify(saved)!==JSON.stringify(readStorePrices(body.previousPrices)) &&
            JSON.stringify(saved)!==JSON.stringify(incoming)) {
          throw new InvalidEdit("Los precios cambiaron en otra sesión. Recargá la ficha antes de guardar.");
        }
        if (body.storePrices !== null && !incoming) throw new InvalidEdit("Revisá los precios públicos.");
        if (incoming || saved) patch.storePrices=incoming ?? FieldValue.delete();
      }
      if (typeof patch.costoProveedor==='number' && catalogCostChanged(original,patch.costoProveedor)) patch.fechaActualizacionPrecio=FieldValue.serverTimestamp();
      if (Object.keys(patch).length) tx.update(privateRef,patch as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
      return {published:current?.publicado===true,updated:!!Object.keys(patch).length};
    });
    return Response.json(result);
  } catch(error) {
    if(error instanceof InvalidEdit) return Response.json({error:error.message},{status:400});
    return Response.json({error:'No se pudo guardar la referencia.'},{status:500});
  }
}
