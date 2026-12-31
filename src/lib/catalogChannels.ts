import { calcularPlanReferenciaCatalogo, type CatalogReferencePublic } from "./catalogReference";
import { readCatalogHighlights } from "./catalogHighlights";
import { isPublicReferenceId } from "./publicCatalogContract";
import { readStorePrices } from "./storePrices";
import type { PublicOfferReference } from "./catalogOfferProjection";

function identity(id:string,input:unknown) {
  if(!isPublicReferenceId(id)||!input||typeof input!=="object")return null;
  const r=input as Record<string,unknown>;
  if(r.schemaVersion!==1||r.publicado!==true||r.referenciaId!==id||
    typeof r.nombre!=="string"||!r.nombre.trim()||typeof r.descripcion!=="string"||
    !Array.isArray(r.imagenUrls)||!r.imagenUrls.length||r.imagenUrls.length>4||
    r.imagenUrls.some(v=>typeof v!=="string"||!v.trim()))return null;
  return {referenciaId:id,nombre:r.nombre,descripcion:r.descripcion,imagenUrls:r.imagenUrls.map(String),
    publicado:true,schemaVersion:1 as const};
}

/** Never forward the old offer or signature installments, even for legacy documents. */
export function storefront(id:string,input:unknown):PublicOfferReference|null {
  const item=identity(id,input);
  if(!item)return null;
  const raw=input as Record<string,unknown>;
  const storePrices=readStorePrices(raw.storePrices);
  return {...item,...readCatalogHighlights(raw),planesPublicados:[],
    ...(typeof raw.tipoProducto==="string"&&raw.tipoProducto.trim()?{tipoProducto:raw.tipoProducto.trim().slice(0,100)}:{}),
    ...(storePrices?{storePrices}:{})};
}

export function affiliateReference(id:string,publication:unknown,product?:Record<string,unknown>):CatalogReferencePublic|null {
  const item=identity(id,publication);
  if(!item||!product)return null;
  const cost=product.costoProveedor===undefined?product.costoProducto:product.costoProveedor;
  if(typeof cost!=="number"||!Number.isFinite(cost)||cost<=0)return null;
  const enabled=product.planesActivos as Record<number,unknown>|undefined;
  const factors=product.factoresPlanes as Record<number,unknown>|undefined;
  const planesPublicados:CatalogReferencePublic["planesPublicados"]=[];
  for(let cuotas=2;cuotas<=18;cuotas++){
    if(enabled?.[cuotas]!==true)continue;
    const factor=cuotas===12?3:factors?.[cuotas];
    if(typeof factor!=="number"||!Number.isFinite(factor)||factor<=0)continue;
    try {
      const plan=calcularPlanReferenciaCatalogo({costoProveedor:cost,cuotas,factor});
      planesPublicados.push({cuotas,cuotaEstimada:plan.cuotaExhibidaCatalogo});
    } catch { continue; }
  }
  return planesPublicados.length ? {...item,planesPublicados} : null;
}
