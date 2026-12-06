import { createHash } from 'node:crypto';
import { verifyAdminAuth } from '@/lib/adminAuth';
import { admin } from '@/lib/firebaseAdmin';
import { contractHeaders as headers, contractJson } from '@/lib/contractV2Http';
import { supplierKey, supplierTaxId, type CatalogSupplier } from '@/lib/catalogSupplier';

const directory = () => admin.firestore().collection('catalogSuppliers');
const key = (name: string) => createHash('sha256').update(supplierKey(name)).digest('hex');
export async function GET(req: Request) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  const name = new URL(req.url).searchParams.get('name');
  if (name !== null) {
    const supplier = (await directory().doc(key(name)).get()).data();
    return Response.json({supplier: supplier ?? null}, {headers});
  }
  const list = await directory().orderBy('name').get();
  return Response.json({suppliers: list.docs.map(doc => doc.data())}, {headers});
}
export async function POST(req: Request) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  let data: Partial<CatalogSupplier>;
  try { data = await contractJson(req) as Partial<CatalogSupplier>; }
  catch { return Response.json({error:'Revisá los datos del proveedor.'},{status:400,headers}); }
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  const address = typeof data?.address === 'string' ? data.address.trim() : '';
  const taxId = typeof data?.taxId === 'string' && supplierTaxId(data.taxId);
  if (!name || name.length > 200 || !address || address.length > 300 || !taxId || !Number.isSafeInteger(data.revision) || Number(data.revision)<0)
    return Response.json({error:'Completá nombre, dirección y un CUIT válido de 11 dígitos.'},{status:400,headers});
  const ref = directory().doc(key(name));
  const saved = await admin.firestore().runTransaction(async tx => {
    const old = await tx.get(ref);
    if ((old.get('revision') ?? 0) !== data.revision) return null;
    const supplier: CatalogSupplier = {name:old.get('name') ?? name, address, taxId, revision:Number(data.revision)+1};
    tx.set(ref,supplier);
    return supplier;
  });
  return saved ? Response.json({supplier:saved},{headers}) : Response.json({error:'La ficha ya existe o fue actualizada. Volvé a abrirla.'},{status:409,headers});
}
