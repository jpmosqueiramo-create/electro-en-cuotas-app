import type {Firestore} from 'firebase-admin/firestore';
import {approvedEdition} from './approvedDocumentEdition';

export const productionDocumentAudience='https://ch-documentos-prod-299069933840.us-central1.run.app';
export const v9PackageId='loop-consolidated-v9-modalidades';
export const v9PackageSha='be18ec760b14864306a1c75258f651230303c906b22797cdafbef0ccc512d123';

export function productionDocumentContext(env:NodeJS.ProcessEnv=process.env) {
  return env.NODE_ENV==='production' && env.K_SERVICE==='cuenta-hogar' &&
    env.GCLOUD_PROJECT==='negocio-facil-page' && env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='negocio-facil-page' &&
    env.DOCUMENT_SERVICE_AUDIENCE===productionDocumentAudience &&
    !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST && !env.FIREBASE_STORAGE_EMULATOR_HOST;
}

export function stagingDocumentContext(env:NodeJS.ProcessEnv=process.env) {
  return Boolean(env.K_SERVICE) && env.K_SERVICE!=='cuenta-hogar' &&
    env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=='negocio-facil-page' && env.GCLOUD_PROJECT==='cuenta-hogar-doc-stg-574' &&
    ['https://ch-documentos-stg-890810228331.us-central1.run.app','https://ch-documentos-stg-gec3lhifsa-uc.a.run.app'].includes(env.DOCUMENT_SERVICE_AUDIENCE??'') &&
    !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST && !env.FIREBASE_STORAGE_EMULATOR_HOST;
}

export function selectV9ForNewAcceptances(project:string, env:NodeJS.ProcessEnv=process.env) {
  if(!env.DOCUMENT_NEW_FINANCED_EDITION)return false;
  if(env.DOCUMENT_NEW_FINANCED_EDITION!==approvedEdition || project!=='negocio-facil-page' || !productionDocumentContext(env))
    throw Error('DOCUMENT_V9_ACTIVATION_INVALID');
  return true;
}

export function documentDatabaseProject(db:Firestore) {
  return (db as Firestore & {projectId:string}).projectId;
}

export function financedAcceptance(plans:readonly {cuotas:number}[],preferred:number|null) {
  if(preferred!==null)return preferred>1 && plans.some(p=>p.cuotas===preferred);
  if(plans.some(p=>p.cuotas>1) && plans.some(p=>p.cuotas<=1))throw Error('DOCUMENT_FINANCING_SELECTION_REQUIRED');
  return plans.length>0 && plans.every(p=>p.cuotas>1);
}
