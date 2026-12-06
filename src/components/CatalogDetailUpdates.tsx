"use client";
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { watchPublicCatalog } from '@/lib/watchPublicCatalog';

export function CatalogDetailUpdates(){
  const router = useRouter();
  useEffect(()=>{
    const controller = new AbortController();
    watchPublicCatalog(()=>router.refresh(),controller.signal);
    return ()=>controller.abort();
  },[router]);
  return null;
}
