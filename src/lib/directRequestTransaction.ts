import type {DocumentReference,DocumentSnapshot,Query,Transaction} from 'firebase-admin/firestore';

const isDocument=(value:unknown):value is DocumentReference=>!!value&&typeof value==='object'&&
 'path' in value&&typeof value.path==='string'&&'collection' in value&&typeof value.collection==='function';

/** Full-document reads may be reused only inside ONE transaction attempt.
 * Queries and field-masked reads are never cached. Writes keep Firestore's
 * read-before-write rule, including when a cached document is requested.
 * Call this inside runTransaction's callback so retries get a fresh cache.
 */
export function directRequestTransaction(transaction:Transaction):Transaction {
 const documents=new Map<string,Promise<DocumentSnapshot>>();
 let wrote=false;
 const assertRead=()=>{if(wrote)throw Error('DIRECT_TRANSACTION_READ_AFTER_WRITE');};
 return new Proxy(transaction,{get(target,key){
  if(key==='get')return (ref:DocumentReference|Query)=>{
   assertRead();
   if(!isDocument(ref))return target.get(ref);
   let pending=documents.get(ref.path);
   if(!pending){pending=target.get(ref);documents.set(ref.path,pending);}
   return pending;
  };
  if(key==='getAll')return (...args:Parameters<Transaction['getAll']>)=>{
   assertRead();
   if(!args.length||!args.every(isDocument))return target.getAll(...args);
   const refs=args as DocumentReference[];
   const missing=[...new Map(refs.filter(r=>!documents.has(r.path)).map(r=>[r.path,r])).values()];
   if(missing.length){
    const batch=target.getAll(...missing);
    for(const [index,ref] of missing.entries())documents.set(ref.path,batch.then(rows=>rows[index]));
   }
   return Promise.all(refs.map(ref=>documents.get(ref.path)!));
  };
  if(key==='create'||key==='set'||key==='update'||key==='delete')return (...args:unknown[])=>{
   wrote=true;
   return Reflect.apply(Reflect.get(target,key,target),target,args);
  };
  const value=Reflect.get(target,key,target);
  return typeof value==='function'?value.bind(target):value;
 }});
}
