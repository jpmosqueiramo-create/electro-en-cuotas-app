import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminAuth } from "@/lib/adminAuth";
import { admin } from "@/lib/firebaseAdmin";
import { assertCatalogReferenceId, prepareCatalogPublication } from "@/lib/catalogPublicationContent";
import { buildCatalogReferencePrivatePatch, createCatalogReferenceDraft } from "@/lib/catalogReferenceEditor";
import { buildCatalogBulkPlanPatch } from "@/lib/catalogBulkPlans";
import { catalogCostChanged } from "@/lib/catalogPriceDate";
import { KANJI_TARIFF_PRODUCT_ID } from "@/lib/productTariff";
import { prepareOffer } from "@/lib/catalogPublicationService";
import type { OfferPlan } from "@/lib/catalogOfferProjection";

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
        patch = body.change ? buildCatalogBulkPlanPatch(original,body.change) : buildCatalogReferencePrivatePatch(body.draft,original);
      } catch(error) { throw new InvalidEdit(error instanceof Error ? error.message : 'Ficha inválida.'); }
      const raw = {...original,...patch};
      const draft = createCatalogReferenceDraft(raw);
      if (current?.publicado) {
        const base = prepareCatalogPublication(id,raw);
        const errors = base.validation.errors.filter(e=>!e.startsWith('planesActivos:'));
        if (errors.length) throw new InvalidEdit(errors.join('. '));
        const originalDraft = createCatalogReferenceDraft(original);
        const economicChange = catalogCostChanged(original,Number(draft.costoProveedor)) ||
          originalDraft.categoriaLogistica !== draft.categoriaLogistica;
        const plansChanged = Object.entries(draft.planesActivos).some(([key,active]) => {
          const term = Number(key);
          return active !== originalDraft.planesActivos[term] ||
            (active && draft.factoresPlanes[term] !== originalDraft.factoresPlanes[term]);
        });
        const publicDetails = {nombre:draft.nombre,descripcion:draft.descripcion,imagenUrls:draft.imagenUrls,
          tipoProducto:draft.tipoProducto || FieldValue.delete()};
        if (!body.change && !economicChange && !plansChanged && originalDraft.proveedor === draft.proveedor) {
          tx.update(publicRef,publicDetails);
        } else {
          const plans = base.dto?.planesPublicados ?? [];
          const counts = plans.map(p=>p.cuotas);
          const covered = (n:number,payment:number) => !economicChange && [current.offer,current.nextOffer].some(o =>
            o?.plans?.some((p:OfferPlan)=>p.count===n && p.payment===Math.round(payment*100)));
          const reviewedCounts = [...new Set<number>([...(current.offer?.plans??[]),...(current.nextOffer?.plans??[])].map(p=>p.count))];
          const needsReview = (economicChange && !!current.offer) || plans.some(p =>
            !covered(p.cuotas,p.cuotaEstimada) && (reviewedCounts.includes(p.cuotas) || (p.cuotas!==12 &&
            !current.planesPublicados?.some((old:{cuotas:number;cuotaEstimada:number})=>old.cuotas===p.cuotas && old.cuotaEstimada===p.cuotaEstimada))));
          if (needsReview) {
            if (id === KANJI_TARIFF_PRODUCT_ID) throw new InvalidEdit("Los nuevos importes de la Kanji requieren una oferta pública revisada.");
            const prepared = await prepareOffer(db,tx,id,raw);
            if (current.nextOffer || !prepared.review?.offer || !prepared.dto ||
                counts.some(n=>!prepared.review?.offer?.plans.some(p=>p.count===n))) {
              throw new InvalidEdit('La oferta vigente no cubre estos importes o plazos. Revisá las condiciones comerciales antes de guardar.');
            }
            tx.set(publicRef,prepared.dto);
          } else {
            tx.update(publicRef,{...publicDetails,planesPublicados:plans,enabledPlanCounts:counts,
              estimatedPlanCounts:counts.filter(n=>!reviewedCounts.includes(n))});
          }
        }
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
