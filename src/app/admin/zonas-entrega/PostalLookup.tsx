"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import type { PostalMatch, PostalResults } from "@/lib/correoArgentino";

export default function PostalLookup({ provincia, localidad, disabled, onChoose }: {
  provincia: string; localidad: string; disabled: boolean; onChoose: (match: PostalMatch) => void;
}) {
  const { user } = useAuth();
  const [results, setResults] = useState<PostalResults | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const token = await user.getIdToken();
        if (controller.signal.aborted) return;
        const query = new URLSearchParams({ provincia, localidad });
        const response = await fetch("/api/admin/zonas-entrega/buscar?" + query, {
          headers: { Authorization: "Bearer " + token }, cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            if (!controller.signal.aborted) setError("Volvé a iniciar sesión como administrador para buscar el CP.");
            return;
          }
          throw Error();
        }
        const data = await response.json();
        if (!Array.isArray(data?.coincidencias)) throw Error();
        if (!controller.signal.aborted) setResults(data);
      } catch {
        if (!controller.signal.aborted) setError("No pudimos consultar Correo Argentino. Podés ingresar el CP a mano.");
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [user, provincia, localidad, retry]);

  if (error) return <div className="flex flex-wrap items-center gap-x-3">
    <p role="alert">{error}</p>
    <button type="button" className="min-h-11 font-semibold text-brand-primary underline"
      disabled={disabled} onClick={() => { setError(""); setRetry(value => value + 1); }}>Reintentar</button>
  </div>;

  if (!results) return <p role="status" className="flex items-center gap-2">
    <Search size={16} aria-hidden /> Buscando en Correo Argentino…
  </p>;
  if (!results.coincidencias.length) return <p role="status">
    Sin coincidencias. Revisá la provincia, probá con parte del nombre o ingresá el CP a mano.
  </p>;

  return <div className="space-y-2">
    <p role="status" className="font-semibold text-brand-primary">
      {results.hayMas ? "Primeras 10 coincidencias. Escribí más letras para acotar la búsqueda." : "Elegí una localidad de Correo Argentino"}
    </p>
    <ul className="max-h-64 divide-y divide-border-color overflow-y-auto rounded-xl border border-border-color">
      {results.coincidencias.map(match => <li key={JSON.stringify(match)}>
        <button type="button" disabled={disabled} onClick={() => onChoose(match)}
          className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-background-main focus-visible:outline-offset-[-3px]">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <strong className="block text-brand-primary">{match.localidad}</strong>
            {match.partido && <span>{match.partido}</span>}
          </span>
          <span className="rounded-lg bg-background-main px-3 py-2 font-semibold tabular-nums text-brand-primary">
            Usar CP {match.codigoPostal}
          </span>
        </button>
      </li>)}
    </ul>
    <p>El CP puede variar por domicilio. Si tenés dudas, verificá la calle y la altura en el sitio del Correo.</p>
  </div>;
}
