"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, MapPin, X } from "lucide-react";
import { isPostalCode, noDeliveryMessage, type DeliveryDestination, type GetnetSelection } from "@/lib/deliveryZones";

const endpoint = "/api/public/zonas-entrega";
type Status = "idle" | "loading" | "ready" | "checking" | "unavailable" | "changed" | "error";

export function DeliveryCheck({ onVerified, rejectedCP = "", productName, getnet }: {
  onVerified: (destination: DeliveryDestination, whatsapp?: string) => void;
  rejectedCP?: string;
  productName?: string;
  getnet?: GetnetSelection;
}) {
  const [codigoPostal, setPostalCode] = useState(rejectedCP);
  const [options, setOptions] = useState<string[]>([]);
  const [localidad, setLocality] = useState("");
  const [status, setStatus] = useState<Status>(rejectedCP ? "unavailable" : "idle");
  const active = useRef<AbortController | null>(null);
  const title = useId();

  useEffect(() => () => active.current?.abort(), []);

  async function lookup(cp: string) {
    active.current?.abort();
    setPostalCode(cp);
    setLocality("");
    setOptions([]);
    if (!isPostalCode(cp)) { setStatus("idle"); return; }
    const controller = new AbortController();
    active.current = controller;
    setStatus("loading");
    try {
      const response = await fetch(endpoint + "?cp=" + cp, {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw Error();
      const { localidades } = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(localidades) || localidades.some(name => typeof name !== "string" || !name)) throw Error();
      setOptions(localidades);
      if (localidades.length === 1) setLocality(localidades[0]);
      setStatus(localidades.length ? "ready" : "unavailable");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    }
  }

  async function verify() {
    if (!localidad || status !== "ready") return;
    const destination = { codigoPostal, localidad };
    const controller = new AbortController();
    active.current = controller;
    setStatus("checking");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...destination, getnet }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 409) {
        setOptions([]);
        setLocality("");
        setStatus(result.code === "PRODUCT_CHANGED" ? "changed" : "unavailable");
        return;
      }
      if (!response.ok || result.activa !== true) throw Error();
      if (getnet) {
        const url = new URL(result.whatsapp);
        if (url.origin !== "https://wa.me") throw Error();
        onVerified(destination, url.href);
      } else onVerified(destination);
    } catch {
      if (!controller.signal.aborted) {
        setOptions([]);
        setLocality("");
        setStatus("error");
      }
    }
  }

  const checking = status === "checking";
  return (
    <form className="public-form min-w-0" aria-labelledby={title}
      onSubmit={event => { event.preventDefault(); void verify(); }}>
      <div className="space-y-2">
        {productName && <p className="public-kicker">{productName}</p>}
        <h2 id={title}>¿Dónde querés recibir tu producto?</h2>
        <p className="public-copy">Ingresá tu código postal para ver si entregamos en tu localidad.</p>
      </div>
      <label className="min-w-0">Código postal
        <input type="text" inputMode="numeric" autoComplete="postal-code" name="codigoPostal"
          maxLength={4} pattern="[0-9]{4}" required value={codigoPostal} disabled={checking || status === "changed"}
          onChange={event => void lookup(event.target.value.replace(/[^0-9]/g, ""))} />
      </label>
      {options.length > 1 && <label className="min-w-0">Localidad de entrega
        <select className="min-w-0" required name="localidad" disabled={checking} value={localidad}
          onChange={event => setLocality(event.target.value)}>
          <option value="" disabled>Elegí tu localidad</option>
          {options.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>}
      <div role="status" className="empty:hidden">
        {status === "loading" && "Verificando cobertura…"}
        {localidad && <p className="flex items-center gap-2 font-semibold text-emerald-800">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden />Sí, hacemos entregas en {localidad}
        </p>}
      </div>
      {status === "changed" && <div>
        <p role="alert">El producto o sus condiciones cambiaron. Revisá la publicación antes de continuar.</p>
        <button type="button" className="public-link min-h-11" onClick={() => window.location.reload()}>Actualizar página</button>
      </div>}
      {(status === "error" || status === "unavailable") && <div>
        <p role="alert">{status === "error" ? "No pudimos verificar la cobertura. Revisá tu conexión." : noDeliveryMessage}</p>
        <button type="button" className="public-link min-h-11" onClick={() => void lookup(codigoPostal)}>Reintentar</button>
      </div>}
      <button type="submit" className="public-button public-product-button w-full" disabled={!localidad || status !== "ready"}>
        {checking ? "Verificando cobertura…" : "Continuar con la consulta"}
      </button>
    </form>
  );
}

export function DeliverySummary({ destination, onChange, disabled }: {
  destination: DeliveryDestination; onChange: () => void; disabled: boolean;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-xl bg-[var(--public-warm)] px-3 py-2">
    <p className="flex min-w-0 items-center gap-2 font-semibold"><MapPin size={18} aria-hidden className="shrink-0" />
      {destination.localidad} · CP {destination.codigoPostal}
    </p>
    <button type="button" className="public-link min-h-11 text-sm" disabled={disabled} onClick={onChange}>Cambiar destino</button>
  </div>;
}

export function DeliveryWhatsAppButton({ message, getnet, children, ...props }: {
  children: ReactNode; className: string;
  "aria-label"?: string; onMouseEnter?: () => void; onMouseLeave?: () => void;
} & ({ message: string; getnet?: never } | { getnet: GetnetSelection; message?: never })) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  function send(destination: DeliveryDestination, whatsapp?: string) {
    if (getnet) {
      if (!whatsapp) return;
      dialog.current?.close();
      window.location.assign(whatsapp);
      return;
    }
    const address = destination.localidad + " (CP " + destination.codigoPostal + ")";
    const text = message.includes("📍") ? message.replace(/📍[^\n]*/u, () => "📍 Localidad de entrega: " + address)
      : message + "\nLocalidad de entrega: " + address;
    dialog.current?.close();
    window.location.assign("https://wa.me/5491125659686?text=" + encodeURIComponent(text));
  }
  return <>
    <button type="button" {...props} onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{children}</button>
    <dialog ref={dialog} className="public-site public-dialog" style={{ minHeight: 0 }}
      aria-label="Cobertura de entrega" onClose={() => setOpen(false)}>
      <button type="button" className="ml-auto grid size-11 place-items-center" aria-label="Cerrar"
        onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      {open && <DeliveryCheck onVerified={send} getnet={getnet} productName={getnet?.name} />}
    </dialog>
  </>;
}
