import '../../public-site.css';
import {cache} from 'react';
import {CatalogDetailUpdates} from '@/components/CatalogDetailUpdates';
import Image from 'next/image';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import CatalogWhatsAppShare from '@/components/CatalogWhatsAppShare';
import {CatalogOffer} from '@/components/CatalogOffer';
import {admin} from '@/lib/firebaseAdmin';
import {readPublicCatalogReference} from '@/lib/publicCatalogReader';
import {catalogQuery} from '@/lib/publicCatalogFilters';
import {catalogPreview} from '@/lib/publicSiteMetadata';

export const dynamic='force-dynamic';

const getProduct = cache(async (id: string) => {
  const product = await readPublicCatalogReference(admin.firestore(), id, true);
  if (!product) notFound();
  return product;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return catalogPreview(await getProduct(id));
}

export default async function ProductOfferPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {id}=await params;
 const filters=await searchParams;
 const query=catalogQuery({get(key){
   const value=filters[key];
   return typeof value==='string'?value:null;
 }});
 const product=await getProduct(id);
 return <main className="public-site"><article className="mx-auto max-w-2xl space-y-4 p-6">
 <CatalogDetailUpdates/><Link href={`/servicio-de-compra${query?"?"+query:""}#productos`}>Volver al catálogo</Link>
 <h1 className="text-2xl font-bold">{product.nombre}</h1>
 <Image unoptimized src={product.imagenUrls[0]} width={640} height={360} alt={product.nombre} className="max-h-72 w-full object-contain"/>
 <p>{product.descripcion}</p><CatalogOffer detail name={product.nombre} id={id} publishedPlans={product.planesPublicados} {...product.offer}/>
 <CatalogWhatsAppShare productId={id} name={product.nombre} />
 </article></main>;
}
