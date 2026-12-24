import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {validateIndependentNote,independentPromissoryNotePdf} from '../src/lib/independentPromissoryNote';
export const noteFixture={name:'Persona Ficticia de Prueba',dni:'00000000',address:'Domicilio sintético 123, Localidad de Prueba',amount:'448199,50',issueDate:'2026-12-24',issuePlace:'Localidad de Prueba, Buenos Aires',dueDate:'2027-01-24',paymentPlace:'Lugar de pago sintético 456, Localidad de Prueba'};
function main(){
 const snapshot=JSON.stringify(noteFixture);assert.equal(validateIndependentNote(noteFixture).amountCents,44819950);
 for(const [amount,cents] of [['0,01',1],['1.05',105],['999999999,99',99999999999]] as const)assert.equal(validateIndependentNote({...noteFixture,amount}).amountCents,cents);
 for(const amount of ['0','-1','1.234','1.234,56','1e5','10.999','Infinity','NaN','1000000000',''])assert.throws(()=>validateIndependentNote({...noteFixture,amount}));
 for(const patch of [{dni:'123'},{dni:'12.345.678'},{issueDate:'2026-02-30'},{dueDate:'2026-12-23'},{dueDate:'2027-13-01'},{name:''},{address:''},{paymentPlace:''},{issuePlace:''},{contractId:'not-allowed'},{name:'x\ntexto'},{name:'x'.repeat(121)}])assert.throws(()=>validateIndependentNote({...noteFixture,...patch}));
 const bytes=independentPromissoryNotePdf(noteFixture);assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');assert.equal(JSON.stringify(noteFixture),snapshot);
 const long=independentPromissoryNotePdf({...noteFixture,name:'Nombre '.repeat(17).trim(),address:'Domicilio '.repeat(20).trim(),issuePlace:'Localidad '.repeat(16).trim(),paymentPlace:'Domicilio '.repeat(20).trim(),amount:'999999999,99'});assert(long.length>0);
 mkdirSync('/private/tmp/ch-note-filled',{recursive:true});writeFileSync('/private/tmp/ch-note-filled/synthetic-note.pdf',bytes);writeFileSync('/private/tmp/ch-note-filled/synthetic-note-long.pdf',long);
 console.log('INDEPENDENT_NOTE_VALIDATION_EXACT_CENTS_DATES_LENGTH_NO_LINKS_PDF=PASS');
}
if(process.argv[1]?.endsWith('testIndependentPromissoryNote.ts'))main();
