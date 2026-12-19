import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseGuideDraft, guideNumber, canGuideTransition, duplicateGuide, type GuideDraft, type DispatchGuide } from '../src/lib/dispatchGuides';
import { dispatchGuidePdf } from '../src/lib/dispatchGuidePdf';
export const syntheticGuideDraft: GuideDraft = {
  issueDate: '2026-12-18', issuer: { legalName: 'LOOP GESTIÓN INTEGRAL S.R.L.', tradeName: 'Cuenta Hogar', taxId: '30000000007', originAddress: 'Depósito ficticio 123, Ciudad de Prueba' },
  vehiclePlate: 'AA000AA', driverName: 'Chofer Sintético', driverDni: '10000000', clientName: 'Destinatario Sintético', clientTaxId: '20000000', destinationAddress: 'Calle de Prueba 456', destinationCity: 'Lincoln, Buenos Aires', clientPhone: '', supplierName: 'Proveedor Sintético S.A.', originalRemitoNumber: '0001-00012345', originalRemitoDate: '2026-12-17', items: [{ quantity: 2, description: 'Lavarropas automático 8 kg - PRODUCTO FICTICIO', serialOrNotes: 'SERIE-SINTETICA-001' }], notes: 'Documento generado con datos sintéticos para prueba.', recipientRef: null,
};
export function sampleGuide(): DispatchGuide { return { ...structuredClone(syntheticGuideDraft), id: '00000000-0000-4000-8000-000000000001', number: 'X-0001-00000001', type: 'REMITO_X_TRASLADO', status: 'emitido', revision: 1, createdAt: '2026-12-18T12:00:00.000Z', updatedAt: '2026-12-18T12:00:00.000Z', createdBy: 'synthetic', updatedBy: 'synthetic', pdfVersion: 1 }; }
export function runPureGuideTests() {
  assert.deepEqual(parseGuideDraft(syntheticGuideDraft), syntheticGuideDraft);
  for (const patch of [{ issueDate: '2026-02-30' }, { originalRemitoDate: '2026-12-19' }, { originalRemitoNumber: '' }, { supplierName: '' }, { clientName: '' }, { destinationCity: '' }, { vehiclePlate: '' }, { driverName: '' }, { driverDni: 'abc' }, { clientTaxId: '' }, { items: [] }, { items: [{ quantity: -1, description: 'Producto', serialOrNotes: '' }] }, { items: [{ quantity: 1.5, description: 'Producto', serialOrNotes: '' }] }, { notes: 'x'.repeat(1201) }, { notes: 'emoji 🚚' }, { issuer: { ...syntheticGuideDraft.issuer, taxId: '30000000000' } }]) assert.throws(() => parseGuideDraft({ ...syntheticGuideDraft, ...patch }));
  assert.equal(guideNumber(1), 'X-0001-00000001'); assert.throws(() => guideNumber(100000000)); assert.throws(() => guideNumber(-1));
  assert(canGuideTransition('emitido', 'en_transito')); assert(canGuideTransition('en_transito', 'entregado')); assert(!canGuideTransition('anulado', 'emitido')); assert(!canGuideTransition('entregado', 'anulado'));
  const guide = sampleGuide(), copy = duplicateGuide(guide); assert(!('number' in copy)); copy.items[0].quantity = 9; assert.equal(guide.items[0].quantity, 2);
  const dir = '/private/tmp/dispatch-guide-evidence'; mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/original.pdf`, dispatchGuidePdf(guide)); writeFileSync(`${dir}/original-duplicado.pdf`, dispatchGuidePdf(guide, 2));
  const long = { ...guide, issuer: { ...guide.issuer, legalName: 'Nombre largo '.repeat(12), originAddress: 'Dirección extensa '.repeat(12) }, items: Array.from({ length: 50 }, (_, i) => ({ quantity: i + 1, description: `Ítem ${i + 1}: ` + 'Descripción detallada de mercadería sintética. '.repeat(4), serialOrNotes: 'Observaciones de prueba '.repeat(8) })), notes: 'Observaciones adicionales extensas. '.repeat(30) };
  writeFileSync(`${dir}/multipagina.pdf`, dispatchGuidePdf(long, 2)); writeFileSync(`${dir}/anulado.pdf`, dispatchGuidePdf({ ...guide, status: 'anulado' }));
  // Protect exact existing sales/stock renderers and legal resources against accidental edits.
  for (const path of ['src/lib/pdfGenerator.ts', 'src/lib/productionV2/originalPdf.ts', 'src/lib/productionV2/finalPackages.json', 'src/app/admin/productos/page.tsx', 'src/app/api/traslado/route.ts']) assert.equal(readFileSync(path, 'utf8'), execFileSync('git', ['show', `0b6c541b1c9568e609a4a6baafbb5d4eeb3739de:${path}`], { encoding: 'utf8', maxBuffer: 5000000 }));
  console.log('PASS guide validation, dates, quantities, transitions, duplicate isolation; synthetic A4 PDFs generated; existing sales/stock renderers byte-for-byte unchanged.');
}
if (process.argv[1]?.endsWith('testDispatchGuides.ts')) runPureGuideTests();
