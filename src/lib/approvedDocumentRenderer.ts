import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {archiveMandate} from './documentArchive/mandate';
import {archiveProposal} from './documentArchive/proposal';
import type {ContractBlock} from './documentArchive/content';
import type {ClientProposal} from './clientProposal';
import {approvedEdition,archiveManifestSha} from './approvedDocumentEdition';
import {renderFinalDocument} from './productionV2/pdf';
import type {FinalSnapshot,FinalPackage,FinalDocumentKind} from './productionV2/catalog';

function approvedPdf(parts:ContractBlock[][]){
 if(process.env.NODE_ENV==='production'||process.env.GCLOUD_PROJECT!=='demo-cuenta-hogar'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('ARCHIVE_RENDER_LOCAL_ONLY');
 const out=spawnSync(process.env.CUENTA_HOGAR_DOCUMENT_PYTHON||'python3',['scripts/renderApprovedEdition.py'],{input:JSON.stringify(parts),maxBuffer:8000000,timeout:90000});
 if(out.status!==0||!out.stdout?.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error('APPROVED_ARCHIVE_RENDER_FAILED');
 return out.stdout;
}
export function approvedProposalPdf(p:ClientProposal,ref:string){
 if(!p.modalities||p.installments<1)throw Error('FINANCED_PROPOSAL_REQUIRED');
 return approvedPdf([archiveProposal(p,ref)]);
}
export function renderBoundDocument(s:FinalSnapshot,p:FinalPackage,kind:FinalDocumentKind,test:boolean){
 const legacy=renderFinalDocument(s,p,kind,test); // Includes snapshot, package, renderer and document-kind checks.
 const params=s.documentContext.parameters;
 if(params.documentEdition===undefined)return legacy;
 if(!test||params.documentEdition!==approvedEdition||params.archiveManifestSha!==archiveManifestSha||p.sha256!=='be18ec760b14864306a1c75258f651230303c906b22797cdafbef0ccc512d123'||p.sha256!==s.freeze.legalPackageHash||!params.loopAcceptedProposalPdfHash)throw Error('DOCUMENT_EDITION_MISMATCH');
 const parts:ContractBlock[][]=[[]];
 for(const block of archiveMandate(s,p,kind)){
  if(block.kind==='section')parts.push([]);
  parts.at(-1)!.push(block);
 }
 const bytes=approvedPdf(parts);
 return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
}
