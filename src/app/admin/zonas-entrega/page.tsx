"use client";

import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus, RefreshCw } from "lucide-react";
import { AdminNav } from "@/components/AdminNav";
import { useAuth } from "@/components/AuthProvider";
import { compareDestinations, normalizeLocality, type DeliveryZone } from "@/lib/deliveryZones";

const field = "min-h-12 w-full rounded-xl border border-border-color bg-background-main px-3 text-base font-normal";
const button = "admin-control inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";

export default function DeliveryZonesPage() {
  const { user } = useAuth();
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [localidad, setLocalidad] = useState("");
  const [codigoPostal, setCodigoPostal] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const request = useCallback(async (method: string, data?: object, signal?: AbortSignal) => {
    if (!user) throw Error("Volvé a iniciar sesión.");
    const result = await fetch("/api/admin/zonas-entrega", {
      method, cache: "no-store", signal: signal ?? AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await result.json();
    if (!result.ok) throw Error(result.status === 401 || result.status === 403
      ? "Necesitás iniciar sesión como administrador." : body.error);
    return body;
  }, [user]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const result = await request("GET", undefined, signal);
      if (!signal?.aborted) setZones(result.zonas);
    } catch {
      if (!signal?.aborted) setError("No pudimos cargar las zonas. Reintentá con Actualizar.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(zone?: DeliveryZone) {
    if (loading || saving) return;
    setError("");
    setMessage("");
    if (!zone && !normalizeLocality(localidad)) return setError("Ingresá un nombre de localidad válido.");
    setSaving(true);
    try {
      const { zona }: { zona: DeliveryZone } = zone
        ? await request("PATCH", { ...zone, activa: !zone.activa })
        : await request("POST", { localidad, codigoPostal });
      setZones(current => [...current.filter(item =>
        item.codigoPostal !== zona.codigoPostal || item.localidad !== zona.localidad), zona].sort(compareDestinations));
      if (!zone) { setLocalidad(""); setCodigoPostal(""); }
      const result = !zone ? "se agregó en pausa" : zona.activa ? "se activó" : "se pausó";
      setMessage(zona.localidad + " (CP " + zona.codigoPostal + ") " + result + ".");
    } catch (reason) {
      setError(reason instanceof Error && reason.constructor === Error && reason.message
        ? reason.message : "No pudimos confirmar el guardado. Actualizá la lista y reintentá.");
    } finally { setSaving(false); }
  }

  const busy = loading || saving;
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <AdminNav title="Zonas de entrega" subtitle="Solo las localidades activas admiten consultas de productos. Podés activar cada una por separado, aunque compartan código postal." />
      <section className="space-y-4 rounded-2xl border border-border-color bg-surface p-4 shadow-xs sm:p-6">
        <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-brand-primary">
          <MapPin aria-hidden className="size-5 text-brand-secondary" /> Agregar localidad
        </h2>
        <form onSubmit={event => { event.preventDefault(); void save(); }} className="grid items-end gap-4 md:grid-cols-[1fr_12rem_auto]">
          <label className="grid gap-2 text-sm font-semibold">Localidad
            <input className={field} name="localidad" required maxLength={150} value={localidad}
              disabled={saving} onChange={event => setLocalidad(event.target.value)} />
          </label>
          <label className="grid gap-2 text-sm font-semibold">Código postal
            <input className={field} name="codigoPostal" type="text" inputMode="numeric" pattern="[0-9]{4}"
              required maxLength={4} value={codigoPostal} disabled={saving} onChange={event => setCodigoPostal(event.target.value)} />
          </label>
          <button className={button + " min-h-12 bg-brand-primary text-white"} disabled={busy}>
            <Plus aria-hidden size={18} /> Agregar en pausa
          </button>
        </form>
      </section>
      {message && <p className="font-semibold text-brand-primary" role="status">{message}</p>}
      {error && <p className="font-semibold text-[#B42318]" role="alert">{error}</p>}
      <section className="rounded-2xl border border-border-color bg-surface p-4 shadow-xs sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-bold text-brand-primary">Localidades</h2>
          <button type="button" className={button + " border border-border-color"} disabled={busy} onClick={() => void load()}>
            <RefreshCw aria-hidden size={16} /> Actualizar
          </button>
        </div>
        {loading ? <p role="status">Cargando zonas…</p> : zones.length === 0
          ? !error && <p className="text-text-secondary">Todavía no hay localidades cargadas.</p>
          : <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-text-secondary"><tr>
                <th className="py-3">Localidad</th><th>CP</th><th>Estado</th><th className="text-right">Acción</th>
              </tr></thead>
              <tbody>{zones.map(zone => (
                <tr key={zone.codigoPostal + zone.localidad} className="border-t border-border-color">
                  <th scope="row" className="max-w-md py-3 pr-2 font-semibold [overflow-wrap:anywhere]">{zone.localidad}</th>
                  <td className="pr-2 tabular-nums">{zone.codigoPostal}</td>
                  <td><span className={zone.activa ? "font-semibold text-emerald-800" : "text-text-secondary"}>{zone.activa ? "Activa" : "Pausada"}</span></td>
                  <td className="py-2 pl-2 text-right">
                    <button type="button" disabled={busy} onClick={() => void save(zone)}
                      className={button + (zone.activa ? " border border-border-color" : " bg-brand-primary text-white")}>
                      {zone.activa ? "Pausar" : "Activar"}
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>
    </div>
  );
}
