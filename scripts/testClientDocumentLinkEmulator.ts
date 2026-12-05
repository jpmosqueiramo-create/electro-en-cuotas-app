import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {createCreditCase,png,reviewCommand} from './testCreditReviewV2Emulator';
import {createDocumentLink,inspectDocumentLink,receiveClientFile} from '../src/lib/clientDocumentUpload';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {loadDocumentation} from '../src/lib/budgetAcceptanceV2Server';
import {readCreditReview} from '../src/lib/creditReviewV2Server';

async function main(){
 const db=admin.firestore(),bucket=await getBudgetDocumentationBucket();
 const a=await createCreditCase(),b=await createCreditCase();
 const inspect=(id:string,secret:string)=>db.runTransaction(tx=>inspectDocumentLink(db,tx,id,1,secret));
 await reviewCommand(a.id,"VERIFY_IDENTITY",{evidence:"Verificación documental sintética"});
 const previous=await createDocumentLink(db,a.id,1,'admin');
 const link=await createDocumentLink(db,a.id,1,'admin');
 await assert.rejects(inspect(a.id,previous.secret));
 await assert.rejects(inspect(b.id,link.secret));
 assert.equal((await inspect(a.id,link.secret)).types.length,3);
 await assert.rejects(receiveClientFile(db,bucket,a.id,1,link.secret,'PAYSLIP','nomina.png','image/png',png));
 const upload=()=>receiveClientFile(db,bucket,a.id,1,link.secret,'DNI_FRONT','frente.png','image/png',png);
 await upload();await upload();
 const {documentation}=await loadDocumentation(db,a.id,1);
 assert.equal(documentation.slots.DNI_FRONT.attachments.length,1);
 assert.equal(documentation.slots.DNI_FRONT.attachments[0].uploadedBy,'CLIENT_LINK');
 assert.equal((await inspect(a.id,link.secret)).types.includes('DNI_FRONT'),false);
 assert.equal((await readCreditReview(db,a.id,1)).approved,false);
 await a.r.draft.collection('documentLinks').doc('current').update({expires:Date.now()-1});
 await assert.rejects(inspect(a.id,link.secret));
 assert.equal((await loadDocumentation(db,b.id,1)).documentation.slots.DNI_FRONT.attachments.length,0);
 console.log('Enlace privado: reemplazo, caducidad, aislamiento, alcance, reintento y revisión pendiente verificados.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
