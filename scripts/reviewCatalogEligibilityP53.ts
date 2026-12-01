// Offline review of the restricted P5.2 extract. Outputs contain internal prices.
import assert from 'node:assert/strict';
import {chmodSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {parseLoopTariffConfiguration} from '../src/lib/loopServiceTariffsServer';
import {activeProductTariff} from '../src/lib/productTariff';
import {catalogEligibility,recommendation} from '../src/lib/catalogPlanEligibility';

const [source,dir]=process.argv.slice(2);
const {time,data}=JSON.parse(readFileSync(source,'utf8'));
const general=parseLoopTariffConfiguration(data.configuracion_general['configuracion_general/loop_tarifas_servicios']);
const rows:unknown[][]=[],orphans:unknown[][]=[];
let plans=0,compatible=0,affected=0,mixed=0;
const pesos=(cents:number)=>(cents/100).toFixed(2).replace('.',',');
for(const [path,raw] of Object.entries(data.productos)){
 const id=path.split('/')[1],draft=createCatalogReferenceDraft(raw as Record<string,unknown>);
 const category=draft.categoriaLogistica;
 assert(category&&general.tariffs);
 const saved=activeProductTariff(data.catalogo_tarifas_particulares['catalogo_tarifas_particulares/'+id],category,time);
 const pub=data.catalogo_publico['catalogo_publico/'+id];
 const results=Object.entries(draft.planesActivos).filter(([,on])=>on).map(([key])=>{
  const count=Number(key);
  return catalogEligibility(Number(draft.costoProveedor),count,draft.factoresPlanes[count],saved?.tariff??general.tariffs![category],saved?.extra.cents??0);
 });
 const valid=results.filter(r=>r.status==='POSITIVA'||r.status==='CERO');
 plans+=results.length;compatible+=valid.length;
 if(results.some(r=>r.status==='NEGATIVA')){affected++;if(valid.length)mixed++;}
 for(const r of results){
  if(r.status!=='NEGATIVA')continue;
  assert(r.minimum);
  rows.push([id,pub?.nombre??draft.nombre,'Ver denominación del producto','Ver denominación del producto',category,pesos(r.capital),r.count,String(r.factor).replace('.',','),pesos(r.payment*100),pesos(r.services),pesos(r.subtotal),pesos(r.total),pesos(r.residual),String(r.minimum.factor).replace('.',','),pesos(r.minimum.payment*100),valid.map(v=>v.count).join(', ')||'Ninguno',recommendation(results),'Pendiente de Administración']);
 }
 for(const p of pub?.planesPublicados??[])if(!draft.planesActivos[p.cuotas])orphans.push([id,pub.nombre,p.cuotas,pesos(p.cuotaEstimada*100),'Sin habilitación administrativa. Revisar publicación.']);
}
assert.deepEqual([plans,compatible,affected,mixed,rows.length,orphans.length],[281,246,27,19,35,1]);
mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
function save(name:string,headers:string[],records:unknown[][]){
 const file=join(dir,name);
 const quote=(v:unknown)=>'"'+String(v).replace(/^[=+@]/,"'$&").replaceAll('"','""')+'"';
 writeFileSync(file,'\uFEFF'+[headers,...records].map(r=>r.map(quote).join(';')).join('\r\n')+'\r\n',{mode:0o600});chmodSync(file,0o600);
}
save('revision-35-planes.csv',['ID','Producto','Marca','Modelo','Categoría','Proveedor ARS','Cuotas','Factor vigente','Cuota ARS','Servicios ARS','Subtotal ARS','Total ARS','Residual ARS','Factor mínimo efectivo','Cuota mínima ARS','Otros planes compatibles','Alternativa','Decisión'],rows);
save('plan-solo-publico.csv',['ID','Producto','Cuotas','Cuota publicada ARS','Estado'],orphans);
console.log({time,plans,compatible,affected,mixed,negative:rows.length,publicOnly:orphans.length});
