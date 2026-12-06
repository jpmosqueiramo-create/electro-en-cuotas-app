import {createHash} from 'node:crypto';
import {webMandate} from './documentArchive/webMandate';
import {snapshotCommercial} from './contractCommercialPreparation';
import {archiveMandate} from './documentArchive/mandate';
import {archiveProposal} from './documentArchive/proposal';
import type {ContractBlock} from './documentArchive/content';
import type {ClientProposal} from './clientProposal';
import {approvedEdition,archiveManifestSha} from './approvedDocumentEdition';
import {productionDocumentContext,stagingDocumentContext,v9PackageId,v9PackageSha} from './productionV9Policy';
import {validateContractSnapshot} from './contractSnapshotV2';
import {issuedDocumentKinds} from './productionV2/catalog';
import {assertFinalRenderer,renderFinalDocument} from './productionV2/pdf';
import type {FinalSnapshot,FinalPackage,FinalDocumentKind} from './productionV2/catalog';

const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

async function approvedPdf(kind: 'PROPOSAL' | FinalDocumentKind, parts: ContractBlock[][]) {
 const audience = process.env.DOCUMENT_SERVICE_AUDIENCE;
 if (!audience) throw Error('DOCUMENT_SERVICE_UNCONFIGURED');
 const local = audience === 'http://127.0.0.1:18754' && process.env.NODE_ENV !== 'production' &&
   !process.env.K_SERVICE && process.env.GCLOUD_PROJECT === 'demo-cuenta-hogar' &&
   process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080' && process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9099';
 let token: string;
 if (local) {
   token = process.env.DOCUMENT_LOCAL_ID_TOKEN || '';
 } else {
   if (!productionDocumentContext() && !stagingDocumentContext()) throw Error('DOCUMENT_SERVICE_CONTEXT_INVALID');
   const identity = new URL('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity');
   identity.searchParams.set('audience', audience);
   identity.searchParams.set('format', 'full');
   const response = await fetch(identity, {headers:{'Metadata-Flavor':'Google'}, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(4000)});
   if (!response.ok || response.headers.get('Metadata-Flavor') !== 'Google') throw Error('DOCUMENT_SERVICE_IDENTITY_FAILED');
   token = await response.text();
 }
 if (!token || token.length > 8192) throw Error('DOCUMENT_SERVICE_IDENTITY_FAILED');
 const body = JSON.stringify({edition:approvedEdition,manifest:archiveManifestSha,kind,parts});
 if (Buffer.byteLength(body)>262144) throw Error('DOCUMENT_REQUEST_TOO_LARGE');
 const response = await fetch(audience+'/v1/render', {method:'POST',body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(72000),
   headers:{Authorization:'Bearer '+token,'X-Serverless-Authorization':'Bearer '+token,'Content-Type':'application/json'}});
 const size = Number(response.headers.get('content-length'));
 if (!response.ok || response.headers.get('content-type') !== 'application/pdf' || response.headers.get('x-request-digest') !== digest(body) ||
     !Number.isSafeInteger(size) || size<5 || size>4000000) throw Error('DOCUMENT_SERVICE_RENDER_FAILED');
 const pdf = Buffer.from(await response.arrayBuffer());
 if (pdf.length!==size || pdf.subarray(0,5).toString()!=='%PDF-' || response.headers.get('x-pdf-digest')!==digest(pdf)) throw Error('DOCUMENT_SERVICE_RESPONSE_INVALID');
 return pdf;
}
export function approvedProposalPdf(p:ClientProposal,ref:string){
 if(!p.modalities||p.installments<=1)throw Error('FINANCED_PROPOSAL_REQUIRED');
 return approvedPdf('PROPOSAL',[archiveProposal(p,ref)]);
}
export async function renderBoundDocument(s:FinalSnapshot,p:FinalPackage,kind:FinalDocumentKind,test:boolean){
 const params=s.documentContext.parameters;
 if(params.documentEdition===undefined && p.id!==v9PackageId)return renderFinalDocument(s,p,kind,test);
 validateContractSnapshot(s);
 assertFinalRenderer(p);
 if(!issuedDocumentKinds(p).includes(kind) || s.freeze.executionMode!=='PRODUCTION' || !s.productDetails?.quantity || !s.productDetails.condition)throw Error('FINAL_DOCUMENT_CONTEXT_MISMATCH');
 if((!test && !productionDocumentContext()) ||
    p.id!==v9PackageId || p.sha256!==v9PackageSha || p.sha256!==s.freeze.legalPackageHash ||
    params.documentEdition!==approvedEdition || params.archiveManifestSha!==archiveManifestSha ||
    !params.modalitiesJson || !/^[a-f0-9]{64}$/.test(String(params.loopAcceptedProposalPdfHash)))throw Error('DOCUMENT_EDITION_MISMATCH');
 const parts:ContractBlock[][]=[[]];
 const blocks=snapshotCommercial(params,s.economicTerms)?.loop?.acceptanceChannel==='WEB_LINK'?webMandate(s,p,kind):archiveMandate(s,p,kind);
 for(const block of blocks){
  if(block.kind==='section')parts.push([]);
  parts.at(-1)!.push(block);
 }
 const bytes=await approvedPdf(kind,parts);
 return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
}
