"use client";

import { useEffect, useState, useRef } from "react";
import { createPublicSolicitudSender } from "@/lib/publicSolicitudClient";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import Link from "next/link";
import Image from "next/image";
import Header from "@/components/Header";
import PublicConsultationForm from "@/components/PublicConsultationForm";
import Footer from "@/components/Footer";

import InstagramSection from "@/components/InstagramSection";
import {
  Search,
  ArrowRight,
  Truck,
  MapPin,
  CreditCard,
  X,
} from "lucide-react";


export default function PurchaseService() {
  // Los enlaces al catálogo anteriores a la separación usaban un ancla.
  useEffect(() => {
    function openLegacyCatalog() {
      if (window.location.hash === "#productos") {
        window.location.replace("/productos" + window.location.search + "#productos");
      }
    }
    openLegacyCatalog();
    window.addEventListener("hashchange", openLegacyCatalog);
    return () => window.removeEventListener("hashchange", openLegacyCatalog);
  }, []);

  // Quick Form State (#contacto)
  const [qfNombre, setQfNombre] = useState("");
  const [qfWhatsapp, setQfWhatsapp] = useState("");
  const [qfLocalidad, setQfLocalidad] = useState("");
  const [qfNecesidad, setQfNecesidad] = useState("");
  const [qfSubmitting, setQfSubmitting] = useState(false);

  const [qfError,setQfError]=useState("");
  const qfSender=useRef<ReturnType<typeof createPublicSolicitudSender>|null>(null);

  // Modal Solicitud de Nueva Localidad
  const [modalLocalidadOpen, setModalLocalidadOpen] = useState(false);
  const [locNombre, setLocNombre] = useState("");
  const [locCiudad, setLocCiudad] = useState("");
  const [locTel, setLocTel] = useState("");
  const locInteres = "Servicio de Compra";
  const [locSubmitting, setLocSubmitting] = useState(false);

  const handleQuickFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qfSubmitting) return;
    setQfSubmitting(true);

    setQfError("");
    try {
      qfSender.current ??= createPublicSolicitudSender('service-quick');
      await qfSender.current({tipo:'consulta_v2',nombreCompleto:qfNombre,
        whatsapp:qfWhatsapp,localidad:qfLocalidad,productoNombre:qfNecesidad});
      const mensaje=`Hola, quiero consultar por el Servicio de Compra de Cuenta Hogar. Soy ${qfNombre} de ${qfLocalidad}. Necesito: ${qfNecesidad}. Mi WhatsApp es ${qfWhatsapp}.`;
      window.location.href=`https://wa.me/5491125659686?text=${encodeURIComponent(mensaje)}`;
    } catch(error){setQfError(error instanceof Error?error.message:'No pudimos confirmar el registro. Reintentá.');}
    finally{setQfSubmitting(false);}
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
      const mensaje = `Hola, quiero solicitar que sumen mi localidad a la cobertura del Servicio de Compra de Cuenta Hogar. Soy ${locNombre} de ${locCiudad}. Mi contacto es ${locTel}.`;
      const wame = `https://wa.me/5491125659686?text=${encodeURIComponent(mensaje)}`;
      setModalLocalidadOpen(false);
      window.open(wame, "_blank");
      setLocSubmitting(false);
    }
  };

  return (
    <div>

      <Header />
      <main id="contenido" className="public-site">

      <section className="public-hero public-warm">
        <div className="public-container public-split">
          <div className="public-stack">
            <p className="public-kicker">Servicio de compra</p>
            <h1>Gestionamos tu compra en Capital desde tu localidad</h1>
            <p className="public-copy">
              Contanos qué necesitás. Buscamos opciones y te presentamos una propuesta.
              Si la aceptás, gestionamos la compra por mandato y coordinamos la entrega.
            </p>
            <div className="public-actions">
              <a className="public-button" href="#contacto">Solicitar una propuesta</a>
              <a className="public-link" href="#como-funciona">Cómo funciona</a>
            </div>
          </div>
          <Image className="public-photo" src="/cuenta-hogar-gestion-de-compra.jpg"
            alt="Gestión de compras y coordinación de entregas en Cuenta Hogar"
            width={2336} height={1752} sizes="(max-width: 767px) 100vw, 50vw" preload />
        </div>
      </section>

      {/* 3. CÓMO FUNCIONA EL SERVICIO DE COMPRA EN 6 PASOS (#COMO-FUNCIONA) */}
      <section id="como-funciona" className="public-section scroll-mt-20">
        <div className="public-container space-y-12">

          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="inline-block bg-[var(--public-warm)] border border-[var(--public-line)] text-[var(--public-ink)] text-[.875rem] font-bold px-3.5 py-1.5 rounded-md">
              PROCESO TRANSPARENTE
            </span>
            <h2 className="text-3xl sm:text-4xl font-heading font-semibold text-[var(--public-ink)]">
              Cómo funciona el Servicio de Compra
            </h2>
            <p className="text-[var(--public-muted)] text-sm sm:text-base font-sans">
              Un recorrido ordenado de 6 pasos para resolver tu adquisición desde el interior.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                num: "01",
                titulo: "Nos contás qué producto necesitás",
                desc: "Nos indicás el equipo, modelo o marca que necesitás o la necesidad de tu hogar u oficina."
              },
              {
                num: "02",
                titulo: "Buscamos alternativas",
                desc: "Buscamos opciones en Capital Federal según el producto que necesitás."
              },
              {
                num: "03",
                titulo: "Te presentamos una propuesta",
                desc: "Te enviamos las condiciones de la gestión y los importes según el medio de pago elegido."
              },
              {
                num: "04",
                titulo: "Aceptás la propuesta y autorizás la compra mediante mandato",
                desc: "Al aceptar las condiciones, nos otorgás el mandato para realizar la compra en tu nombre en Buenos Aires."
              },
              {
                num: "05",
                titulo: "Gestionamos la adquisición, recepción y control logístico",
                desc: "Con el mandato formalizado, gestionamos la compra. Recibimos e identificamos el producto en CABA (Caracas 1101) y lo preparamos para su traslado."
              },
              {
                num: "06",
                titulo: "Coordinamos el traslado y la entrega a domicilio",
                desc: "Transportamos el producto programadamente y te lo entregamos en la puerta de tu casa."
              }
            ].map((paso, idx) => (
              <div key={idx} className="bg-[var(--public-warm)] border border-[var(--public-line)] p-6 rounded-md space-y-3 hover:border-[var(--public-line)]">
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-md bg-transparent border border-[var(--public-line)] text-[var(--public-ink)] font-black text-sm flex items-center justify-center">
                    {paso.num}
                  </span>
                  <span className="text-[.875rem] text-[var(--public-muted)] font-bold">Etapa 0{idx+1}</span>
                </div>
                <h3 className="text-base font-bold text-[var(--public-ink)] leading-snug">{paso.titulo}</h3>
                <p className="text-[.875rem] text-[var(--public-muted)] font-sans leading-relaxed">{paso.desc}</p>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* 4. BENEFICIOS CONCRETOS DEL SERVICIO DE COMPRA */}
      <section className="public-section">
        <div className="public-container space-y-10">

          <div className="text-center max-w-3xl mx-auto space-y-3">
            <span className="inline-block bg-[var(--public-warm)] border border-[var(--public-line)] text-[var(--public-ink)] text-[.875rem] font-bold px-3.5 py-1.5 rounded-md">
              TODO RESUELTO EN UNA SOLA GESTIÓN
            </span>
            <h2 className="text-3xl sm:text-4xl font-semibold text-[var(--public-ink)] tracking-tight">
              De la búsqueda a la entrega, en una sola gestión.
            </h2>
            <p className="text-sm sm:text-base text-[var(--public-ink)] font-sans leading-relaxed">
              Desde la búsqueda hasta la entrega, coordinamos cada etapa para que puedas resolver tu compra desde el interior sin viajar a Capital.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 items-stretch">

            {/* TARJETA 01 */}
            <div className="bg-[var(--public-warm)] border border-[var(--public-line)] hover:border-[var(--public-line)] p-6 rounded-md space-y-4 duration-200 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[.875rem] font-bold text-[var(--public-ink)] bg-[var(--public-warm)] border border-[var(--public-line)] px-2.5 py-1 rounded-md">
                    01 · MÁS OPCIONES SIN VIAJAR
                  </span>
                  <div className="w-9 h-9 bg-[var(--public-warm)] border border-[var(--public-line)] rounded-md flex items-center justify-center text-[var(--public-ink)]">
                    <Search className="w-4.5 h-4.5" />
                  </div>
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-[var(--public-ink)] leading-snug">
                  Encontrá lo que necesitás en CABA
                </h3>

                <p className="text-[.875rem] sm:text-sm text-[var(--public-ink)] font-sans leading-relaxed pt-1 border-t border-[var(--public-line)]">
                  Buscamos alternativas según lo que necesitás y te presentamos una propuesta para que puedas evaluarla antes de avanzar.
                </p>
              </div>
            </div>

            {/* TARJETA 02 (PROTAGONISMO DESTACADO LIGERAMENTE MAYOR) */}
            <div className="border-2 border-[var(--public-line)] p-6 rounded-md space-y-4 duration-200 flex flex-col justify-between relative overflow-hidden">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[.875rem] font-bold text-[var(--public-ink)] bg-[var(--public-warm)] border border-[var(--public-line)] px-2.5 py-1 rounded-md">
                    02 · PROPUESTA DE COMPRA
                  </span>
                  <div className="w-9 h-9 bg-[var(--public-yellow)] text-[var(--public-black)] rounded-md flex items-center justify-center font-bold">
                    <CreditCard className="w-4.5 h-4.5" />
                  </div>
                </div>

                <h3 className="text-lg sm:text-xl font-semibold text-[var(--public-ink)] leading-snug">
                  Sabés cómo queda antes de decidir
                </h3>

                <p className="text-[.875rem] sm:text-sm text-[var(--public-ink)] font-sans leading-relaxed pt-1 border-t border-[var(--public-line)]">
                  Te presentamos las condiciones y los medios de pago disponibles antes de formalizar la gestión.
                </p>
              </div>
            </div>

            {/* TARJETA 03 */}
            <div className="bg-[var(--public-warm)] border border-[var(--public-line)] hover:border-[var(--public-line)] p-6 rounded-md space-y-4 duration-200 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[.875rem] font-bold text-[var(--public-ink)] bg-[var(--public-warm)] border border-[var(--public-line)] px-2.5 py-1 rounded-md">
                    03 · ENTREGA EN TU DOMICILIO
                  </span>
                  <div className="w-9 h-9 bg-[var(--public-warm)] border border-[var(--public-line)] rounded-md flex items-center justify-center text-[var(--public-ink)]">
                    <Truck className="w-4.5 h-4.5" />
                  </div>
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-[var(--public-ink)] leading-snug">
                  Nos ocupamos de que llegue
                </h3>

                <p className="text-[.875rem] sm:text-sm text-[var(--public-ink)] font-sans leading-relaxed pt-1 border-t border-[var(--public-line)]">
                  Coordinamos la recepción, el traslado y la entrega en tu domicilio dentro de las localidades de cobertura.
                </p>
              </div>
            </div>

          </div>

        </div>
      </section>

      {/* 5. COBERTURA DE ENTREGAS */}
      <section className="public-section">
        <div className="max-w-5xl mx-auto px-6 text-center space-y-8">

          <div className="space-y-3 max-w-2xl mx-auto">
            <span className="inline-block bg-[var(--public-warm)] border border-[var(--public-line)] text-[var(--public-ink)] text-[.875rem] font-bold px-3.5 py-1.5 rounded-md">
              ENTREGAS PROGRAMADAS
            </span>
            <h2 className="text-3xl sm:text-4xl font-heading font-semibold text-[var(--public-ink)]">
              Cobertura en el Interior
            </h2>
            <p className="text-[var(--public-muted)] text-sm font-sans">
              Realizamos entregas directa en las siguientes localidades y zonas de influencia:
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {["Lincoln", "Zavalía", "Los Toldos", "Chivilcoy", "O'Brien"].map((loc) => (
              <div key={loc} className="bg-[var(--public-warm)] border border-[var(--public-line)] p-4 rounded-md text-center space-y-1">
                <MapPin className="w-4 h-4 text-[var(--public-ink)] mx-auto" />
                <p className="font-bold text-[var(--public-ink)] text-sm">{loc}</p>
                <p className="text-[.875rem] text-[var(--public-muted)]">Entrega en domicilio</p>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <button
              onClick={() => setModalLocalidadOpen(true)}
              className="inline-flex items-center gap-2 text-[.875rem] font-bold text-[var(--public-ink)] hover:underline bg-[var(--public-warm)] border border-[var(--public-line)] px-4 py-2 rounded-md"
            >
              <span>¿Tu localidad todavía no está en nuestra cobertura? Consultanos →</span>
            </button>
          </div>

        </div>
      </section>

      <section className="public-section" aria-labelledby="presencia-local-titulo">
        <div className="public-container">
          <div className="public-delivery-feature">
            <div className="public-stack">
              <h2 id="presencia-local-titulo">Entregas y presencia local</h2>
              <p className="public-copy">
                Coordinamos el traslado hasta tu domicilio. Nuestros vendedores afiliados en tu localidad te acompañan antes, durante y después de la entrega.
              </p>
              <div className="public-actions">
                <a href="#contacto" className="public-button">
                  Consultá por tu compra <ArrowRight aria-hidden="true" className="size-4" />
                </a>
              </div>
            </div>
            <Image
              className="public-delivery-photo"
              src="/servicio-compra-presencia-local.png"
              alt="Dos personas se dan la mano frente a una casa, con la camioneta de Cuenta Hogar al fondo"
              width={1698}
              height={926}
              sizes="(max-width: 767px) calc(100vw - 76px), (max-width: 1164px) 55vw, 615px"
            />
          </div>
        </div>
      </section>

      {/* 7. FORMULARIO PRINCIPAL DE SOLICITUD DE COMPRA (#CONTACTO) */}
      <section id="contacto" className="public-section public-warm">
        <div className="public-container public-split">
          <div className="public-stack">
            <h2>Contanos qué estás buscando.</h2>
            <p className="public-copy">Te orientamos sin compromiso. Completá estos datos para consultar por WhatsApp sobre la compra que querés gestionar.</p>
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

            {/* 7. SECCIÓN PREGUNTAS FRECUENTES (SERVICIO DE COMPRA) */}
      <section id="preguntas-frecuentes" className="public-section scroll-mt-20">
        <div className="max-w-4xl mx-auto px-6 space-y-10">

          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="inline-block bg-transparent border border-[var(--public-line)] text-[var(--public-ink)] text-[.875rem] font-bold px-3.5 py-1.5 rounded-md">
              PREGUNTAS FRECUENTES · SERVICIO DE COMPRA
            </span>
            <h2 className="text-3xl font-heading font-semibold text-[var(--public-ink)]">
              Respuestas claras antes de solicitar tu propuesta
            </h2>
            <p className="text-[var(--public-muted)] text-sm font-sans">
              Conocé en detalle cómo funciona la gestión por mandato y las condiciones del servicio.
            </p>
          </div>

          <div className="space-y-4">
            {[
              {
                q: "¿Pedir una propuesta me obliga a avanzar?",
                a: "No. Primero conocés los precios y las condiciones de pago. Si decidís avanzar, recién entonces formalizamos la gestión mediante mandato."
              },
              {
                q: "¿Cómo pido el link de Getnet?",
                a: "Elegí el producto y tocá Pedir link por WhatsApp. Confirmamos disponibilidad, importe y entrega antes de enviarte el enlace de pago para esa compra."
              },
              {
                q: "¿Dónde ingreso los datos de mi tarjeta?",
                a: "Solo en la página de pago de Getnet. Verificá que el total y las tres cuotas con Visa coincidan con lo acordado. Nunca envíes datos de tarjeta por WhatsApp."
              },
              {
                q: "¿Qué pasa si el producto que elegí se queda sin stock?",
                a: "Buscamos una alternativa y te presentamos una nueva propuesta antes de avanzar. Si habías abonado una seña y finalmente no se concreta la operación, se reintegra el 100% de ese importe."
              },
              {
                q: "¿Cuánto demora una compra?",
                a: "Estimamos aproximadamente 7 días corridos desde que se confirma la operación hasta la entrega. El plazo es estimativo y puede variar según la disponibilidad del producto, el proveedor y la coordinación logística."
              },
              {
                q: "¿Quién se hace cargo de la garantía?",
                a: "Los bienes alcanzados por la garantía legal conservan esa protección, incluidos los usados. Podés consultar las condiciones de garantía y los canales de reclamo en los términos de contratación. La asistencia logística técnica del mandato tiene el alcance indicado en cada modalidad."
              },
              {
                q: "¿Qué incluye el acompañamiento técnico de Cuenta Hogar?",
                a: "Cuando corresponde, retiramos el equipo en el domicilio del comprador/tomador del servicio, lo trasladamos al servicio técnico indicado y posteriormente realizamos el traslado de regreso. Cuenta Hogar no es responsable por los tiempos de reparación o demora del servicio técnico oficial o asignado."
              },
              {
                q: "¿Pueden revisar el producto antes de traerlo al interior?",
                a: "Sí. Si lo solicitás y coordinás previamente, podemos realizar una verificación visual para detectar posibles daños evidentes antes del traslado. Esta revisión no reemplaza una inspección técnica ni la garantía del producto."
              }
            ].map((faq, idx) => (
              <details key={faq.q} name="purchase-faq" open={idx === 0} className="public-details">
                <summary>{faq.q}</summary>
                <p>{faq.a}</p>
              </details>
            ))}
          </div>

        </div>
      </section>

{/* 8. PEQUEÑO CROSS-SELL BREVE A ENVÍOS LOW COST */}
      <section className="public-section">
        <div className="max-w-4xl mx-auto px-6 text-center space-y-4">
          <span className="text-[.875rem] font-bold text-[var(--public-ink)] block">
            ¿YA COMPRASTE POR TU CUENTA EN CABA?
          </span>
          <h3 className="text-2xl font-bold text-[var(--public-ink)]">
            Conocé nuestro servicio de Envíos Low Cost
          </h3>
          <p className="text-sm text-[var(--public-muted)] max-w-xl mx-auto leading-relaxed">
            Si ya compraste tu mercadería directamente en locales o distribuidores de Buenos Aires y solo necesitás el punto de recepción y el traslado a tu localidad, descubrí Envíos Low Cost.
          </p>
          <div className="pt-2">
            <Link
              href="/envios"
              className="inline-flex items-center gap-2 bg-[var(--public-warm)] hover:bg-[var(--public-warm)] text-[var(--public-ink)] border border-[var(--public-line)] text-[.875rem] font-semibold px-6 py-3.5 rounded-md"
            >
              <span>Conocer Envíos Low Cost</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* MODAL SOLICITAR NUEVA LOCALIDAD */}
      {modalLocalidadOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[var(--public-warm)] border border-[var(--public-line)] rounded-md max-w-md w-full p-6 space-y-6 relative">
            <button
              onClick={() => setModalLocalidadOpen(false)}
              className="absolute top-4 right-4 text-[var(--public-muted)] hover:text-[var(--public-ink)]"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="space-y-2">
              <h3 className="text-xl font-bold text-[var(--public-ink)]">Consultar por Mi Localidad</h3>
              <p className="text-[.875rem] text-[var(--public-muted)]">
                Dejanos tus datos y la ciudad donde necesitás cobertura. Te avisaremos apenas incorporemos la ruta.
              </p>
            </div>

            <form onSubmit={handleSolicitarLocalidad} className="space-y-4">
              <div>
                <label className="block text-[.875rem] font-bold text-[var(--public-muted)] mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={locNombre}
                  onChange={e => setLocNombre(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full bg-[var(--public-warm)] border border-[var(--public-control-border)] text-[var(--public-ink)] text-[.875rem] rounded-md p-3"
                />
              </div>

              <div>
                <label className="block text-[.875rem] font-bold text-[var(--public-muted)] mb-1">Localidad y Provincia *</label>
                <input
                  type="text"
                  required
                  value={locCiudad}
                  onChange={e => setLocCiudad(e.target.value)}
                  placeholder="Ej. Pehuajó, Buenos Aires"
                  className="w-full bg-[var(--public-warm)] border border-[var(--public-control-border)] text-[var(--public-ink)] text-[.875rem] rounded-md p-3"
                />
              </div>

              <div>
                <label className="block text-[.875rem] font-bold text-[var(--public-muted)] mb-1">Teléfono / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={locTel}
                  onChange={e => setLocTel(e.target.value)}
                  placeholder="Ej. 2396 456789"
                  className="w-full bg-[var(--public-warm)] border border-[var(--public-control-border)] text-[var(--public-ink)] text-[.875rem] rounded-md p-3"
                />
              </div>

              <button
                type="submit"
                disabled={locSubmitting}
                className="w-full bg-[var(--public-yellow)] hover:bg-[#f2c300] text-[var(--public-black)] font-bold text-[.875rem] py-3.5 rounded-md disabled:opacity-50"
              >
                {locSubmitting ? "Enviando..." : "Solicitar incorporación por WhatsApp"}
              </button>
            </form>

          </div>
        </div>
      )}

      <InstagramSection />
      </main>
      <Footer />

    </div>
  );
}
