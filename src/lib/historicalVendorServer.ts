import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { meEsBasisPointsValido, type LedgerComisionMovimiento } from './commissionsEngine';
import { historicalFail, historicalId, historicalObject, type HistoricalCommission, type HistoricalSale } from './historicalSales';
import { construirFifoFuentesComision } from './settlementsEngine';

export function parseVendorAssignment(input: unknown) {
  const explicit = !!input && typeof input === 'object' && Object.hasOwn(input, 'commissionInstallments');
  const data = historicalObject(input, explicit ? ['vendorId', 'commissionInstallments'] : ['vendorId']);
  const vendorId = data.vendorId === '' ? '' : historicalId(data.vendorId);
  const numbers = explicit ? data.commissionInstallments : [];
  if (!Array.isArray(numbers) || numbers.length > 120 || new Set(numbers).size !== numbers.length ||
      numbers.some(n => !Number.isSafeInteger(n) || n < 1 || n > 120)) {
    historicalFail('Revisá las cuotas seleccionadas para reasignar.');
  }
  return { vendorId, numbers: numbers as number[], explicit };
}

export async function activeHistoricalVendor(db: Firestore, tx: Transaction, id: string) {
  const vendor = (await tx.get(db.collection('vendedores').doc(historicalId(id)))).data();
  if (vendor?.activo !== true || typeof vendor.nombre !== 'string' || !vendor.nombre.trim()) {
    historicalFail('Elegí un vendedor afiliado activo.');
  }
  return { name: vendor.nombre as string, email: typeof vendor.email === 'string' ? vendor.email.trim() : '' };
}

type HistoricalMovement = LedgerComisionMovimiento & { historicalSaleId: string };

/** Use the settlement engine both for the preview and again inside the write transaction. */
export async function availableHistoricalSources(db: Firestore, tx: Transaction, receipts: HistoricalCommission[]) {
  const available = new Map<string, number>();
  for (const id of new Set(receipts.map(receipt => receipt.vendorId))) {
    const sources = await construirFifoFuentesComision(db, historicalId(id), tx);
    for (const { fuente, remanenteDisponibleCentavos } of sources) {
      available.set(fuente.id, remanenteDisponibleCentavos);
    }
  }
  return available;
}

export async function assignHistoricalVendor(
  db: Firestore, tx: Transaction, sale: HistoricalSale,
  { vendorId, numbers, explicit }: ReturnType<typeof parseVendorAssignment>, commandId: string,
) {
  const commissions = sale.commissionByInstallment ?? {};
  const hasCommissions = Object.keys(commissions).length > 0;
  const previousVendorId = sale.vendorId ?? '';
  if (hasCommissions && !explicit) historicalFail('Indicá qué comisiones querés reasignar o conservá todas.');
  if (!vendorId && (hasCommissions || numbers.length)) historicalFail('Elegí un vendedor afiliado de destino.');
  if (vendorId === previousVendorId && !numbers.length) historicalFail('No hay cambios para guardar.');

  const destination = vendorId ? await activeHistoricalVendor(db, tx, vendorId) : null;
  if (numbers.length && !destination?.email) historicalFail('El vendedor afiliado debe tener un correo registrado.');
  const ledger = db.collection('ledger_comisiones_movimientos');
  const selected = numbers.map(number => {
    const receipt = commissions[number];
    const row = sale.installments[number - 1];
    if (!receipt || row?.number !== number || sale.paidByInstallment[number - 1] !== row.amountCents ||
        receipt.vendorId === vendorId || !Number.isSafeInteger(receipt.amountCents) || receipt.amountCents <= 0 ||
        !Number.isSafeInteger(receipt.baseCents) || receipt.baseCents <= 0 || !meEsBasisPointsValido(receipt.basisPoints)) {
      historicalFail(`Revisá la comisión de la cuota ${number}.`);
    }
    return { number, receipt, sourceRef: ledger.doc(historicalId(receipt.movementId)) };
  });

  const available = await availableHistoricalSources(db, tx, selected.map(item => item.receipt));
  const originals = selected.length ? await tx.getAll(...selected.map(item => item.sourceRef)) : [];
  const transfers = selected.map(({ number, receipt, sourceRef }, i) => {
    const source = originals[i].data();
    if (!source || source.id !== sourceRef.id || source.historicalSaleId !== sale.id || source.cuotaNumero !== number ||
        source.commissionSchemaVersion !== 'COMMISSION_V1' || source.tipo !== 'AJUSTE_ADMINISTRATIVO' ||
        source.vendedorAfiliadoId !== receipt.vendorId || source.moneda !== 'ARS' ||
        source.montoComisionCentavos !== receipt.amountCents || source.baseComisionableCentavos !== receipt.baseCents ||
        source.porcentajeAplicadoBasisPoints !== receipt.basisPoints || !destination) {
      historicalFail(`La comisión de la cuota ${number} no coincide con su movimiento. Revisala en Comisiones.`);
    }
    if (available.get(source.id) !== receipt.amountCents) {
      historicalFail(`La comisión de la cuota ${number} está incluida en una liquidación o tiene una reversa. Desmarcala para continuar.`);
    }

    // Preserve the original entry and link a full reversal so FIFO cannot use it again.
    const key = createHash('sha256').update(JSON.stringify([sale.id, commandId, number])).digest('hex');
    const reversalId = 'historical_out_' + key;
    const movementId = 'historical_in_' + key;
    const common = {
      historicalSaleId: sale.id, solicitudId: '', cuotaNumero: number, moneda: 'ARS',
      commissionSchemaVersion: 'COMMISSION_V1', porcentajeAplicadoBasisPoints: receipt.basisPoints,
      clienteNombre: sale.clientName, productoResumen: sale.product, registradoPor: sale.updatedBy,
      createdAt: sale.updatedAt, motivo: 'Reasignación de comisión de venta anterior',
    } as const;
    const reversal: HistoricalMovement = {
      ...common, id: reversalId, idempotencyKey: reversalId, tipo: 'REVERSA_COMISION',
      movimientoOriginalId: source.id, vendedorAfiliadoId: receipt.vendorId, vendedorAfiliadoEmail: source.vendedorAfiliadoEmail,
      montoComisionCentavos: -receipt.amountCents, baseComisionableCentavos: -receipt.baseCents,
    };
    const credit: HistoricalMovement = {
      ...common, id: movementId, idempotencyKey: movementId, tipo: 'AJUSTE_ADMINISTRATIVO',
      vendedorAfiliadoId: vendorId, vendedorAfiliadoEmail: destination.email,
      montoComisionCentavos: receipt.amountCents, baseComisionableCentavos: receipt.baseCents,
    };
    tx.create(ledger.doc(reversalId), reversal);
    tx.create(ledger.doc(movementId), credit);
    commissions[number] = { ...receipt, vendorId, vendorName: destination.name, movementId };
    return { number, previousVendorId: receipt.vendorId, previousMovementId: receipt.movementId, reversalId, movementId };
  });

  if (destination) {
    sale.vendorId = vendorId;
    sale.vendorName = destination.name;
  } else {
    delete sale.vendorId;
    delete sale.vendorName;
  }
  return { previousVendorId, vendorId, transfers };
}
