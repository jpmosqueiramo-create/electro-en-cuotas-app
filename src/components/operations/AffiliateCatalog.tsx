'use client';
import Image from 'next/image';
import {AffiliateDirectRequest,AffiliateDirectRequestHistory} from './AffiliateDirectRequest';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { parsePublicCatalogReference } from '@/lib/publicCatalogContract';
import type { PublicOfferReference as CatalogReferencePublic } from '@/lib/catalogOfferProjection';
import {AffiliateProductShare} from './AffiliateProductShare';
const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const money = (v: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
export function AffiliateCatalog() {
  const { user } = useAuth();
  return <CatalogSession key={user?.uid ?? 'anonymous'} />;
}
function CatalogSession() {
  const { user } = useAuth();
  const [direct,setDirect]=useState<{product:CatalogReferencePublic;plan:number}|null>(null),[directRevision,setDirectRevision]=useState(0);
  const [items, setItems] = useState<CatalogReferencePublic[]>([]), [search, setSearch] = useState(''), [error, setError] = useState(''), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false);
  const [term, setTerm] = useState('');
  const [plans, setPlans] = useState<Record<string, string>>({});
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!user) return; setBusy(true); setError('');
    try {
      const r = await fetch('/api/afiliado/catalogo', { cache: 'no-store', signal, headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!r.ok) throw Error(r.status === 403 ? 'Tu cuenta debe estar activa y tener el correo verificado. Consultá a Administración.' : 'No pudimos cargar el catálogo. Reintentá.');
      const body = await r.json(); if (!Array.isArray(body.items)) throw Error('Respuesta de catálogo inválida.');
      const parsed = body.items.map((raw: CatalogReferencePublic) => parsePublicCatalogReference(raw.referenciaId, raw,true));
      if (parsed.some((p: CatalogReferencePublic | null) => !p)) throw Error('Respuesta de catálogo inválida.');
      if (!signal?.aborted) setItems(parsed as CatalogReferencePublic[]);
    } catch (e) { if (!signal?.aborted) { setItems([]); setError(e instanceof Error ? e.message : 'No pudimos cargar el catálogo.'); } }
    finally { if (!signal?.aborted) { setLoaded(true); setBusy(false); } }
  }, [user]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const terms = [...new Set(items.flatMap(product => product.planesPublicados.map(plan => plan.cuotas)))].sort((a, b) => a - b);
  const words = normalize(search).trim().split(/\s+/).filter(Boolean);
  const filtered = items.filter(product => {
    const description = normalize(`${product.nombre} ${product.descripcion}`);
    return words.every(word => description.includes(word)) &&
      (!term || product.planesPublicados.some(plan => String(plan.cuotas) === term));
  });
  if(direct)return <div className="space-y-4"><AffiliateDirectRequest key={direct.product.referenciaId+':'+direct.plan} product={direct.product} plan={direct.plan} onClose={()=>setDirect(null)} onCreated={()=>setDirectRevision(n=>n+1)}/><AffiliateDirectRequestHistory revision={directRevision}/></div>;
  return <section data-testid="affiliate-catalog" className="min-w-0 space-y-4 rounded-3xl border border-border-color bg-surface p-4 text-text-primary shadow-sm sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold text-brand-primary">Catálogo para mis clientes</h2><button type="button" disabled={busy} onClick={() => void load()} className="min-h-11 rounded-xl border border-border-color px-4 font-semibold text-brand-primary disabled:opacity-50">Actualizar catálogo</button></div><p>Consultá los productos y planes publicados para el servicio de gestión de compra. El catálogo está disponible para vendedores afiliados aunque esté oculto en la página pública. Las condiciones están sujetas a la vigencia publicada y al presupuesto aceptado.</p><label className="block space-y-1"><span>Buscar producto</span><input type="search" value={search} onChange={e => setSearch(e.target.value)} className="admin-control min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface p-3 text-text-primary" placeholder="Nombre, marca o modelo" /></label><label className="block text-sm font-semibold text-brand-primary">
    Cantidad de cuotas
    <select className="block min-h-11 w-full rounded-xl border border-border-color bg-surface px-3 sm:max-w-xs" value={term} onChange={event => { setTerm(event.target.value); setPlans({}); }}>
      <option value="">Todos los plazos</option>
      {terms.map(value => <option key={value} value={value}>{value} cuotas</option>)}
    </select>
  </label>{error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}{!loaded && <p role="status">Cargando catálogo…</p>}{loaded && !error && <p role="status">{filtered.length} {filtered.length === 1 ? 'producto disponible' : 'productos disponibles'}</p>}<div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(p => {
    const matchingPlan = p.planesPublicados.find(option => String(option.cuotas) === term);
    const plan = p.planesPublicados.find(option => String(option.cuotas) === plans[p.referenciaId]) ?? matchingPlan ?? p.planesPublicados.find(option => option.cuotas === 12) ?? p.planesPublicados[0];
    return <article key={p.referenciaId} data-affiliate-reference={p.referenciaId} className="min-w-0 space-y-3 rounded-2xl border border-border-color bg-surface p-4 shadow-sm"><div className="relative h-44 w-full rounded-xl bg-background-main"><Image unoptimized fill sizes="(max-width: 640px) 100vw, 320px" src={p.imagenUrls[0]} alt={p.nombre} onError={event=>{if(!event.currentTarget.src.endsWith('/logo-cuenta-hogar-oficial.png'))event.currentTarget.src='/logo-cuenta-hogar-oficial.png';}} className="rounded-lg object-contain p-2" /></div><h3 className="break-words font-bold">{p.nombre}</h3><p className="break-words text-sm text-text-secondary">{p.descripcion}</p>{plan&&<label className="block space-y-1"><span>Plan de cuotas</span><select aria-label={`Plan de ${p.nombre}`} value={String(plan.cuotas)} onChange={e => setPlans(old => ({ ...old, [p.referenciaId]: e.target.value }))} className="admin-control min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface p-2 text-text-primary">{p.planesPublicados.map(option => <option key={option.cuotas} value={option.cuotas}>{option.cuotas} cuotas</option>)}</select></label>}{plan?<p className="text-lg font-bold text-brand-primary">{plan.cuotas} cuotas{p.offer?.plans.some(option=>option.count===plan.cuotas)?'':' estimadas'} de {money(plan.cuotaEstimada)}</p>:<p>Sin cuotas publicadas vigentes. Consultá las condiciones de la ficha.</p>}<AffiliateProductShare id={p.referenciaId} name={p.nombre}/><button type="button" className="mt-3 min-h-11 rounded-xl border border-border-color px-4 font-semibold text-brand-primary disabled:opacity-40" disabled={!plan} onClick={()=>{if(plan)setDirect({product:p,plan:plan.cuotas});}}>Crear solicitud directa</button></article>;
  })}</div>{loaded && !error && !filtered.length && <p>{items.length ? 'No hay productos que coincidan con los filtros.' : 'Todavía no hay productos publicados. Consultá a Administración.'}</p>}<AffiliateDirectRequestHistory revision={directRevision}/></section>;
}
