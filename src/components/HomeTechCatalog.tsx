"use client";

import CatalogWhatsAppShare from "@/components/CatalogWhatsAppShare";
import Header from "@/components/Header";
import PublicConsultationForm from "@/components/PublicConsultationForm";
import {CatalogOffer} from "./CatalogOffer";
import Footer from "@/components/Footer";
import InstagramSection from "@/components/InstagramSection";


import { useEffect, useState, useRef } from "react";
import { createPublicSolicitudSender } from "@/lib/publicSolicitudClient";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import Link from "next/link";
import { watchPublicCatalog } from "@/lib/watchPublicCatalog";
import { fetchPublicCatalog } from "@/lib/publicCatalogClient";
import type { PublicOfferReference as CatalogReferencePublic } from "@/lib/catalogOfferProjection";
import Image from "next/image";
import { ChevronDown } from "lucide-react";

const HOME_CATALOG_BATCH_SIZE = 8;

const bannerSteps = [
  ["Contanos qué buscás", "Te asesoramos por WhatsApp o desde la web."],
  ["Nos encargamos de todo", "Buscamos lo que más te conviene y compramos por vos. ¿Ya compraste? Recibimos tu pedido en nuestro local."],
  ["Coordinamos el envío", "Retiramos tu pedido y acordamos la entrega con vos."],
  ["Recibí en tu casa", "Te lo entregamos y te acompañamos si necesitás asistencia técnica."],
];

