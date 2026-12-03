"use client";

import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { catalogPlanTerms } from "@/lib/catalogBulkPlans";
import type { WithdrawalPreview } from "@/lib/catalogBulkWithdrawal";
import { Field } from "../references/ReferenceConfigurator";
import { CatalogDialog } from "./CatalogDialog";

const button = "min-h-11 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white disabled:opacity-50";

export function CatalogBulkPublishPlans({ ids, onClose, onPublished }: {
  ids: string[];
  onClose: () => void;
  onPublished: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [term, setTerm] = useState(8);
  const [preview, setPreview] = useState<WithdrawalPreview | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function request(apply: boolean) {
    if (!user || busy || (apply && !preview?.rows.length)) return;
    setBusy(true);
    setError("");
    setCount(null);
    try {
      const response = await fetch("/api/admin/catalogo/retirar-planes", {
        method: "POST",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: apply ? "APPLY" : "PREVIEW", ids, term, digest: apply ? preview?.digest : undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No pudimos completar la acción.");
      if (apply) {
        setCount(data.count);
        setPreview(null);
        await onPublished();
      } else {
        setPreview(data);
      }
    } catch (failure) {
      setPreview(null);
      setError(failure instanceof Error ? failure.message : "No pudimos completar la acción.");
    } finally {
      setBusy(false);
    }
  }

  return <CatalogDialog title="Publicar retiro de planes en lote" onClose={onClose} closeDisabled={busy}>
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Revisá los {ids.length} productos visibles. Se puede retirar un plazo deshabilitado en la ficha si queda al menos otro plan publicado y habilitado. Los importes y condiciones vigentes se conservan.
      </p>
      <Field label="Plazo que querés retirar del catálogo público">
        <select value={term} disabled={busy} className="min-h-11 w-full rounded-xl border border-border-color px-3"
          onChange={event => { setTerm(Number(event.target.value)); setPreview(null); setCount(null); setError(""); }}>
          {catalogPlanTerms.map(value => <option key={value} value={value}>{value} {value === 1 ? "cuota" : "cuotas"}</option>)}
        </select>
      </Field>
      <button type="button" className={button} disabled={busy || !user} onClick={() => void request(false)}>Previsualizar retiro</button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {count !== null && <p role="status" className="text-sm font-semibold">Se retiró el plan de {term} cuotas en {count} productos del catálogo público.</p>}
      {preview && <>
        <p role="status" className="text-sm font-semibold">{preview.rows.length} productos listos para publicar.</p>
        <ul className="max-h-48 space-y-2 overflow-y-auto text-sm">
          {preview.rows.map(row => <li key={row.id} className="break-words">{row.name} · Quedan {row.remaining.join(", ")} cuotas.</li>)}
        </ul>
        {preview.blocked.length > 0 && <details className="text-sm">
          <summary>{preview.blocked.length} productos requieren revisión</summary>
          <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
            {preview.blocked.map(row => <li key={row.id} className="break-words">{row.name} · {row.reason}</li>)}
          </ul>
        </details>}
        <button type="button" className={button} disabled={busy || !preview.rows.length} onClick={() => void request(true)}>
          {busy ? "Procesando…" : `Publicar retiro de ${term} cuotas`}
        </button>
      </>}
    </div>
  </CatalogDialog>;
}
