import assert from 'node:assert/strict';
import {approvedEdition} from '../src/lib/approvedDocumentEdition';
import {financedAcceptance,productionDocumentAudience,productionDocumentContext,selectV9ForNewAcceptances,stagingDocumentContext,v9PackageSha} from '../src/lib/productionV9Policy';
import {assertFinalRenderer} from '../src/lib/productionV2/pdf';
import candidate from '../docs/catalogo-economico/paquete-v9-candidato.json';
import type {FinalPackage} from '../src/lib/productionV2/catalog';

const project='negocio-facil-page';
const env:NodeJS.ProcessEnv={NODE_ENV:'production',K_SERVICE:'cuenta-hogar',GCLOUD_PROJECT:project,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID:project,DOCUMENT_SERVICE_AUDIENCE:productionDocumentAudience};
assert.equal(candidate.sha256,v9PackageSha);
assertFinalRenderer(candidate as FinalPackage);
assert.equal(selectV9ForNewAcceptances(project,env),false);
assert.equal(productionDocumentContext(env),true); // Previously bound operations can resume.
env.DOCUMENT_NEW_FINANCED_EDITION=approvedEdition;
assert.equal(selectV9ForNewAcceptances(project,env),true);
assert.throws(()=>selectV9ForNewAcceptances('demo-cuenta-hogar',env));
for(const [key,value] of Object.entries({K_SERVICE:'other',GCLOUD_PROJECT:'cuenta-hogar-doc-stg-574',DOCUMENT_NEW_FINANCED_EDITION:'other',
  DOCUMENT_SERVICE_AUDIENCE:'https://ch-documentos-stg-gec3lhifsa-uc.a.run.app',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FIREBASE_STORAGE_EMULATOR_HOST:'127.0.0.1:9199'})){
  assert.throws(()=>selectV9ForNewAcceptances(project,{...env,[key]:value}),/ACTIVATION_INVALID/);
}
const staging={...env,K_SERVICE:'ch-doc-probe',GCLOUD_PROJECT:'cuenta-hogar-doc-stg-574',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID:'cuenta-hogar-doc-stg-574',DOCUMENT_SERVICE_AUDIENCE:'https://ch-documentos-stg-890810228331.us-central1.run.app'};
assert.equal(stagingDocumentContext(staging),true);
assert.equal(stagingDocumentContext({...staging,K_SERVICE:'cuenta-hogar'}),false);
assert.equal(stagingDocumentContext({...staging,NEXT_PUBLIC_FIREBASE_PROJECT_ID:project}),false);
assert.equal(stagingDocumentContext({...staging,DOCUMENT_SERVICE_AUDIENCE:productionDocumentAudience}),false);
const plans=[{cuotas:1},{cuotas:8},{cuotas:12}];
assert.equal(financedAcceptance(plans,12),true);
assert.equal(financedAcceptance(plans,1),false);
assert.equal(financedAcceptance(plans,6),false);
assert.throws(()=>financedAcceptance(plans,null),/SELECTION_REQUIRED/);
assert.equal(financedAcceptance(plans.slice(1),null),true);
assert.equal(financedAcceptance([],null),false);
console.log('V9: paquete, activación explícita, entorno, continuidad y selección financiada verificados.');
