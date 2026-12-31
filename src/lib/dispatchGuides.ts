/** Independent logistics documents. Never a sale, stock movement or fiscal remito. */
export const guideStatuses = ['emitido', 'en_transito', 'entregado', 'anulado'] as const;
export type GuideStatus = typeof guideStatuses[number];
export const guideStatusLabels: Record<GuideStatus, string> = { emitido: 'Emitido', en_transito: 'En tránsito', entregado: 'Entregado', anulado: 'Anulado' };
export interface GuideIssuer { legalName: string; tradeName: string; taxId: string; originAddress: string }
export interface GuideItem { quantity: number; description: string; serialOrNotes: string }
export interface GuideDraft {
  issueDate: string; issuer: GuideIssuer; vehiclePlate: string; driverName: string; driverDni: string;
  clientName: string; clientTaxId: string; destinationAddress: string; destinationCity: string; clientPhone: string;
  supplierName: string; originalRemitoNumber: string; originalRemitoDate: string;
  items: GuideItem[]; notes: string; recipientRef: { collection: 'solicitudes' | 'solicitudes_cuenta'; id: string } | null;
}
export interface DispatchGuide extends GuideDraft {
  id: string; number: string; type: 'REMITO_X_TRASLADO'; status: GuideStatus; revision: number;
  createdAt: string; createdBy: string; updatedAt: string; updatedBy: string; pdfVersion: 1;
}
export interface GuideDefaults { issuer: GuideIssuer; vehiclePlate: string; driverName: string; driverDni: string; revision: number }
export interface GuideRecipient { collection: 'solicitudes' | 'solicitudes_cuenta'; id: string; name: string; taxId: string; address: string; city: string; phone: string }
export class GuideError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new GuideError('Datos inválidos.');
  return value as Record<string, unknown>;
}
export function guideText(value: unknown, label: string, max = 160, required = true) {
  if (typeof value !== 'string') throw new GuideError(`Revisá ${label}.`);
  const text = value.trim().normalize('NFC');
  // The existing Helvetica PDFs support Latin-1. Reject unsupported/control characters instead of corrupting documents.
  if ((required && !text) || text.length > max || /[^\u0020-\u007e\u00a0-\u00ff\n]/u.test(text)) throw new GuideError(`Revisá ${label}: texto inválido o demasiado largo.`);
  return text;
}
export function guideDate(value: unknown, label = 'la fecha') {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new GuideError(`Revisá ${label}.`);
  return value;
}
export function guideToday() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
export function guideId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) throw new GuideError('Identificador de operación inválido.');
  return value;
}
export function guideRevision(value: unknown) {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new GuideError('Revisión inválida.');
  return Number(value);
}
export function parseGuideIssuer(value: unknown): GuideIssuer {
  const v = record(value), taxId = guideText(v.taxId, 'el CUIT', 13).replace(/[- ]/g, '');
  if (!/^\d{11}$/.test(taxId)) throw new GuideError('El CUIT del emisor debe tener 11 dígitos.');
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2], remainder = 11 - weights.reduce((sum, n, i) => sum + n * Number(taxId[i]), 0) % 11;
  if (Number(taxId[10]) !== (remainder === 11 ? 0 : remainder === 10 ? 9 : remainder)) throw new GuideError('Revisá el dígito verificador del CUIT.');
  return { legalName: guideText(v.legalName, 'la razón social'), tradeName: guideText(v.tradeName, 'el nombre comercial'), taxId, originAddress: guideText(v.originAddress, 'el domicilio de origen', 240) };
}
export function parseGuideDraft(value: unknown): GuideDraft {
  const v = record(value), issueDate = guideDate(v.issueDate, 'la fecha de salida'), originalRemitoDate = guideDate(v.originalRemitoDate, 'la fecha del Remito R');
  if (originalRemitoDate > issueDate) throw new GuideError('El Remito R no puede ser posterior a la salida.');
  const vehiclePlate = guideText(v.vehiclePlate, 'la patente', 12).toUpperCase().replace(/[ -]/g, '');
  if (!/^[A-Z0-9]{6,10}$/.test(vehiclePlate)) throw new GuideError('Revisá la patente.');
  const driverDni = guideText(v.driverDni, 'el DNI del chofer', 10).replace(/[. ]/g, '');
  const clientTaxId = guideText(v.clientTaxId, 'el DNI o CUIT del destinatario', 15).replace(/[. -]/g, '');
  if (!/^\d{7,8}$/.test(driverDni) || !/^(?:\d{7,8}|\d{11})$/.test(clientTaxId)) throw new GuideError('Revisá el DNI del chofer y el DNI/CUIT del destinatario.');
  const originalRemitoNumber = guideText(v.originalRemitoNumber, 'el número de Remito R', 40);
  if (!/^\d{4,5}-\d{8}$/.test(originalRemitoNumber)) throw new GuideError('El Remito R debe tener formato 0001-00012345 (punto de emisión de 4 o 5 dígitos).');
  if (!Array.isArray(v.items) || !v.items.length || v.items.length > 50) throw new GuideError('Incluí entre 1 y 50 ítems.');
  const items = v.items.map(raw => { const i = record(raw); if (!Number.isSafeInteger(i.quantity) || Number(i.quantity) < 1 || Number(i.quantity) > 9999) throw new GuideError('La cantidad debe ser un entero entre 1 y 9999.'); return { quantity: Number(i.quantity), description: guideText(i.description, 'la descripción', 240), serialOrNotes: guideText(i.serialOrNotes, 'la serie/observaciones', 240, false) }; });
  let recipientRef: GuideDraft['recipientRef'] = null;
  if (v.recipientRef !== null) { const r = record(v.recipientRef); if (!['solicitudes', 'solicitudes_cuenta'].includes(String(r.collection)) || typeof r.id !== 'string' || !r.id || r.id.includes('/') || r.id.length > 500) throw new GuideError('Referencia de destinatario inválida.'); recipientRef = { collection: r.collection as 'solicitudes' | 'solicitudes_cuenta', id: r.id }; }
  return { issueDate, issuer: parseGuideIssuer(v.issuer), vehiclePlate, driverName: guideText(v.driverName, 'el nombre del chofer'), driverDni, clientName: guideText(v.clientName, 'el destinatario'), clientTaxId, destinationAddress: guideText(v.destinationAddress, 'la dirección de entrega', 240), destinationCity: guideText(v.destinationCity, 'la localidad y provincia'), clientPhone: guideText(v.clientPhone, 'el teléfono', 40, false), supplierName: guideText(v.supplierName, 'el proveedor'), originalRemitoNumber, originalRemitoDate, items, notes: guideText(v.notes, 'las observaciones', 1200, false), recipientRef };
}
export const initialGuideDefaults: GuideDefaults = { issuer: { legalName: 'LOOP GESTIÓN INTEGRAL S.R.L.', tradeName: 'Cuenta Hogar', taxId: '', originAddress: '' }, vehiclePlate: '', driverName: '', driverDni: '', revision: 0 };
export function emptyGuide(defaults: GuideDefaults = initialGuideDefaults): GuideDraft { return { issueDate: guideToday(), issuer: { ...defaults.issuer }, vehiclePlate: defaults.vehiclePlate, driverName: defaults.driverName, driverDni: defaults.driverDni, clientName: '', clientTaxId: '', destinationAddress: '', destinationCity: '', clientPhone: '', supplierName: '', originalRemitoNumber: '', originalRemitoDate: '', items: [{ quantity: 1, description: '', serialOrNotes: '' }], notes: '', recipientRef: null }; }
export function duplicateGuide(guide: DispatchGuide): GuideDraft { return { ...parseGuideDraft(guide), issueDate: guideToday(), issuer: { ...guide.issuer }, items: guide.items.map(i => ({ ...i })) }; }
export function guideNumber(sequence: number) { if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > 99999999) throw new GuideError('Numeración agotada o inválida.', 409); return `X-0001-${String(sequence).padStart(8, '0')}`; }
export function canGuideTransition(from: GuideStatus, to: GuideStatus) { return (from === 'emitido' && ['en_transito', 'entregado', 'anulado'].includes(to)) || (from === 'en_transito' && ['entregado', 'anulado'].includes(to)); }
export function normalizeGuideSearch(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
export function matchesGuide(guide: DispatchGuide, query: string, status: string) { const haystack = normalizeGuideSearch([guide.number, guide.clientName, guide.destinationCity, guide.originalRemitoNumber].join(' ')); return (!status || guide.status === status) && normalizeGuideSearch(query).split(/\s+/).every(word => haystack.includes(word)); }
