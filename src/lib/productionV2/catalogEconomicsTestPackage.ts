import v8 from '../../../docs/catalogo-economico/paquete-v8-candidato.json';
import candidate from '../../../docs/catalogo-economico/paquete-v9-candidato.json';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import {approvedFinalPackages,type FinalPackage} from './catalog';
import {assertFinalRenderer} from './pdf';
import {productionRuntimeForEmulator,runtimeData} from './runtime';

export const catalogTestPackageId='loop-consolidated-v9-modalidades';
export function catalogEconomicsTestRuntime(db:Firestore,auth:Auth,administrators:readonly string[]){
 const p=candidate as FinalPackage;
 if(p.id!==catalogTestPackageId)throw Error('Paquete de desarrollo inesperado.');
 assertFinalRenderer(p);
 const runtime=productionRuntimeForEmulator(db,auth,[...approvedFinalPackages,v8 as FinalPackage,p],administrators);
 runtimeData(runtime);
 return runtime;
}
