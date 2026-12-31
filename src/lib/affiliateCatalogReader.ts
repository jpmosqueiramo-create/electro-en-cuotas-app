import type { Firestore } from "firebase-admin/firestore";
import { affiliateReference } from "./catalogChannels";
import type { CatalogReferencePublic } from "./catalogReference";

/** Caller must verify activePortalAffiliate before using Admin access. */
export async function readAffiliateCatalog(db:Firestore) {
  const published=await db.collection("catalogo_publico").where("publicado","==",true)
    .select("referenciaId","publicado","schemaVersion","nombre","descripcion","imagenUrls").get();
  const items:CatalogReferencePublic[]=[];
  for(let i=0;i<published.docs.length;i+=100){
    const batch=published.docs.slice(i,i+100);
    const products=await db.getAll(...batch.map(doc=>db.collection("productos").doc(doc.id)),
      {fieldMask:["costoProveedor","costoProducto","factoresPlanes","planesActivos"]});
    for(const [j,doc] of batch.entries()){
      const dto=affiliateReference(doc.id,doc.data(),products[j].data());
      if(dto)items.push(dto);
    }
  }
  return items.sort((a,b)=>a.nombre.localeCompare(b.nombre,"es-AR"));
}
