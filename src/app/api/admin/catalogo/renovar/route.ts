import {verifyAdminAuth} from "@/lib/adminAuth";
import {admin} from "@/lib/firebaseAdmin";
import {assertCatalogReferenceId} from "@/lib/catalogPublicationContent";
import {calendarDate} from "@/lib/contractV2";
import {evaluatePublishedRenewal} from "@/lib/catalogPublishedRenewal";
import {loopTariffsPath,parseLoopTariffConfiguration} from "@/lib/loopServiceTariffsServer";
import {activeProductTariff,type ProductTariffRevision} from "@/lib/productTariff";
import {productTariffRoot} from "@/lib/productTariffServer";
import {createCatalogReferenceDraft} from "@/lib/catalogReferenceEditor";
import {contractAmountCents} from "@/lib/contractCommercialPreparation";
import {todayArgentina} from "@/lib/catalogOfferProjection";

export const dynamic="force-dynamic";
async function denied(req:Request) {
  const auth=await verifyAdminAuth(req);
  return auth.errorResponse??(!auth.authorized?Response.json({error:"Sin autorización"},{status:403}):null);
}
export async function GET(req:Request) {
  const failure=await denied(req); if(failure)return failure;
  const items=await admin.firestore().collection("catalogo_publico").where("publicado","==",true).select("nombre").get();
  return Response.json(items.docs.map(doc=>({id:doc.id,name:doc.get("nombre")??doc.id})),{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request) {
  const failure=await denied(req); if(failure)return failure;
  const body=await req.json().catch(()=>null);
  try {
    assertCatalogReferenceId(body.id);
    if(calendarDate(body.until)<todayArgentina() || !["preview","apply"].includes(body.action) ||
      (body.action==="apply"&&!/^[a-f0-9]{64}$/.test(body.source))) throw Error();
  } catch {return Response.json({error:"Revisá la referencia y la fecha de renovación."},{status:400});}
  const {id,until}=body, db=admin.firestore();
  const result=await db.runTransaction(async tx=>{
    const ref=db.doc("catalogo_publico/"+id);
    const [pub,priv,general,particular]=await tx.getAll(ref,db.doc("productos/"+id),db.doc(loopTariffsPath),db.doc(productTariffRoot+"/"+id));
    const draft=createCatalogReferenceDraft(priv.data());
    const category=draft.categoriaLogistica;
    let economics:Parameters<typeof evaluatePublishedRenewal>[3]={capital:0,extra:0,cashExtra:0};
    try {
      if(!category || !(Number(draft.costoProveedor)>0)) throw Error("Completá costo y categoría en Editar referencia.");
      const saved=particular.data() as ProductTariffRevision|undefined;
      const effective=activeProductTariff(saved,category);
      if(saved?.mode==="PARTICULAR" && (!effective || (saved.validUntil && saved.validUntil.slice(0,10)<=until))) throw Error("La tarifa particular no cubre toda la vigencia. Revisá Tarifas de servicios.");
      economics={capital:contractAmountCents(Number(draft.costoProveedor)),tariff:effective?.tariff??parseLoopTariffConfiguration(general.data()).tariffs?.[category],extra:effective?.extra.cents??0,cashExtra:effective?.extra.appliesTo==="BOTH"?effective.extra.cents:0};
    } catch(e){economics.error=e instanceof Error?e.message:"Revisá la tarifa y el costo en la ficha.";}
    const review=evaluatePublishedRenewal(id,pub.data(),until,economics);
    if(review.status!=="ready")return review;
    const {patch,...row}=review;
    if(body.action==="apply"){
      if(body.source!==row.source)return {...row,status:"review",reason:"La oferta cambió desde la revisión. Volvé a revisar."};
      tx.update(ref,patch);
      return {...row,status:"updated"};
    }
    return row;
  });
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
