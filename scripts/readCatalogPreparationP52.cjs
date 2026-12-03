// Read-only Firestore REST projections via an existing authenticated Firebase CLI session.
const project='negocio-facil-page';
const root='projects/'+project+'/databases/(default)/documents';
const fields=s=>s.split(' ').map(fieldPath=>({fieldPath}));
function decode(value){
 if(value.mapValue)return Object.fromEntries(Object.entries(value.mapValue.fields||{}).map(([k,v])=>[k,decode(v)]));
 if(value.arrayValue)return (value.arrayValue.values||[]).map(decode);
 if(value.integerValue!==undefined)return Number(value.integerValue);
 return Object.values(value)[0];
}
async function main(){
 const [{default:fs},{default:path},{default:auth},{default:authGuard},{default:api}]=await Promise.all([
   import('node:fs'),import('node:path'),import('firebase-tools/lib/auth.js'),
   import('firebase-tools/lib/requireAuth.js'),import('firebase-tools/lib/apiv2.js')
 ]);
 const client=new api.Client({auth:true,apiVersion:'v1',urlPrefix:'https://firestore.googleapis.com'});
 const catalogOnly=process.argv[3]==='--catalog-only';
 const dir=process.argv[2];if(!dir||!path.isAbsolute(dir))throw Error('PRIVATE_OUTPUT_DIRECTORY_REQUIRED');
 const account=auth.getGlobalDefaultAccount();if(!account)throw Error('FIREBASE_CLI_LOGIN_REQUIRED');
 const options={project};auth.setActiveAccount(options,account);await authGuard.requireAuth(options);
 const time=(!catalogOnly&&process.argv[3])||new Date(Date.now()-5000).toISOString(),data={};
 for(const [group,cols,nested] of [
 ['catalogo_publico','publicado nombre planesPublicados',false],
 ['productos','activo publicado costoProveedor costoProducto categoriaLogistica factoresPlanes planesActivos'+(catalogOnly?' skuInterno codigoBarras marca tipoProducto nombre descripcion proveedor imagenUrls imagenUrl':''),false],
 ['configuracion_general','schemaVersion revision tariffs',false],
 ['catalogo_tarifas_particulares','productId revision mode category generalRevision tariff extra validFrom validUntil',false],
 ['publicationReview','source fiscalReference supplierIndirectTaxCents otherServiceTaxesCents from until',true],
 ['acceptances','schemaVersion budgetVersion acceptedAt',true],
 ['clientProposals','schemaVersion revision',true],
 ['contracts','schemaVersion status developmentPackageId productionFreeze.receipt.snapshotId',true],
 ['simpleIssuanceCommands','schemaVersion status packageId result.snapshotId',true],
 ['conformity','proposalCommandId confirmedAt termsDigest confirmedDigest',true],
 ['documents','schemaVersion snapshotHash',true],
 ['documentRevision','status snapshotVersion',true],
 ['documentPolicy','packageId',true],
 ]){
 if(catalogOnly&&!['catalogo_publico','productos','configuracion_general','catalogo_tarifas_particulares','publicationReview'].includes(group))continue;
 const structuredQuery={select:{fields:fields(cols)},from:[{collectionId:group,allDescendants:nested}]};
 if(group==='configuracion_general')structuredQuery.where={fieldFilter:{field:{fieldPath:'__name__'},op:'EQUAL',value:{referenceValue:root+'/configuracion_general/loop_tarifas_servicios'}}};
 const {body}=await client.post(root+':runQuery',{structuredQuery,readTime:time});
 data[group]=Object.fromEntries(body.filter(r=>r.document&&(!nested||(group==='publicationReview'?r.document.name.includes('/catalogo_tarifas_particulares/'):r.document.name.includes('/presupuestos_v2/')&&(group==='acceptances'||r.document.name.includes('/contracts/'))))).map(({document:d})=>[d.name.slice(root.length+1),decode({mapValue:{fields:d.fields}})]));
 }
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 fs.writeFileSync(path.join(dir,'corte.json'),JSON.stringify({time,data,...(catalogOnly?{fullCatalogDraft:true}:{})}),{mode:0o600,flag:'wx'});
 console.log('Corte de solo lectura completado.');
}
main().catch(e=>{console.error('Lectura detenida:',e.status||e.context?.response?.statusCode||(e.message==='FIREBASE_CLI_LOGIN_REQUIRED'?e.message:'falló la autenticación o la consulta'));process.exitCode=1;});
