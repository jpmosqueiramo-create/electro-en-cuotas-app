import { KANJI_TARIFF_PRODUCT_ID } from "./productTariff";
import { isDeepStrictEqual } from "node:util";
import type { Firestore } from "firebase-admin/firestore";
import { assertCatalogReferenceId, CatalogPublicationError } from "./catalogPublicationContent";
import { contractValueHash } from "./contractIntegrityV2";
import { storefront } from "./catalogChannels";
import { createCatalogReferenceDraft } from "./catalogReferenceEditor";
import { readCatalogHighlights } from "./catalogHighlights";
import { readStorePrices } from "./storePrices";

export function prepareStorePublication(id:string, raw:Record<string,unknown>) {
  assertCatalogReferenceId(id);
  const draft=createCatalogReferenceDraft(raw);
  const errors:string[]=[];
  if(id===KANJI_TARIFF_PRODUCT_ID)errors.push("Esta referencia está reservada para uso interno.");
  const storePrices=readStorePrices(raw.storePrices);
  if(!storePrices)errors.push("Completá los precios públicos y las condiciones de Visa antes de publicar.");
  if(!draft.nombre||!draft.descripcion)errors.push("Completá el nombre y la descripción.");
  if(!draft.imagenUrls.length||draft.imagenUrls.length>4||draft.imagenUrls.some(url=>!url.trim()))errors.push("Revisá las imágenes.");
  const dto=errors.length ? null : storefront(id,{
    referenciaId:id,publicado:true,schemaVersion:1,nombre:draft.nombre,descripcion:draft.descripcion,
    imagenUrls:draft.imagenUrls,tipoProducto:draft.tipoProducto,storePrices,...readCatalogHighlights(raw)
  });
  return {dto, validation:{valid:!!dto,errors},fingerprint:dto?contractValueHash(dto):null};
}

export async function storePublication(db:Firestore,id:string,expected?:string) {
  assertCatalogReferenceId(id);
  return db.runTransaction(async tx=>{
    const ref=db.doc("catalogo_publico/"+id);
    const [product,current]=await tx.getAll(db.doc("productos/"+id),ref);
    if(!product.exists)throw new CatalogPublicationError(404,"REFERENCE_NOT_FOUND");
    const prepared=prepareStorePublication(id,product.data()!);
    const changed=!prepared.dto||!current.exists||!isDeepStrictEqual(current.data(),prepared.dto);
    if(expected===undefined)return {...prepared,referenciaId:id,hasPublicProjection:current.exists,
      hasUnpublishedChanges:changed,canPublish:!!prepared.dto};
    if(!prepared.dto||!prepared.fingerprint||expected!==prepared.fingerprint)
      throw new CatalogPublicationError(409,"REFERENCE_CHANGED_SINCE_PREVIEW");
    if(changed)tx.set(ref,prepared.dto);
    return {status:changed?"PUBLISHED":"ALREADY_CURRENT",referenciaId:id,fingerprint:expected};
  });
}
