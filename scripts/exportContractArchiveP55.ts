import {readFileSync,writeFileSync} from 'node:fs';
import {archiveMandate} from '../src/lib/documentArchive/mandate';
import {archiveProposal} from '../src/lib/documentArchive/proposal';
import origin from '../docs/catalogo-economico/paquete-v9-candidato.json';
import type {FinalPackage} from '../src/lib/productionV2/catalog';
const [input,output]=process.argv.slice(2);
const {issued,offered,reference}=JSON.parse(readFileSync(input,'utf8'));
if(issued.personalData.email!=='demo@example.test'||!offered.modalities)throw Error('Solo se admite el expediente sintético de la prueba de emisión.');
const blocks=archiveMandate(issued,origin as FinalPackage,'MANDATE');
const docs=[archiveProposal(offered,reference)];
for(const block of blocks){
 if(docs.length===1||block.kind==='section')docs.push([]);
 docs.at(-1)!.push(block);
}
docs.push(archiveMandate(issued,origin as FinalPackage,'PAGARE'));
if(docs.length!==6)throw Error('Composición documental inesperada.');
writeFileSync(output,JSON.stringify(docs,null,2));
