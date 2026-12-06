import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {productTariffRoot,writeProductTariff,localEconomicEnvironment,productionKanjiTariffEnvironment} from '@/lib/productTariffServer';
import {KANJI_TARIFF_PRODUCT_ID} from '@/lib/productTariff';
export async function GET(req:Request){
 const actor=await verifyAdminAuth(req);if(!actor.authorized)return actor.errorResponse!;
 const db=admin.firestore();
 if(!localEconomicEnvironment(db)){
  const row=productionKanjiTariffEnvironment(db)?await db.collection(productTariffRoot).doc(KANJI_TARIFF_PRODUCT_ID).get():undefined;
  return Response.json(row?.exists?[row.data()]:[],{headers:contractHeaders});
 }
 const rows=await db.collection(productTariffRoot).get();
 return Response.json(rows.docs.map(d=>d.data()),{headers:contractHeaders});
}
export async function POST(req:Request){
 const actor=await verifyAdminAuth(req);if(!actor.authorized)return actor.errorResponse!;
 try{return Response.json(await writeProductTariff(admin.firestore(),actor.uid!,await contractJson(req)),{headers:contractHeaders});}
 catch(error){return Response.json({error:error instanceof Error?error.message:'Error de guardado.'},{status:409,headers:contractHeaders});}
}
