'use client';

import {useState, type FormEvent} from 'react';

const fields = [
  ['territory', 'Cobertura'],
  ['availability', 'Disponibilidad confirmada'],
  ['legalReference', 'Referencia jurídica'],
  ['fiscalReference', 'Referencia fiscal'],
  ['supplierInvoice', 'Factura del proveedor'],
  ['financialReference', 'Referencia financiera'],
  ['cashReference', 'Respaldo del precio de contado'],
] as const;

export function KanjiPrivateApprovalForm({busy, onSave}: {
  busy: boolean;
  onSave: (evidence: Record<string, FormDataEntryValue>) => Promise<void>;
}) {
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    try {
      await onSave(Object.fromEntries(new FormData(event.currentTarget)));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo registrar la aprobación.');
    }
  }

  return <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border p-4">
    <h3 className="font-semibold">Aprobación privada de 8 cuotas de $3.890</h3>
    <p className="text-sm">Registrá las referencias de los respaldos y los importes fiscales verificados. El registro queda en la vista previa privada.</p>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
      {fields.map(([name, label]) => <label key={name} className="grid gap-1 text-sm">
        {label}<input name={name} required maxLength={300} className="rounded border p-2"/>
      </label>)}
      <label className="grid gap-1 text-sm">Válida hasta<input name="until" type="date" required className="rounded border p-2"/></label>
      <label className="grid gap-1 text-sm">Impuestos del proveedor ($)<input name="supplierIndirectTax" inputMode="decimal" required className="rounded border p-2"/></label>
      <label className="grid gap-1 text-sm">Otros impuestos sobre servicios ($)<input name="otherServiceTaxes" inputMode="decimal" required className="rounded border p-2"/></label>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button type="submit" disabled={busy} className="rounded-xl bg-brand-primary px-4 py-2 font-semibold text-white disabled:opacity-50">
      {busy ? 'Registrando…' : 'Registrar aprobación privada'}
    </button>
  </form>;
}