export default function HomeTechCatalog() {
  useEffect(() => {
    if (window.location.hash !== "#modelo#modelo") return;

    window.history.replaceState(window.history.state, "", "#modelo");
    document.getElementById("modelo")?.scrollIntoView();
  }, []);

  const [homeCatalogVisible, setHomeCatalogVisible] = useState(false);
  const [productos, setProductos] = useState<CatalogReferencePublic[]>([]);
  const [visibleProductCount, setVisibleProductCount] = useState(HOME_CATALOG_BATCH_SIZE);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");

  // Quick Form State
  const [qfNombre, setQfNombre] = useState("");
  const [qfWhatsapp, setQfWhatsapp] = useState("");
  const [qfLocalidad, setQfLocalidad] = useState("");
  const [qfNecesidad, setQfNecesidad] = useState("");
  const [qfSubmitting, setQfSubmitting] = useState(false);

  const [qfError,setQfError]=useState("");
  const qfSender=useRef<ReturnType<typeof createPublicSolicitudSender>|null>(null);

  // Modal Solicitud de Nueva Localidad
  const localityDialog = useRef<HTMLDialogElement>(null);
  const [locNombre, setLocNombre] = useState("");
  const [locCiudad, setLocCiudad] = useState("");
  const [locTel, setLocTel] = useState("");
  const [locInteres, setLocInteres] = useState("Ambos (Financiación y Envíos)");
  const [locSubmitting, setLocSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/catalogo-visibilidad', {cache:'no-store',signal:controller.signal}).then(async response => {
      if (!response.ok) throw Error('No se pudo consultar el catálogo.');
      const body = await response.json(); if (typeof body.homeVisible !== 'boolean') throw Error('Respuesta de catálogo inválida.');
      if (!body.homeVisible || controller.signal.aborted) return;
      setHomeCatalogVisible(true);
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

  const handleQuickFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qfSubmitting) return;
    setQfSubmitting(true);

    setQfError("");
    try {
      qfSender.current ??= createPublicSolicitudSender('quick');
      await qfSender.current({tipo:'consulta_v2',nombreCompleto:qfNombre,
        whatsapp:qfWhatsapp,localidad:qfLocalidad,productoNombre:qfNecesidad});
      const mensaje=`Hola, quiero consultar opciones para gestionar una compra. Soy ${qfNombre} de ${qfLocalidad}. Necesito: ${qfNecesidad}. Mi WhatsApp es ${qfWhatsapp}.`;
      window.location.href=`https://wa.me/5491125659686?text=${encodeURIComponent(mensaje)}`;
    } catch(error) {
      setQfError(error instanceof Error?error.message:'No pudimos confirmar el registro. Reintentá.');
    } finally {setQfSubmitting(false);}
  };

  const handleSolicitarLocalidad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locSubmitting) return;
    setLocSubmitting(true);

    try {
      await addDoc(collection(db, "solicitudes_localidad"), {
        nombre: locNombre,
        localidad: locCiudad,
        telefono: locTel,
        interes: locInteres,
        fechaCreacion: serverTimestamp()
      });
    } catch (err) {
      console.error("Error al guardar solicitud de localidad:", err);
    } finally {
      const mensaje = `Hola, quiero solicitar que sumen mi localidad a las rutas de Cuenta Hogar. Soy ${locNombre} de ${locCiudad}. Mi interés es: ${locInteres}. Mi contacto es ${locTel}.`;
      const wame = `https://wa.me/5491125659686?text=${encodeURIComponent(mensaje)}`;
      localityDialog.current?.close();
      window.open(wame, "_blank");
      setLocSubmitting(false);
    }
  };

  return (
    <div>
      <Header />
      <main id="contenido" className="public-site public-landing">
        <div className="public-home-banner">
          <Image
            className="public-home-banner-image"
            src="/banner-portada-cuenta-hogar.jpg"
            alt={bannerSteps.map(([title, description]) => title + ". " + description).join(" ")}
            width={2720}
            height={1530}
            sizes="100vw"
            preload
          />
          <details className="public-home-banner-text">
            <summary>Leer los cuatro pasos</summary>
            <ol>
              {bannerSteps.map(([title, description]) => (
                <li key={title}><strong>{title}</strong><p>{description}</p></li>
              ))}
            </ol>
          </details>
        </div>
        <section className="public-hero public-warm">
          <div className="public-container public-split">
            <div className="public-stack">
              <p className="public-kicker">CUENTA HOGAR · Un aliado para las familias</p>
              <h1>Tu hogar cuenta con nosotros.</h1>
              <p className="public-copy">Soluciones integrales para las personas y familias del interior que necesitan gestionar sus compras, recibir sus pedidos y resolver gestiones en Capital Federal.</p>
              <p className="public-copy">Te acercamos alternativas, coordinamos tus compras y organizamos el traslado hasta tu domicilio, dentro de nuestra zona de cobertura.</p>
              <div className="public-actions">
                <a className="public-button" href="https://wa.me/5491125659686?text=Hola%2C%20estuve%20viendo%20la%20web%20de%20Cuenta%20Hogar%20y%20quiero%20recibir%20una%20propuesta.%0A%0ANecesito%20comprar%20un%20producto%20y%20quisiera%20conocer%20las%20alternativas%2C%20c%C3%B3mo%20gestionan%20la%20compra%20y%20la%20entrega%20en%20mi%20localidad.%0A%0A%F0%9F%93%8D%20Mi%20localidad%20es%3A%0A%F0%9F%9B%92%20Producto%20que%20busco%3A%0A%0A%C2%BFMe%20pueden%20orientar%3F" target="_blank" rel="noopener noreferrer">Solicitá una compra</a>
                <Link className="public-button public-button-outline" href="/envios">Conocé Envíos Low Cost</Link>
              </div>
              <p className="public-note">Consulta sin compromiso por WhatsApp.</p>
            </div>
            <div className="public-stack">
              <Image className="public-photo" src="/cuenta-hogar-gestion-de-compra.jpg" alt="Una persona habla por teléfono y revisa documentos junto a electrodomésticos y cajas en Cuenta Hogar" width={2336} height={1752} sizes="(max-width: 767px) 100vw, 50vw" />
              <div className="public-benefits">
                <p className="font-semibold">Búsqueda de alternativas · Compra por mandato · Entrega en tu domicilio</p>
                <p className="public-note">Entrega dentro de las localidades de cobertura. Desde el 25 de noviembre ampliamos la capacidad para productos grandes y sumamos Envíos Low Cost.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="public-section" id="soluciones" aria-labelledby="soluciones-titulo">
          <div className="public-container">
            <div className="public-stack">
              <h2 id="soluciones-titulo">Distintas necesidades. Un mismo aliado.</h2>
              <p className="public-copy">Cuenta Hogar te acompaña antes, durante y después de tus compras.</p>
            </div>
            <div className="public-cards">
              <article className="public-card public-stack">
                <p className="public-kicker">Gestión de compras</p>
                <h3>Todavía no compraste. Te ayudamos a resolverlo.</h3>
                <p className="public-copy">Buscamos alternativas, te presentamos una propuesta y, una vez aceptadas las condiciones, gestionamos la adquisición en tu nombre y por tu cuenta mediante un mandato de compra.</p>
                <ul className="public-service-list">
                  <li>Búsqueda de alternativas.</li>
                  <li>Gestión de compras por mandato.</li>
                  <li>Presentación de las modalidades de pago disponibles.</li>
                  <li>Recepción y traslado del producto.</li>
                  <li>Entrega a domicilio.</li>
                </ul>
                <a className="public-link justify-self-start" href="#contacto">Solicitá una propuesta</a>
              </article>
              <article className="public-card public-stack">
                <p className="public-kicker">Envíos Low Cost</p>
                <h3>Ya compraste. Nosotros organizamos el traslado.</h3>
                <p className="public-copy">Si realizaste una compra en Capital Federal, coordinamos previamente su recepción en nuestro centro logístico y organizamos el traslado hasta tu domicilio dentro de nuestra cobertura.</p>
                <ul className="public-service-list">
                  <li>Recepción coordinada en CABA.</li>
                  <li>Resguardo temporal.</li>
                  <li>Organización de mercadería.</li>
                  <li>Transporte propio.</li>
                  <li>Entrega a domicilio.</li>
                </ul>
                <Link className="public-link justify-self-start" href="/envios">Conocé Envíos Low Cost</Link>
              </article>
            </div>
          </div>
        </section>

        <section className="public-section public-brand-story">
          <div className="public-container public-split">
            <h2>Tu hogar cuenta. Y cuenta con nosotros.</h2>
            <div className="public-stack">
              <p>Sabemos que vivir en el interior no siempre significa tener acceso a las mismas oportunidades de compra que existen en las grandes ciudades.</p>
              <p>Por eso, en Cuenta Hogar trabajamos para acercarte alternativas, acompañarte en tus decisiones y resolver las gestiones que necesitás realizar en Capital Federal.</p>
              <p>Queremos que tengas un lugar al que recurrir, alguien a quien consultar y un equipo con quien contar.</p>
              <p>Más que resolver una compra o un envío, buscamos construir relaciones de confianza que nos permitan acompañar las necesidades de tu hogar.</p>
              <p><strong>Cuenta Hogar. Un aliado para las familias.</strong></p>
            </div>
          </div>
        </section>

        <section className="public-section public-warm" id="modelo">
          <div className="public-container">
            <h2>Cómo funciona el servicio de compra</h2>
            <p className="public-copy mt-3">Estos son los pasos del servicio de gestión de compra por mandato.</p>
            <ol className="public-rows" role="list">
              {[
                ["Elegís el producto", "Podés indicarnos el modelo o compartir un enlace."],
                ["Recibís una propuesta", "Te presentamos las condiciones de adquisición y los servicios incluidos."],
                ["Elegís la modalidad", "Revisás las modalidades disponibles en tu propuesta."],
                ["Autorizás la compra", "Nos das tu autorización expresa antes de la adquisición."],
                ["Gestionamos la adquisición", "Compramos en tu nombre y por tu cuenta."],
                ["Recibimos y trasladamos el producto", "Coordinamos la entrega dentro de la zona cubierta."],
                ["Abonás según lo acordado", "En operaciones en cuotas, abonás la primera en la entrega y las siguientes según el cronograma."],
              ].map(([title, description], index) => (
                <li className="public-row" key={title}>
                  <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <h3>{title}</h3><p>{description}</p>
                </li>
              ))}
            </ol>
            <Link className="public-link" href="/servicio-de-compra">Ver el servicio de compra</Link>
          </div>
        </section>

        {(homeCatalogVisible || catalogError) && (
          <section id="catalogo" className="public-section">
            <div className="public-container public-stack">
              <h2>¿Qué necesitás para tu hogar?</h2>
              <p className="public-copy">Explorá productos de referencia cuya compra podemos gestionar para vos, o consultanos por cualquier otro producto que necesites.</p>
              {catalogError ? <p role="alert">{catalogError}</p> : loading ? (
                <p role="status">Cargando catálogo…</p>
              ) : productos.length ? (
                <div id="catalogo-productos" className="catalog-product-grid">
                  {productos.slice(0, visibleProductCount).map(prod => {
                    return (
                      <article key={prod.referenciaId} data-public-reference={prod.referenciaId} className="public-product">
                        <Image src={prod.imagenUrls[0] || "/logo-cuenta-hogar-oficial.png"} alt={prod.nombre}
                          width={320} height={190} unoptimized
                          onError={event => {
                            if (!event.currentTarget.src.endsWith("/logo-cuenta-hogar-oficial.png")) {
                              event.currentTarget.src = "/logo-cuenta-hogar-oficial.png";
                            }
                          }} />
                        <h3><Link href={`/servicio-de-compra/${encodeURIComponent(prod.referenciaId)}`}>{prod.nombre}</Link></h3>
                        <CatalogOffer name={prod.nombre} id={prod.referenciaId} publishedPlans={prod.planesPublicados} {...prod.offer}/>
                        <CatalogWhatsAppShare productId={prod.referenciaId} name={prod.nombre} />
                        {prod.descripcion && (
                          <details className="public-details">
                            <summary>Características</summary>
                            <p>{prod.descripcion}</p>
                          </details>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : <h3 role="status">Catálogo en actualización</h3>}
              {!loading && !catalogError && productos.length > 0 && (
                <p className="sr-only" role="status">
                  Mostrando {Math.min(visibleProductCount, productos.length)} de {productos.length} productos.
                </p>
              )}
              {visibleProductCount < productos.length && (
                <button
                  type="button"
                  className="public-button public-catalog-more"
                  aria-controls="catalogo-productos"
                  onClick={() => setVisibleProductCount(count => count + HOME_CATALOG_BATCH_SIZE)}
                >
                  Ver más <ChevronDown size={18} aria-hidden="true" />
                </button>
              )}
              <p className="public-note">* Los importes son orientativos y están sujetos a cotización y condiciones contractuales. El plan contempla el reintegro del capital utilizado para la compra y los servicios asociados que correspondan.</p>
              <Link className="public-link justify-self-start" href="/servicio-de-compra#productos">Ver y filtrar todos los productos</Link>
              <a className="public-link justify-self-start" href="#contacto">Consultar por otro producto</a>
            </div>
          </section>
        )}

        <section className="public-section public-warm" id="contacto">
          <div className="public-container public-split">
            <div className="public-stack">
              <h2>Contanos qué estás buscando.</h2>
              <p className="public-copy">Te orientamos sin compromiso. Podés enviarnos un enlace o describir qué necesitás.</p>
            </div>
            <PublicConsultationForm
              name={{ value: qfNombre, onChange: setQfNombre }}
              phone={{ value: qfWhatsapp, onChange: setQfWhatsapp }}
              locality={{ value: qfLocalidad, onChange: setQfLocalidad }}
              product={{ value: qfNecesidad, onChange: setQfNecesidad }}
              submitting={qfSubmitting}
              error={qfError}
              onSubmit={handleQuickFormSubmit}
            />
          </div>
        </section>

        <section className="public-section" id="cobertura">
          <div className="public-container public-split">
            <div className="public-stack">
              <h2>Entrega en tu domicilio</h2>
              <p className="public-copy">Trasladamos las compras desde CABA en recorridos programados. Coordinamos la recepción con vos y hacemos la entrega estándar en la puerta de tu casa dentro de nuestra cobertura.</p>
            </div>
            <div className="public-stack">
              <h3>Localidades de cobertura</h3>
              <ul className="public-location-list" role="list">
                {["Chivilcoy", "Lincoln", "Los Toldos", "O’Brien", "Zavalía"].map(location => <li key={location}>{location}</li>)}
              </ul>
              <p className="public-note">Si tu localidad queda fuera del recorrido, consultanos por tu zona.</p>
              <a className="public-link" href="https://wa.me/5491125659686?text=Hola%2C%20quiero%20consultar%20si%20mi%20localidad%20est%C3%A1%20en%20la%20cobertura%20de%20entrega%20a%20domicilio%20de%20Cuenta%20Hogar.%0A%0AMi%20localidad%20y%20provincia%20son%3A" target="_blank" rel="noopener noreferrer">Consultar cobertura por WhatsApp</a>
              <button type="button" className="public-link justify-self-start cursor-pointer" onClick={() => localityDialog.current?.showModal()}>Solicitar que sumemos tu localidad</button>
            </div>
          </div>
        </section>

        <section className="public-section public-warm">
          <div className="public-container public-split">
            <h2>Una empresa que conecta necesidades con soluciones.</h2>
            <div className="public-stack">
              <p className="public-copy">Cuenta Hogar es una identidad comercial desarrollada por LOOP GESTIÓN INTEGRAL S.R.L., una sociedad argentina dedicada a la gestión integral de servicios, la intermediación comercial y la logística.</p>
              <p className="public-copy">Trabajamos para acercar las oportunidades de Capital Federal a las familias del interior, mediante una propuesta que combina gestión de compras, infraestructura propia, transporte y atención cercana.</p>
              <p className="public-copy">Nuestra filosofía se basa en la confianza, el acompañamiento y el compromiso con las necesidades de cada cliente.</p>
              <Link className="public-link justify-self-start" href="/nosotros">Conocé más sobre nosotros</Link>
            </div>
          </div>
        </section>

        <section className="public-section" id="envios-low-cost">
          <div className="public-container">
            <h2>Dos marcas. Una misma forma de acompañarte.</h2>
            <div className="public-cards">
              <article className="public-card public-stack">
                <h3 className="sr-only">Cuenta Hogar</h3>
                <div className="public-brand-logo">
                  <Image src="/logo-cuenta-hogar-dos-marcas.png" alt="" width={2000} height={2000} />
                </div>
                <p className="public-copy">Soluciones destinadas a las personas y las familias.</p>
                <p><strong>Tu hogar cuenta con nosotros.</strong></p>
              </article>
              <article className="public-card public-stack">
                <h3 className="sr-only">Cuenta Negocio</h3>
                <div className="public-brand-logo">
                  <Image src="/logo-cuenta-negocio-dos-marcas.png" alt="" width={2000} height={2000} />
                </div>
                <p className="public-copy">Soluciones destinadas a comerciantes, profesionales y emprendedores.</p>
                <p><strong>Tu negocio cuenta con nosotros.</strong></p>
                <a className="public-link justify-self-start" href="https://www.cuentanegocio.com.ar/">Conocé Cuenta Negocio</a>
              </article>
            </div>
            <p className="public-note mt-6">LOOP GESTIÓN INTEGRAL S.R.L. opera bajo las marcas Cuenta Hogar y Cuenta Negocio.</p>
          </div>
        </section>

        <dialog ref={localityDialog} className="public-dialog" aria-labelledby="locality-title">
          <div className="public-stack">
            <div className="flex items-start justify-between gap-3">
              <h2 id="locality-title">Sumá tu localidad</h2>
              <button type="button" className="public-link cursor-pointer" onClick={() => localityDialog.current?.close()}>Cerrar</button>
            </div>
            <p className="public-note">Sumamos localidades según el volumen de solicitudes recibidas.</p>
            <form className="public-form" onSubmit={handleSolicitarLocalidad}>
              <label>Nombre<input required value={locNombre} onChange={event => setLocNombre(event.target.value)} /></label>
              <label>Ciudad o localidad<input required value={locCiudad} onChange={event => setLocCiudad(event.target.value)} /></label>
              <label>Teléfono o WhatsApp<input type="tel" required value={locTel} onChange={event => setLocTel(event.target.value)} /></label>
              <label>¿Qué servicio te interesa?
                <select value={locInteres} onChange={event => setLocInteres(event.target.value)}>
                  <option value="Ambos (Financiación y Envíos)">Servicio de compra y envíos</option>
                  <option value="Solo Financiación en Cuotas">Solo servicio de compra</option>
                  <option>Solo Envíos Low Cost desde CABA</option>
                </select>
              </label>
              <button className="public-button" disabled={locSubmitting}>{locSubmitting ? "Enviando…" : "Enviar solicitud de localidad"}</button>
            </form>
          </div>
        </dialog>
        <InstagramSection />
      </main>
      <Footer />
    </div>
  );
}
