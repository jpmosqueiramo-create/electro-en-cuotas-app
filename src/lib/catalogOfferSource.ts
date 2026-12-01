import {contractValueHash} from './contractIntegrityV2';
import type {CatalogReferenceDraft} from './catalogReferenceEditor';

/** The editorial approval is bound to the exact product and tariff revisions. */
export function catalogOfferSource(id:string,draft:CatalogReferenceDraft,revision:number|null,override:number|null){
  return contractValueHash({id,draft,revision,override});
}
