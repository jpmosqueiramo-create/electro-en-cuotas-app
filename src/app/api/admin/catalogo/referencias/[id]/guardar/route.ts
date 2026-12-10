import { catalogHighlights } from "@/lib/catalogHighlights";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminAuth } from "@/lib/adminAuth";
import { admin } from "@/lib/firebaseAdmin";
import { assertCatalogReferenceId, prepareCatalogPublication } from "@/lib/catalogPublicationContent";
import { buildCatalogReferencePrivatePatch, createCatalogReferenceDraft } from "@/lib/catalogReferenceEditor";
import { buildCatalogBulkPlanPatch } from "@/lib/catalogBulkPlans";
import { catalogCostChanged } from "@/lib/catalogPriceDate";
import { KANJI_TARIFF_PRODUCT_ID } from "@/lib/productTariff";
import { repriceCatalogOffers } from "@/lib/catalogOfferRepricingServer";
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
      const raw = {...original,...patch};
      const draft = createCatalogReferenceDraft(raw);
      let offerPending = false;
      let minimum: {count:number; payment:number}[] | undefined;
      if (current?.publicado) {
        const base = prepareCatalogPublication(id,raw);
        const errors = base.validation.errors.filter(e=>!e.startsWith('planesActivos:'));
        if (errors.length) throw new InvalidEdit(errors.join('. '));
        const originalDraft = createCatalogReferenceDraft(original);
        const costChanged = catalogCostChanged(original,Number(draft.costoProveedor));
        const categoryChanged = originalDraft.categoriaLogistica !== draft.categoriaLogistica;
        const economicChange = costChanged || categoryChanged;
        const plansChanged = Object.entries(draft.planesActivos).some(([key,active]) =>
          active !== originalDraft.planesActivos[Number(key)]);
        const factorsChanged = Object.keys(draft.planesActivos).map(Number).filter(term =>
          draft.planesActivos[term] && draft.factoresPlanes[term] !== originalDraft.factoresPlanes[term]);
        const sameProvider = originalDraft.proveedor === draft.proveedor;
        const publicDetails = {nombre:draft.nombre,descripcion:draft.descripcion,imagenUrls:draft.imagenUrls,
          tipoProducto:draft.tipoProducto || FieldValue.delete()};
        if (current.offer && !categoryChanged && !plansChanged && sameProvider && (costChanged || factorsChanged.length)) {
          const result = await repriceCatalogOffers(db,tx,id,current,draft,costChanged,factorsChanged);
          if (result.patch) tx.update(publicRef,{...publicDetails,...result.patch});
          else {
            offerPending = true;
            minimum = result.minimum;
          }
        } else if (!body.change && !economicChange && !plansChanged && !factorsChanged.length && sameProvider) {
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
            const prepared = id !== KANJI_TARIFF_PRODUCT_ID && !current.nextOffer
              ? await prepareOffer(db,tx,id,raw)
              : undefined;
            const reviewed = prepared?.review?.offer;
            if (prepared?.dto && reviewed && counts.every(n=>reviewed.plans.some(p=>p.count===n))) {
              tx.set(publicRef,prepared.dto);
            } else {
              offerPending = true;
            }
          } else {
            tx.update(publicRef,{...publicDetails,planesPublicados:plans,enabledPlanCounts:counts,
              estimatedPlanCounts:counts.filter(n=>!reviewedCounts.includes(n))});
          }
        }
      }
      if (current?.publicado) {
        const highlights = Object.fromEntries(catalogHighlights.filter(({key}) => key in patch)
          .map(({key}) => [key, patch[key] === true ? true : FieldValue.delete()]));
        if (Object.keys(highlights).length) tx.update(publicRef, highlights);
      }
      if (typeof patch.costoProveedor==='number' && catalogCostChanged(original,patch.costoProveedor)) patch.fechaActualizacionPrecio=FieldValue.serverTimestamp();
      if (Object.keys(patch).length) tx.update(privateRef,patch as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
      return {published:current?.publicado===true,updated:!!Object.keys(patch).length,offerPending,...(minimum?.length ? {minimum} : {})};
    });
    return Response.json(result);
  } catch(error) {
    if(error instanceof InvalidEdit) return Response.json({error:error.message},{status:400});
    return Response.json({error:'No se pudo guardar la referencia.'},{status:500});
  }
}
