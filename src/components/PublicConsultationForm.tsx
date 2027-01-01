"use client";

import { useRef, useState } from "react";
import { DeliveryCheck, DeliverySummary } from "./DeliveryCheck";
import { DeliveryUnavailable, type DeliveryDestination } from "@/lib/deliveryZones";
import { createPublicSolicitudSender } from "@/lib/publicSolicitudClient";

export default function PublicConsultationForm({ channel }: { channel: "quick" | "service-quick" }) {
  const [destination, setDestination] = useState<DeliveryDestination | null>(null);
  const [rejectedCP, setRejectedCP] = useState("");
  const [nombreCompleto, setName] = useState("");
  const [whatsapp, setPhone] = useState("");
  const [productoNombre, setProduct] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const sender = useRef<ReturnType<typeof createPublicSolicitudSender> | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!destination || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      sender.current ??= createPublicSolicitudSender(channel);
      await sender.current({ tipo: "consulta_v2", nombreCompleto, whatsapp, productoNombre, ...destination });
      const intro = channel === "quick" ? "Hola, quiero consultar opciones para gestionar una compra."
        : "Hola, quiero consultar por el Servicio de Compra de Cuenta Hogar.";
      const message = `${intro} Soy ${nombreCompleto} de ${destination.localidad} (CP ${destination.codigoPostal}). Necesito: ${productoNombre}. Mi WhatsApp es ${whatsapp}.`;
      window.location.href = "https://wa.me/5491125659686?text=" + encodeURIComponent(message);
    } catch (reason) {
      if (reason instanceof DeliveryUnavailable) {
        setRejectedCP(destination.codigoPostal);
        setDestination(null);
      } else setError(reason instanceof Error ? reason.message : "No pudimos confirmar el registro. Reintentá.");
    } finally { setSubmitting(false); }
  }

  if (!destination) return <DeliveryCheck rejectedCP={rejectedCP} onVerified={setDestination} />;
  return (
    <form className="public-form" onSubmit={submit} aria-busy={submitting}>
      <DeliverySummary destination={destination} disabled={submitting}
        onChange={() => { setDestination(null); setRejectedCP(""); setError(""); }} />
      <label>Nombre y apellido
        <input required autoComplete="name" maxLength={150} value={nombreCompleto} onChange={event => setName(event.target.value)} />
      </label>
      <label>WhatsApp
        <input type="tel" required autoComplete="tel" maxLength={50} value={whatsapp} onChange={event => setPhone(event.target.value)} />
      </label>
      <label>¿Qué producto estás buscando?
        <textarea required rows={3} maxLength={200} value={productoNombre} onChange={event => setProduct(event.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="public-button justify-self-start" type="submit" disabled={submitting}>
        {submitting ? "Procesando solicitud…" : "Recibir una propuesta por WhatsApp"}
      </button>
    </form>
  );
}
