"use client";

import { catalogHighlights } from "@/lib/catalogHighlights";
import CatalogWhatsAppShare from "@/components/CatalogWhatsAppShare";
import { catalogProductType } from "@/lib/catalogProductType";
import { catalogBrand, catalogQuery, catalogSortOptions, filterPublicCatalog, sortedCatalogValues } from "@/lib/publicCatalogFilters";
import { usePublicCatalogQuery } from "./usePublicCatalogQuery";
import {StoreOffer} from "./StoreOffer";
import { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { watchPublicCatalog } from "@/lib/watchPublicCatalog";
import { fetchPublicCatalog } from "@/lib/publicCatalogClient";
import type { PublicOfferReference as CatalogReferencePublic } from "@/lib/catalogOfferProjection";

const catalogBanner = "/banner-productos-cuenta-hogar.webp";

export default function PublicCatalog() {
  const [productos, setProductos] = useState<CatalogReferencePublic[]>([]);
  const [galleryImages, setGalleryImages] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [catalogVisible, setCatalogVisible] = useState(false);

  // Filtros de búsqueda
  const { params, changeFilter } = usePublicCatalogQuery();

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/catalogo-visibilidad', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('No se pudo consultar el catálogo.');
      const body = await response.json();
      if (typeof body.homeVisible !== 'boolean') throw Error('Respuesta de catálogo inválida.');
      if (!body.homeVisible || controller.signal.aborted) return;
      setCatalogVisible(true);
      let sequence = 0;
      const refresh = async () => {
        const version = ++sequence;
        const items = await fetchPublicCatalog(controller.signal);
        if (!controller.signal.aborted && version === sequence) { setProductos(items); setCatalogError(""); }
      };
      watchPublicCatalog(()=>{ void refresh().catch(()=>{}); },controller.signal);
      await refresh();
    }).catch(error => {
      if (!controller.signal.aborted) setCatalogError(error instanceof Error ? error.message : "No pudimos cargar las referencias.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);


  useEffect(() => {
    if (catalogVisible && window.location.hash === "#productos") {
      document.getElementById("productos")?.scrollIntoView();
    }
  }, [catalogVisible]);

  const tipos = sortedCatalogValues(productos.map(catalogProductType));
  const marcas = sortedCatalogValues(productos.map(catalogBrand));
  const sortOptions = catalogSortOptions(productos);
  const query = catalogQuery(params);
  const availableHighlights = catalogHighlights.filter(({key}) => productos.some(product => product[key]));
  const selectedHighlight = availableHighlights.find(({key}) => params.get("seleccion") === key);
  const effectiveParams = new URLSearchParams(query);
  if (!selectedHighlight) effectiveParams.delete("seleccion");
  const productosFiltrados = filterPublicCatalog(productos, effectiveParams);
  const highlightGroups = availableHighlights
    .filter(({key}) => !selectedHighlight || selectedHighlight.key === key)
    .map(group => ({...group, products: productosFiltrados.filter(product => product[group.key])}))
    .filter(group => group.products.length);
  const remainingProducts = productosFiltrados.filter(product => !highlightGroups.some(({key}) => product[key]));

  return (
    <main id="contenido" className="public-site">

      <div className="store-banner">
        <div className="store-banner-copy">
          <Image
            src={catalogBanner}
            width={2172}
            height={724}
            alt="Equipá tu casa con Cuenta Hogar. Contás con nosotros."
            fetchPriority="high"
            unoptimized
          />
          <a className="store-banner-link" href="#productos">
            <span className="sr-only">Ver productos</span>
          </a>
        </div>
        <div className="store-banner-products" aria-hidden="true" />
      </div>

      <section className="store-intro">
        <div className="public-container">
          <div><h1>Catálogo de productos</h1>
          <p>Un pago, transferencia o 3 cuotas con Visa a través de Getnet.</p></div>
          <Link className="public-link" href="/servicio-de-compra#contacto">Consultar por otro producto</Link>
        </div>
      </section>

      {!catalogVisible && (
        <p id="productos" className="public-container py-12" role={catalogError ? "alert" : "status"}>
          {catalogError || (loading ? "Cargando catálogo…" : "El catálogo no está disponible en este momento.")}
        </p>
      )}
      {catalogVisible && <section id="productos" data-testid="public-catalog" className="public-section">
        <div className="public-container space-y-8">

          <h2 className="sr-only">Buscá por producto, categoría o marca</h2>
          {!!availableHighlights.length && (
            <div className="catalog-highlight-filters" role="group" aria-label="Selecciones del catálogo">
              <button type="button" aria-pressed={!selectedHighlight} onClick={() => changeFilter("seleccion", "")}>Todos los productos</button>
              {availableHighlights.map(({key, label}) => (
                <button type="button" key={key} aria-pressed={params.get("seleccion") === key}
                  onClick={() => changeFilter("seleccion", key)}>{label}</button>
              ))}
            </div>
          )}
          <div className="catalog-browser">
            <div className="catalog-results-toolbar">
              <label>
                Buscar
                <input type="search" value={params.get("q") ?? ""} maxLength={120}
                  onChange={event => changeFilter("q", event.target.value)}
                  placeholder="Buscar por producto, marca o tipo..." />
              </label>
              <label className="catalog-type-filter">
                Categoría
                <select aria-label="Filtrar por tipo de producto" value={params.get("tipo") ?? ""}
                  onChange={event => changeFilter("tipo", event.target.value)}>
                  <option value="">Todas</option>
                  {tipos.map(tipo => <option key={tipo}>{tipo}</option>)}
                </select>
              </label>
              <label>
                Marca
                <select value={params.get("marca") ?? ""} onChange={event => changeFilter("marca", event.target.value)}>
                  <option value="">Todas las marcas</option>
                  {marcas.map(marca => <option key={marca}>{marca}</option>)}
                </select>
              </label>
              <label>
                Ordenar por
                <select value={params.get("orden") ?? ""} onChange={event => changeFilter("orden", event.target.value)}>
                  {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <div className="catalog-results-summary">
                <p role="status">{!loading && !catalogError && `${productosFiltrados.length} ${productosFiltrados.length === 1 ? "producto" : "productos"}`}</p>
                {query && <button type="button" className="public-link text-sm" onClick={() => changeFilter()}>
                  Limpiar filtros
                </button>}
              </div>
            </div>
            <aside className="catalog-categories" aria-labelledby="catalog-categories-title">
              <h3 id="catalog-categories-title">Categorías</h3>
              <ul>
                {["", ...tipos].map(tipo => (
                  <li key={tipo}>
                    <button type="button" aria-pressed={(params.get("tipo") ?? "") === tipo}
                      onClick={() => changeFilter("tipo", tipo)}>
                      {tipo || "Todos los productos"}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <div className="catalog-results">

              {/* LISTADO DE PRODUCTOS */}
              {catalogError ? <p role="alert" className="p-6 text-center">{catalogError}</p> : loading ? (
                <div className="py-16 text-center text-[var(--public-muted)] text-sm">
                  Cargando opciones disponibles...
                </div>
              ) : productosFiltrados.length === 0 ? (
                <div className="py-16 bg-[var(--public-warm)] border border-[var(--public-line)] rounded-md text-center space-y-4 max-w-md mx-auto p-8">
                  <ShoppingBag className="w-8 h-8 text-[var(--public-ink)] mx-auto" />
                  <p className="text-sm text-[var(--public-ink)] font-bold">¿No encontrás lo que buscás?</p>
                  <p className="text-[.875rem] text-[var(--public-muted)]">
                    Podemos gestionar la compra de cualquier producto que necesites en Capital Federal.
                  </p>
                  <Link href="/servicio-de-compra#contacto" className="btn-primary text-[.875rem] inline-flex items-center gap-2 px-6 py-3 rounded-xl">
                    Solicitar una compra personalizada
                  </Link>
                </div>
              ) : (
                [...highlightGroups, ...(remainingProducts.length ? [{key: "all", label: "", products: remainingProducts}] : [])].map(group => (
                  <div key={group.key} className="catalog-highlight-group" data-highlight={group.key}>
                    {group.label && <h3>{group.label}</h3>}
                    <div className="catalog-product-grid">
                      {group.products.map((prod) => {

                        return (
                          <div data-public-reference={prod.referenciaId} key={prod.referenciaId} className="bg-[var(--public-warm)] border border-[var(--public-line)] rounded-md overflow-hidden hover:border-[var(--public-line)] flex flex-col justify-between group">

                            <div>
                              <div className="relative aspect-3/2 bg-[var(--public-warm)] overflow-hidden flex items-center justify-center p-4">
                                <Image width={400} height={300} unoptimized
                                  src={galleryImages[prod.referenciaId] || prod.imagenUrls[0] || "/logo-cuenta-hogar-oficial.png"}
                                  alt={prod.nombre}
                                  className="w-full h-full object-contain duration-500"
                                  onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/logo-cuenta-hogar-oficial.png"; }}
                                />
                              </div>

                              {prod.imagenUrls.length > 1 && <div className="flex flex-wrap gap-2 px-4 pt-3">{prod.imagenUrls.map((url, index) => <button type="button" key={index} aria-label={`Imagen ${index + 1} de ${prod.nombre}`} onClick={() => setGalleryImages(value => ({ ...value, [prod.referenciaId]: url }))} className="min-h-11 min-w-11 rounded border border-[var(--public-line)] p-1"><Image width={36} height={36} unoptimized src={url} alt="" className="h-9 w-9 object-contain" /></button>)}</div>}
                              <div className="p-2 sm:p-3 space-y-2">
                                <h3 className="text-base font-bold text-[var(--public-ink)] leading-snug">
                                  <Link href={`/productos/${encodeURIComponent(prod.referenciaId)}${query ? "?" + query : ""}`}>{prod.nombre}</Link>
                                </h3>


                                <StoreOffer name={prod.nombre} id={prod.referenciaId} prices={prod.storePrices}/>
                                <CatalogWhatsAppShare productId={prod.referenciaId} name={prod.nombre} />
                                {prod.descripcion && (
                                  <details className="public-details"><summary>Características</summary><p>{prod.descripcion}</p></details>
                                )}

                              </div>

                            </div>

                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>}
    </main>
  );
}
