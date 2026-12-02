"use client";

import { useMemo, useState, type FormEvent } from "react";
import { doc, runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { buildCatalogBulkPlanPatch, catalogPlanTerms, type CatalogBulkPlanChange } from "@/lib/catalogBulkPlans";
import { createCatalogReferenceDraft } from "@/lib/catalogReferenceEditor";
import { Field } from "../references/ReferenceConfigurator";
import { CatalogDialog } from "./CatalogDialog";
import type { Producto } from "./catalogStockTypes";

const fieldStyle = "min-h-11 w-full rounded-xl border border-border-color bg-surface px-3 py-2 text-base";
const buttonStyle = "min-h-11 rounded-xl border border-border-color px-3 text-sm font-semibold disabled:opacity-50";
const batchSize = 100;

type PlanFilter = "all" | "enabled" | "disabled";
type PlanAction = "keep" | "enable" | "disable";

export function CatalogBulkPlanEditor({ products, selectAll, onRefresh, onClose }: {
  products: Producto[];
  selectAll: boolean;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}) {
  const [filterTerm, setFilterTerm] = useState(8);
  const [filter, setFilter] = useState<PlanFilter>("all");
  const [selected, setSelected] = useState(() => new Set(selectAll ? products.map(product => product.id) : []));
  const [terms, setTerms] = useState<number[]>([]);
  const [action, setAction] = useState<PlanAction>("keep");
  const [factorText, setFactorText] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const rows = useMemo(() => products.map(product => ({
    product,
    plans: createCatalogReferenceDraft(product).planesActivos,
  })), [products]);
  const visible = rows.filter(({ plans }) =>
    filter === "all" || plans[filterTerm] === (filter === "enabled")
  );
  const targets = visible.filter(({ product }) => selected.has(product.id));
  const allSelected = visible.length > 0 && targets.length === visible.length;
  const rawFactor = factorText.trim();
  const factor = rawFactor ? Number(rawFactor.replace(",", ".")) : undefined;
  const factorValid = factor === undefined || (
    /^\d+(?:[.,]\d+)?$/.test(rawFactor) && Number.isFinite(factor) && factor > 0
  );
  const canSave = targets.length > 0 && terms.length > 0 && factorValid && (action !== "keep" || factor !== undefined);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving) return;
    const enabled = action === "keep" ? undefined : action === "enable";
    const change: CatalogBulkPlanChange = { terms, enabled, factor };
    const operations = [
      enabled === undefined ? "" : enabled ? "Habilitar planes" : "Deshabilitar planes",
      factor === undefined ? "" : `Asignar factor ${factor.toLocaleString("es-AR", { maximumSignificantDigits: 21 })}`,
    ].filter(Boolean).join(" y ");
    if (!window.confirm(`${operations} para ${targets.length} productos. Plazos en cuotas: ${terms.join(", ")}. ¿Confirmás?`)) return;

    setSaving(true);
    setError("");
    setMessage("");
    let processed = 0;
    let updated = 0;
    try {
      for (let start = 0; start < targets.length; start += batchSize) {
        const group = targets.slice(start, start + batchSize);
        const references = group.map(({ product }) => doc(db, "productos", product.id));
        updated += await runTransaction(db, async transaction => {
          const snapshots = await Promise.all(references.map(reference => transaction.get(reference)));
          let count = 0;
          for (const [index, snapshot] of snapshots.entries()) {
            const data = snapshot.data();
            if (!data) throw new Error(`La referencia ${group[index].product.nombre} ya no está disponible.`);
            const patch = buildCatalogBulkPlanPatch(data, change);
            if (!Object.keys(patch).length) continue;
            transaction.update(snapshot.ref, patch);
            count++;
          }
          return count;
        });
        processed += group.length;
        setMessage(`${processed} de ${targets.length} productos procesados.`);
      }
      setSelected(new Set());
      setMessage(`${updated} productos actualizados. ${processed - updated} ya tenían esos valores.`);
    } catch (failure) {
      setSelected(new Set(targets.slice(processed).map(({ product }) => product.id)));
      const detail = failure instanceof Error ? failure.message : "Reintentá la operación.";
      setMessage("");
      setError(`Se procesaron ${processed} de ${targets.length} productos y quedan ${targets.length - processed} por revisar. ${detail}`);
    } finally {
      await onRefresh();
      setSaving(false);
    }
  }

  return <CatalogDialog title="Editar planes y factores en lote" onClose={onClose} closeDisabled={saving} wide>
    <form onSubmit={save} className="space-y-4">
      <p className="text-sm text-text-secondary">Los cambios se guardan en las fichas privadas. Para retirar plazos deshabilitados del catálogo público, usá «Publicar retiro de planes en lote».</p>
      <fieldset disabled={saving} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plazo para filtrar productos">
            <select className={fieldStyle} value={filterTerm} onChange={event => {
              setFilterTerm(Number(event.target.value));
              setSelected(new Set());
            }}>
              {catalogPlanTerms.map(term => <option key={term} value={term}>{term} {term === 1 ? "cuota" : "cuotas"}</option>)}
            </select>
          </Field>
          <Field label="Estado del plazo">
            <select className={fieldStyle} value={filter} onChange={event => {
              setFilter(event.target.value as PlanFilter);
              setSelected(new Set());
            }}>
              <option value="all">Todos</option>
              <option value="enabled">Habilitado</option>
              <option value="disabled">Deshabilitado</option>
            </select>
          </Field>
        </div>
        <div className="rounded-xl border border-border-color p-3">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="size-5 accent-brand-primary" checked={allSelected}
              disabled={!visible.length} onChange={event => setSelected(new Set(
                event.target.checked ? visible.map(({ product }) => product.id) : []
              ))} />
            Seleccionar todos los resultados ({visible.length})
          </label>
          <p className="text-sm text-text-secondary" role="status">{targets.length} productos seleccionados</p>
          <ul className="mt-2 max-h-52 overflow-y-auto">
            {visible.map(({ product, plans }) => <li key={product.id} className="border-t border-border-color">
              <label className="flex min-h-11 items-center gap-2 py-1 text-sm">
                <input type="checkbox" className="size-5 shrink-0 accent-brand-primary"
                  checked={selected.has(product.id)} onChange={event => {
                    const checked = event.target.checked;
                    setSelected(previous => {
                      const next = new Set(previous);
                      if (checked) next.add(product.id);
                      else next.delete(product.id);
                      return next;
                    });
                  }} />
                <span className="min-w-0 grow break-words">{product.nombre}</span>
                <span className="text-xs text-text-secondary">{plans[filterTerm] ? "Habilitado" : "Deshabilitado"}</span>
              </label>
            </li>)}
          </ul>
          {!visible.length && <p className="mt-2 text-sm text-text-secondary">No hay productos para este filtro.</p>}
        </div>
        <fieldset className="rounded-xl border border-border-color p-3">
          <legend className="px-1 text-sm font-semibold">Plazos a modificar</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-brand-primary" checked={terms.length === catalogPlanTerms.length}
              onChange={event => setTerms(event.target.checked ? [...catalogPlanTerms] : [])} />
            Seleccionar los 18 plazos
          </label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {catalogPlanTerms.map(term => <label key={term} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 shrink-0 accent-brand-primary" checked={terms.includes(term)}
                onChange={event => {
                  const checked = event.target.checked;
                  setTerms(previous => checked ? [...previous, term].sort((a, b) => a - b) : previous.filter(value => value !== term));
                }} />
              {term} {term === 1 ? "cuota" : "cuotas"}
            </label>)}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Habilitación de los planes">
            <select className={fieldStyle} value={action} onChange={event => setAction(event.target.value as PlanAction)}>
              <option value="keep">Mantener el estado actual</option>
              <option value="enable">Habilitar</option>
              <option value="disable">Deshabilitar</option>
            </select>
          </Field>
          <Field label="Nuevo factor para los plazos seleccionados">
            <input className={fieldStyle} inputMode="decimal" placeholder="Vacío para conservar el factor"
              value={factorText} aria-invalid={!factorValid} onChange={event => setFactorText(event.target.value)} />
          </Field>
        </div>
        {!factorValid && <p className="text-sm text-red-700">Ingresá un factor numérico mayor a cero.</p>}
      </fieldset>
      {message && <p role="status" className="text-sm text-brand-primary">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonStyle} disabled={saving} onClick={onClose}>Cerrar</button>
        <button type="submit" className={`${buttonStyle} bg-brand-primary text-white`} disabled={!canSave || saving}>
          {saving ? "Guardando…" : "Aplicar cambios"}
        </button>
      </div>
    </form>
  </CatalogDialog>;
}
