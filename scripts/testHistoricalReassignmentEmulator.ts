import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin } from '../src/lib/firebaseAdmin';
import { historicalMonthlySchedule } from '../src/lib/historicalSales';
import { historicalSalesCollection, historicalSaleDetail, historicalSalesCommand } from '../src/lib/historicalSalesServer';
import { productionRuntimeForEmulator } from '../src/lib/productionV2/runtime';
import {
  confirmarLiquidacion, construirFifoFuentesComision, crearBorradorLiquidacion,
  obtenerCuentaCorrienteVendedor, pagarLiquidacion,
} from '../src/lib/settlementsEngine';
import { adminEmail, adminPassword } from './helpers/adminSolicitudesFixtures';

async function run() {
  const db = admin.firestore();
  const owner = await admin.auth().createUser({ email: adminEmail, emailVerified: true, password: adminPassword });
  const runtime = productionRuntimeForEmulator(db, admin.auth(), [], [owner.uid]);
  const saleId = randomUUID();
  const sale = db.collection(historicalSalesCollection).doc(saleId);
  const ledger = db.collection('ledger_comisiones_movimientos');
  const movements = () => ledger.where('historicalSaleId', '==', saleId).get();
  const read = async () => (await historicalSaleDetail(db, saleId, null))!;
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  for (const [id, nombre, rate] of [[a, 'Ana', 725], [b, 'Bruno', 900], [c, 'Carla', 0]] as const) {
    await db.collection('vendedores').doc(id).create({ nombre, email: id + '@example.test', activo: true });
    if (rate) await db.collection('vendedores_configuraciones_comision').doc(id).create({
      id, vendedorAfiliadoId: id, porcentajeComisionBasisPoints: rate, vigenteDesde: '2020-01-01T00:00:00.000Z',
    });
  }
  const issue = (expectedRevision: number, installmentNumber: number, vendorId: string) =>
    historicalSalesCommand(db, { saleId, expectedRevision, commandId: randomUUID(), action: 'COMMISSION', data: { installmentNumber, vendorId } }, owner.uid);
  const assign = (expectedRevision: number, vendorId: string, commissionInstallments: number[]) => ({
    saleId, expectedRevision, commandId: randomUUID(), action: 'SET_VENDOR', data: { vendorId, commissionInstallments },
  });
  const submit = (input: unknown) => historicalSalesCommand(db, input, owner.uid);
  const balance = async (id: string) => (await obtenerCuentaCorrienteVendedor(db, id)).saldoCuentaCorrienteCentavos;

  await submit({ saleId, expectedRevision: 0, commandId: 'create', action: 'CREATE', data: {
    vendorId: a, currency: 'USD', clientName: 'Cliente de prueba', clientDocument: '', phone: '', product: 'Producto de prueba',
    saleDate: '2024-01-01', originalReference: '', notes: '',
    installments: historicalMonthlySchedule('2024-01-10', 3, 10000).map(q => ({
      ...q, paidCents: 10000, paidOn: '2024-04-10', receivedArsCents: q.number * 1000001,
    })),
  } });
  await issue(1, 1, a);
  await issue(2, 2, a);
  const before = await read();
  const first = before.commissionByInstallment![1];
  const original = (await ledger.doc(first.movementId).get()).data();
  const transfer = assign(3, b, [1]);
  const inactive = db.collection('vendedores').doc();
  await inactive.create({ nombre: 'Inactivo', activo: false });
  for (const invalid of [
    assign(3, b, [1, 1]), assign(3, b, [3]), assign(3, a, [1]), assign(3, '', []), assign(3, inactive.id, [1]),
    { ...transfer, data: { vendorId: b } }, { ...transfer, data: { ...transfer.data, amountCents: 1 } },
  ]) await assert.rejects(submit(invalid));
  await assert.rejects(historicalSalesCommand(db, transfer, (await admin.auth().createUser({})).uid), /NOT_AUTHORIZED/);
  assert.deepEqual(await read(), before);
  assert.equal((await movements()).size, 2);

  const results = await Promise.all([submit(transfer), submit(transfer)]);
  assert.deepEqual(results[0], results[1]);
  await assert.rejects(submit({ ...transfer, data: { ...transfer.data, vendorId: c } }), /otros datos/);
  await assert.rejects(submit(assign(3, c, [1])), /Otra sesión/);
  const moved = await read();
  assert.equal(moved.vendorId, b);
  const credit = moved.commissionByInstallment![1];
  assert.deepEqual(credit, { ...first, vendorId: b, vendorName: 'Bruno', movementId: credit.movementId });
  assert.notEqual(credit.movementId, first.movementId);
  assert.deepEqual(moved.commissionByInstallment![2], before.commissionByInstallment![2]);
  assert.deepEqual((await ledger.doc(first.movementId).get()).data(), original);
  const audit = (await sale.collection('commands').doc(transfer.commandId).get()).get('assignmentAudit');
  assert.equal(audit.previousVendorId, a);
  assert.equal(audit.transfers[0].previousMovementId, first.movementId);
  assert.equal(audit.transfers[0].movementId, credit.movementId);
  const reversal = (await ledger.doc(audit.transfers[0].reversalId).get()).data()!;
  assert.equal(reversal.movimientoOriginalId, first.movementId);
  assert.equal(reversal.montoComisionCentavos, -72500);
  assert.equal((await movements()).size, 4);
  assert.equal(await balance(a), 145000);
  assert.equal(await balance(b), 72500);
  assert.deepEqual((await construirFifoFuentesComision(db, a)).map(r => r.fuente.cuotaNumero), [2]);
  assert.equal((await construirFifoFuentesComision(db, b))[0].fuente.id, credit.movementId);
  await assert.rejects(issue(4, 1, b), /ya tiene una comisión/);
  await issue(4, 3, b);
  assert.equal((await read()).commissionByInstallment![3].basisPoints, 900);

  // Two beneficiaries, one atomic reassignment. The target needs no new rate for existing amounts.
  await submit(assign(5, c, [1, 2]));
  assert.equal(await balance(a), 0);
  assert.equal(await balance(b), 270000);
  assert.equal(await balance(c), 217500);
  const draft = await crearBorradorLiquidacion(db, {
    vendedorAfiliadoId: b, vendedorAfiliadoEmail: b + '@example.test', montoSolicitadoCentavos: 100,
    creadoPorAdminUid: owner.uid, idempotencyKey: randomUUID(),
  });
  const settlement = { liquidacionId: draft.id, adminUid: owner.uid, idempotencyKey: randomUUID() };
  await confirmarLiquidacion(db, settlement);
  const reserved = await read();
  const count = (await movements()).size;
  await assert.rejects(submit(assign(6, a, [1, 3])), /cuota 3.*liquidación/);
  assert.deepEqual(await read(), reserved);
  assert.equal((await movements()).size, count);
  await pagarLiquidacion(db, { ...settlement, idempotencyKey: randomUUID(), componentesPago: [{ formaPago: 'EFECTIVO_EN_MANO', montoCentavos: 100 }] });
  await assert.rejects(submit(assign(6, a, [3])), /liquidación/);
  await submit(assign(6, a, []));
  assert.deepEqual((await read()).commissionByInstallment, reserved.commissionByInstallment);
  assert.equal((await movements()).size, count);
  const race = await Promise.allSettled([submit(assign(7, a, [1])), submit(assign(7, b, [1]))]);
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await movements()).size, count + 2);
  const after = await read();
  assert.deepEqual(after.payments, before.payments);
  assert.deepEqual(after.summary, before.summary);
  assert.equal(after.vendorId, after.commissionByInstallment![1].vendorId);
  assert.equal(after.commissionByInstallment![3].vendorId, b);
  assert.equal(await balance(a) + await balance(b) + await balance(c), 487400);
  console.log('HISTORICAL_REASSIGNMENT_PARTIAL_FROZEN_AMOUNTS_FIFO_SETTLEMENTS_CONCURRENCY=PASS');

  if (process.env.TEST_HISTORICAL_BROWSER === '1') {
    const { testHistoricalReassignmentBrowser } = await import('./testHistoricalReassignmentBrowser');
    await testHistoricalReassignmentBrowser(runtime, saleId, c, a);
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => admin.app().delete());
