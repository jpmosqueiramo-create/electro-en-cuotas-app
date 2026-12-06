import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {applyCatalogBulk, previewCatalogBulk} from '../src/lib/catalogBulkServer';
import {catalogEligibility} from '../src/lib/catalogPlanEligibility';
import {buildCatalogReferencePrivatePatch, createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {previewCatalogReferencePublication} from '../src/lib/catalogPublicationService';
import {increaseLoopTariffsTwentyPercent, loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {loopTariffsPath, readLoopTariffs, saveLoopTariffs} from '../src/lib/loopServiceTariffsServer';

async function main() {
  const db = admin.firestore();
  const tariffs = increaseLoopTariffsTwentyPercent(loopReferenceTariffs);
  await saveLoopTariffs(db, tariffs, 0, 'admin-demo');

  const draft = createCatalogReferenceDraft();
  Object.assign(draft, {
    nombre: 'Producto pequeño de prueba',
    skuInterno: 'NUEVO-8-DEMO',
    descripcion: 'Alta privada en emulador',
    costoProveedor: '20000',
    proveedor: 'Proveedor demo',
    categoriaLogistica: 'A',
    imagenUrls: ['/entrega1.jpg'],
  });
  draft.planesActivos[8] = true;
  draft.factoresPlanes[8] = 2.12;

  const control = db.doc('productos/control-ocho-cuotas');
  await control.create(buildCatalogReferencePrivatePatch({
    ...draft, nombre: 'Producto de control', skuInterno: 'CONTROL-8-DEMO', costoProveedor: '200000',
  }));
  const controlBefore = await control.get();
  const controlReview = await previewCatalogReferencePublication(db, control.id);
  assert.equal(controlReview.review?.economicStatus[8], 'POSITIVA');
  const tariffsBefore = await db.doc(loopTariffsPath).get();

  // The unsaved editor uses the current category tariff with the draft inputs.
  const config = await readLoopTariffs(db);
  const individual = catalogEligibility(Number(draft.costoProveedor), 8, draft.factoresPlanes[8], config.tariffs?.A);
  assert.equal(individual.status, 'NEGATIVA');
  assert.equal(individual.minimum?.payment, 14_590);
  assert.equal(individual.residual, -7_288_000);
  const manualRef = db.doc('productos/alta-individual-demo');
  await manualRef.create({...buildCatalogReferencePrivatePatch(draft), activo: false, publicado: false});
  const manual = await previewCatalogReferencePublication(db, manualRef.id);
  assert.deepEqual(manual.review?.minimumCoverage?.[8], {payment: 14_590, shortfallCents: 7_288_000});

  const text = [
    'sku;nombre;costo;proveedor;categoria_logistica;cuotas;factor_8',
    'IMPORTADO-8-DEMO;Importación privada de prueba;20000;Proveedor demo;A;8;2.12',
    'SIN-CATEGORIA-DEMO;Importación sin tarifa asignada;20000;Proveedor demo;;8;2.12',
  ].join('\n');
  const preview = await previewCatalogBulk(db, text, false);
  assert(preview.valid);
  assert.equal(preview.rows[0].plans[0].eligibility, 'NEGATIVA');
  assert.equal(preview.rows[0].plans[0].cuotaEstimada, 5_390);
  assert.deepEqual(preview.rows[0].plans[0].minimumCoverage, manual.review?.minimumCoverage?.[8]);
  assert.equal(preview.rows[1].plans[0].eligibility, 'DATOS INSUFICIENTES');
  assert.equal(preview.rows[1].plans[0].minimumCoverage, undefined);
  assert.equal((await db.collection('productos').count().get()).data().count, 2);

  const saved = await applyCatalogBulk(db, {
    text, updatePublished: false, digest: preview.digest, commandId: randomUUID(),
  }, 'admin-demo');
  assert.equal(saved.publishedUpdates, 0);
  const imported = await db.doc(`productos/${preview.rows[0].id}`).get();
  assert.equal(imported.get('cuota8'), 5_390);
  assert.equal(imported.get('publicado'), false);
  assert.equal((await control.get()).updateTime?.isEqual(controlBefore.updateTime!), true);
  assert.deepEqual((await previewCatalogReferencePublication(db, control.id)).review, controlReview.review);
  assert.equal((await db.doc(loopTariffsPath).get()).updateTime?.isEqual(tariffsBefore.updateTime!), true);
  assert.equal((await db.collection('catalogo_publico').count().get()).data().count, 0);
  console.log('Alta e importación: $5.390 estimados, $14.590 de mínimo y $72.880 de faltante. Control y tarifas intactos.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => admin.app().delete());
