import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archiveProposal} from '../src/lib/documentArchive/proposal';
import {archiveMandate} from '../src/lib/documentArchive/mandate';
import packageV9 from '../docs/catalogo-economico/paquete-v9-candidato.json';
import type {FinalPackage} from '../src/lib/productionV2/catalog';
import clauses from '../src/lib/productionV2/proposedPackages/loop-consolidated-20261030.json';

const {issued,offered,reference}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const origin=packageV9 as FinalPackage;
const accepted=JSON.parse(issued.documentContext.parameters.modalitiesJson);
assert.deepEqual(offered.modalities,accepted);
const proposal=archiveProposal(offered,reference);
const contract=archiveMandate(issued,origin,'MANDATE');
const note=archiveMandate(issued,origin,'PAGARE');
for(const contents of [proposal,contract]){
 for(const clause of clauses.clauses)assert(contents.some(b=>b.kind==='text'&&b.text===clause.body));
 const table=contents.find(b=>b.kind==='table'&&b.head[0]==='Modalidades y CFTEA');
 assert(table?.kind==='table');
 for(const expected of ['725.000,00','775.500,00','964.500,00','938,333927'])assert(table.body.some(row=>row[1].includes(expected)));
}
assert(contract.some(b=>b.kind==='table'&&b.body.some(row=>row.includes(reference))));
assert.equal(contract.filter(b=>b.kind==='section').length,3);
assert(note.some(b=>b.kind==='text'&&b.text.includes('firma del pagaré')));
assert.doesNotMatch(JSON.stringify([proposal,contract,note]),/CFTEA de prueba|CFTEA simulado|DOCUMENTO DE PRUEBA|SIN VALIDEZ CONTRACTUAL/);
const corrupt=structuredClone(issued);
corrupt.documentContext.parameters.modalitiesJson=JSON.stringify({...accepted,subtotal:accepted.subtotal+1});
assert.throws(()=>archiveMandate(corrupt,origin,'MANDATE'),/MISMATCH/);
console.log('Archivo documental: cláusulas, modalidades, digest de origen y rechazo de subtotal alterado verificados.');
