export const approvedEdition='V9-cb6a203ac641';
export const archiveManifestSha='91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224';
export function editionBinding(d:object){
 if(!('documentEdition' in d))return {};
 if(d.documentEdition!==approvedEdition||!('developmentPackageId' in d)||d.developmentPackageId!=='loop-consolidated-v9-modalidades')throw Error('DOCUMENT_EDITION_ORIGIN_INVALID');
 return {documentEdition:approvedEdition,archiveManifestSha};
}
