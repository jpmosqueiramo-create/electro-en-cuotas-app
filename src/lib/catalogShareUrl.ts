import {publicSiteOrigin} from './publicSiteMetadata';
import {isPublicReferenceId} from './publicCatalogContract';
export function catalogShareUrl(id:string){
 if(!isPublicReferenceId(id))throw Error('Producto no disponible.');
 return new URL('/servicio-de-compra/'+encodeURIComponent(id),publicSiteOrigin).href;
}
