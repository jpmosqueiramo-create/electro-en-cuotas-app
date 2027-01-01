"use client";
import Image from "next/image";
import Link from "next/link";
import { CuentaHogarLogo } from "@/components/CuentaHogarLogo";
import "../public-site.css";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, ArrowLeft } from "lucide-react";
import { fetchPublicCatalogReference } from "@/lib/publicCatalogClient";
import {StoreOffer} from "@/components/StoreOffer";
import { DeliveryCheck, DeliverySummary } from "@/components/DeliveryCheck";
import { DeliveryUnavailable, type DeliveryDestination } from "@/lib/deliveryZones";
import { createPublicSolicitudSender } from "@/lib/publicSolicitudClient";
import type { PublicOfferReference as CatalogReferencePublic } from "@/lib/catalogOfferProjection";

function SolicitarForm() {
  const searchParams = useSearchParams();
  const productoId = searchParams.get("id");
  const sender=useRef<ReturnType<typeof createPublicSolicitudSender>|null>(null);
  const [submitting,setSubmitting]=useState(false);
  const [submitError,setSubmitError]=useState("");

  const [productoData, setProductoData] = useState<CatalogReferencePublic | null>(null);
  const [activeSolImage, setActiveSolImage] = useState<string>("");
  
  // Nombres de los campos requeridos
  const [nombreCompleto, setNombreCompleto] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [destination, setDestination] = useState<DeliveryDestination | null>(null);
  const [rejectedCP, setRejectedCP] = useState("");
  const [necesidad, setNecesidad] = useState("");

  const [referenceState, setReferenceState] = useState("loading");
  const [referenceError, setReferenceError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
    if (controller.signal.aborted) return;
    setProductoData(null); setReferenceError("");
    if (!productoId) { setReferenceState("empty"); return; }
    setReferenceState("loading");
    return fetchPublicCatalogReference(productoId, controller.signal).then(reference => {
      if (controller.signal.aborted) return;

      setProductoData(reference); setReferenceState(reference ? "ready" : "not_found");
      setActiveSolImage(reference?.imagenUrls[0] ?? "");

    }).catch(error => { if (!controller.signal.aborted) { setReferenceState("error"); setReferenceError(error.message); } });
    });
    return () => controller.abort();
  }, [productoId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (productoId && (!productoData || referenceState !== "ready")) return alert("Revisá el producto seleccionado.");
    if(submitting || !destination)return;
    setSubmitting(true);setSubmitError("");
    try {
      sender.current ??= createPublicSolicitudSender('catalog');

      await sender.current({tipo:'consulta_v2',productoNombre:productoData?.nombre||necesidad,...(productoData?{productoId:productoData.referenciaId}:{}),
        nombreCompleto,whatsapp,...destination});
      const mensaje=`Hola, registré una consulta de gestión de compra. Soy ${nombreCompleto} de ${destination.localidad} (CP ${destination.codigoPostal}). Necesito: ${productoData?.nombre||necesidad}.`;
      window.location.href=`https://wa.me/5491125659686?text=${encodeURIComponent(mensaje)}`;
    } catch (error) {
      if (error instanceof DeliveryUnavailable) {
        setRejectedCP(destination.codigoPostal);
        setDestination(null);
      } else setSubmitError(error instanceof Error ? error.message : 'No pudimos confirmar el registro. Reintentá.');
    }
    finally{setSubmitting(false);}
  };

  const catalogLink = productoId ? "/productos#productos" : "/";

  const available = !productoId || (referenceState === "ready" && productoData?.referenciaId === productoId);

  return (
    <main className="public-site pb-12 sm:pb-20">
      <header className="border-b border-[var(--public-line)] bg-white">
        <div className="public-container flex min-h-20 items-center justify-between gap-4">
          <Link href={catalogLink} className="public-link inline-flex min-h-11 items-center gap-2 text-sm">
            <ArrowLeft size={16} aria-hidden="true" />
            {productoId ? "Volver al catálogo" : "Volver al inicio"}
          </Link>
          <Link href="/" className="rounded-full">
            <CuentaHogarLogo className="h-12" />
          </Link>
        </div>
      </header>

      <div className="public-container py-8 sm:py-12">
        {destination && <div className="mb-6 max-w-3xl sm:mb-9">
          <h1>Consultar una compra</h1>
          <p className="public-copy mt-3">
            Contanos qué necesitás y te ayudamos a gestionar la compra. La documentación se solicita después de aceptar un presupuesto.
          </p>
        </div>}

        <div className={productoId
          ? "public-form items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-7"
          : "public-form max-w-2xl"}>
          {productoId && (
            <section aria-label="Producto y precio" className="min-w-0 rounded-2xl border border-[var(--public-line)] bg-white p-4 sm:p-6">
              {referenceState === "loading" && <p role="status">Cargando referencia…</p>}
              {referenceState === "error" && <p role="alert">{referenceError}</p>}
              {referenceState === "not_found" && <p role="alert">Esta referencia ya no está disponible.</p>}
              {productoData && (
                <div className="space-y-5">
                  <div className="flex items-start gap-4">
                    <Image
                      src={activeSolImage || productoData.imagenUrls[0]}
                      alt={productoData.nombre}
                      width={112}
                      height={112}
                      unoptimized
                      className="size-20 shrink-0 rounded-lg border border-[var(--public-line)] bg-white object-contain p-1 sm:size-28"
                      onError={event => {
                        if (!event.currentTarget.src.endsWith("/icono-cuenta-hogar.png")) {
                          event.currentTarget.src = "/icono-cuenta-hogar.png";
                        }
                      }}
                    />
                    <div className="min-w-0 self-center">
                      <p className="public-note">Producto a gestionar</p>
                      <p className="mt-1 break-words text-lg font-semibold">{productoData.nombre}</p>
                    </div>
                  </div>
                  {productoData.imagenUrls.length > 1 && (
                    <div className="flex flex-wrap gap-2" aria-label="Imágenes del producto">
                      {productoData.imagenUrls.map((url, index) => (
                        <button
                          key={index}
                          type="button"
                          aria-label={`Imagen ${index + 1}`}
                          aria-pressed={activeSolImage === url}
                          onClick={() => setActiveSolImage(url)}
                          className="size-11 rounded-lg border border-[var(--public-line)] p-1 aria-pressed:border-[var(--public-black)] aria-pressed:bg-[var(--public-warm)]"
                        >
                          <Image src={url} alt="" width={36} height={36} unoptimized className="size-full object-contain" />
                        </button>
                      ))}
                    </div>
                  )}
                  {productoData.storePrices && <StoreOffer id={productoData.referenciaId} name={productoData.nombre} prices={productoData.storePrices} preview/>}

                </div>
              )}
            </section>
          )}

          {available && (!destination
            ? <section className="order-first min-w-0 rounded-2xl border border-[var(--public-line)] bg-white p-4 sm:p-6 lg:order-last">
                <DeliveryCheck productName={productoData?.nombre} rejectedCP={rejectedCP} onVerified={setDestination} />
              </section>
            : <form onSubmit={handleSubmit} aria-labelledby="contacto-solicitud" className="min-w-0 rounded-2xl border border-[var(--public-line)] bg-white p-4 sm:p-6">
            <h2 id="contacto-solicitud" className="mb-5">Tus datos de contacto</h2>
            <div className="mb-4">
              <DeliverySummary destination={destination} disabled={submitting}
                onChange={() => { setDestination(null); setRejectedCP(""); setSubmitError(""); }} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {!productoId && <label className="sm:col-span-2">Producto o necesidad<input required maxLength={200} value={necesidad} onChange={event => setNecesidad(event.target.value)} /></label>}
              <label className="sm:col-span-2">Nombre y apellido<input required autoComplete="name" maxLength={150} value={nombreCompleto} onChange={event => setNombreCompleto(event.target.value)} /></label>
              <label className="sm:col-span-2">WhatsApp<input required autoComplete="tel" type="tel" maxLength={50} value={whatsapp} onChange={event => setWhatsapp(event.target.value)} /></label>
            </div>

            {submitError && <p role="alert" className="mt-4 text-sm">{submitError}</p>}
            <button disabled={submitting} type="submit" className="public-button public-product-button mt-6 w-full">
              {submitting ? "Registrando solicitud…" : "Enviar consulta y hablar con un asesor"}
              <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
            </button>
          </form>)}
        </div>
      </div>
    </main>
  );
}

export default function SolicitarPage() {
  return (
    <Suspense fallback={<main className="public-site grid place-items-center"><p role="status">Cargando formulario…</p></main>}>
      <SolicitarForm />
    </Suspense>
  );
}
