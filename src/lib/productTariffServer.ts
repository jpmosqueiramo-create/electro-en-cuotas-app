import type {Firestore} from 'firebase-admin/firestore';
import {assertCatalogReferenceId} from './catalogPublicationContent';
import {exact,opaque,stable} from './contractV2';
import {isLoopCategory,type LoopTariff} from './loopServiceTariffs';
import {loopTariffsPath,parseLoopTariffConfiguration} from './loopServiceTariffsServer';
import {isKanjiTariff,KANJI_TARIFF_PRODUCT_ID,type ProductTariffRevision} from './productTariff';
import type {FirebaseEnvironment} from './firebaseEnvironment';

export const productTariffRoot='catalogo_tarifas_particulares';
export function productionKanjiTariffEnvironment(db:object,env:FirebaseEnvironment=process.env){
 const {projectId}=db as {projectId?:string};
 return env.NODE_ENV==='production' && projectId==='negocio-facil-page' &&
 env.NEXT_PUBLIC_FIREBASE_PROJECT_ID===projectId &&
 !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST;
}
export function localEconomicEnvironment(db:Firestore){
 return (db as Firestore & {projectId:string}).projectId==='demo-cuenta-hogar' && process.env.GCLOUD_PROJECT==='demo-cuenta-hogar' &&
 process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='demo-cuenta-hogar' && process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8080' &&
 process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099' && process.env.NODE_ENV!=='production';
}
function amount(x:unknown){
 if(typeof x!=='number'||!Number.isSafeInteger(x)||x<0||x>100000000000)throw Error('Revisá los importes en centavos.');
 return x;
}
function note(x:unknown,required:boolean){
 if(typeof x!=='string'||x.length>300||/[<>\x00-\x1f]/.test(x)||(required&&!x.trim()))throw Error('Ingresá un texto válido.');
 return x.trim();
}
export async function writeProductTariff(db:Firestore,actor:string,raw:unknown){
 const local=localEconomicEnvironment(db);
 const kanji=productionKanjiTariffEnvironment(db);
 if(!local&&!kanji)throw Error('Guardado de tarifa particular no habilitado en este entorno.');
 const x=exact(raw,['productId','category','generalRevision','expectedRevision','mode','reason','tariff','extra','validUntil','commandId']);
 if(typeof x.productId!=='string')throw Error('Producto inválido.');
 assertCatalogReferenceId(x.productId);
 const id=x.productId,commandId=opaque(x.commandId);
 if(!local&&id!==KANJI_TARIFF_PRODUCT_ID)throw Error('Esta referencia no admite tarifa particular.');
 const ref=db.collection(productTariffRoot).doc(id), receipt=ref.collection('commands').doc(commandId);
 const digest=stable(x);
 return db.runTransaction(async tx=>{
  const old=await tx.get(receipt);
  if(old.exists){
   if(old.get('actor')!==actor||old.get('digest')!==digest)throw Error('Comando reutilizado.');
   return (await tx.get(ref.collection('revisions').doc(String(old.get('revision'))))).data() as ProductTariffRevision;
  }
  const [prod,head,configDoc]=await Promise.all([tx.get(db.collection('productos').doc(id)),tx.get(ref),tx.get(db.doc(loopTariffsPath))]);
  const config=parseLoopTariffConfiguration(configDoc.data()),category=x.category;
  if(!prod.exists||!isLoopCategory(category)||prod.get('categoriaLogistica')!==category||!config.tariffs||
     config.revision!==x.generalRevision||(head.get('revision')??0)!==x.expectedRevision)throw Error('La categoría o las revisiones cambiaron. Recargá.');
  if(x.mode!=='GENERAL'&&x.mode!=='PARTICULAR')throw Error('Acción inválida.');
  const general=config.tariffs[category],reason=note(x.reason,true);
  const fields=exact(x.tariff,['managementCents','deliveryCents','assistanceCents']);
  const tariff:LoopTariff={managementCents:amount(fields.managementCents),deliveryCents:amount(fields.deliveryCents),assistanceCents:amount(fields.assistanceCents)};
  const e=exact(x.extra,['description','cents','appliesTo']),cents=amount(e.cents);
  if(id===KANJI_TARIFF_PRODUCT_ID&&x.mode==='PARTICULAR'&&!isKanjiTariff(category,tariff,cents))throw Error('La tarifa particular autorizada para la Kanji es de $15.000.');
  if(e.appliesTo!=='BOTH'&&e.appliesTo!=='INSTALLMENTS')throw Error('Modalidad inválida.');
  const description=note(e.description,cents>0);
  const now=new Date().toISOString(),end=x.validUntil;
  if(end!==null&&(typeof end!=='string'||!Number.isFinite(Date.parse(end))||new Date(end).toISOString()!==end||end<=now))throw Error('Vigencia inválida.');
  const row:ProductTariffRevision={schemaVersion:1,productId:id,category,revision:(head.get('revision')??0)+1,mode:x.mode,
   generalRevision:config.revision,general,tariff:x.mode==='GENERAL'?general:tariff,
   extra:x.mode==='GENERAL'?{description:'',cents:0,appliesTo:'BOTH'}:{description,cents,appliesTo:e.appliesTo},
   reason,actor,validFrom:now,validUntil:x.mode==='GENERAL'?null:end};
  tx.create(ref.collection('revisions').doc(String(row.revision)),row);tx.set(ref,row);tx.create(receipt,{digest,actor,revision:row.revision});
  return row;
 });
}
