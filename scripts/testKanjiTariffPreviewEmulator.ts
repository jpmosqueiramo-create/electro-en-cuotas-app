import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {POST as approve} from '../src/app/api/admin/catalogo/referencias/[id]/aprobacion-privada/route';
import {ADMIN_EMAIL} from '../src/lib/adminIdentity';
import {admin} from '../src/lib/firebaseAdmin';
import {todayArgentina} from '../src/lib/catalogOfferProjection';
import {prepareOffer, previewCatalogReferencePublication} from '../src/lib/catalogPublicationService';
import {buildCatalogReferencePrivatePatch, createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {increaseLoopTariffsTwentyPercent, loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {loopTariffsPath, saveLoopTariffs} from '../src/lib/loopServiceTariffsServer';
import {isKanjiTariff, KANJI_TARIFF, KANJI_TARIFF_PRODUCT_ID} from '../src/lib/productTariff';
import {productionKanjiTariffEnvironment, productTariffRoot, writeProductTariff} from '../src/lib/productTariffServer';

async function main() {
  const db = admin.firestore();
  assert.equal(ADMIN_EMAIL, 'kanji-admin@example.test', 'Use the synthetic administrator on a fresh emulator');
  const id = KANJI_TARIFF_PRODUCT_ID;
  const comparisonId = 'kanji-tariff-control';
  const privateTariff = db.doc(`${productTariffRoot}/${id}`);
  const generalRef = db.doc(loopTariffsPath);
  assert.equal((await generalRef.get()).exists, false, 'Run on a fresh emulator');
  const general = increaseLoopTariffsTwentyPercent(loopReferenceTariffs);
  await saveLoopTariffs(db, general, 0, 'admin-demo');
  const deployment = {NODE_ENV: 'production', NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'negocio-facil-page'};
  assert.equal(productionKanjiTariffEnvironment({projectId: 'negocio-facil-page'}, deployment), true);
  assert.equal(productionKanjiTariffEnvironment(db, deployment), false);
  assert.equal(productionKanjiTariffEnvironment({projectId: 'negocio-facil-page'}, {
    ...deployment, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  }), false);

  const defaults = createCatalogReferenceDraft();
  const draft = {
    ...defaults,
    nombre: 'KANJI ESTUFA DE CUARZO 2 VELAS BLANCO KJH-204',
    costoProveedor: '14509',
    imagenUrls: ['/entrega1.jpg'],
    descripcion: 'Estufa eléctrica de cuarzo de dos velas',
    categoriaLogistica: 'A' as const,
    proveedor: 'PROVEEDOR-DEMO',
    planesActivos: {8: true},
    factoresPlanes: {...defaults.factoresPlanes, 8: 2.12},
  };
  const product = buildCatalogReferencePrivatePatch(draft);
  await Promise.all([id, comparisonId].map(key => db.doc(`productos/${key}`).set(product)));
  const preview = () => previewCatalogReferencePublication(db, id);
  assert.equal((await preview()).review?.economicStatus[8], 'NEGATIVA');

  const tariff = KANJI_TARIFF;
  assert.equal(isKanjiTariff('A', tariff, 0), true);
  assert.equal(isKanjiTariff('B', tariff, 0), false);
  assert.equal(isKanjiTariff('A', tariff, 1), false);
  assert.equal(isKanjiTariff('A', {...tariff, managementCents: 799_999}, 0), false);
  const input = {
    productId: id,
    category: 'A',
    expectedRevision: 0,
    generalRevision: 1,
    mode: 'PARTICULAR',
    commandId: randomUUID(),
    reason: 'Tarifa Kanji para prueba privada en emulador',
    tariff,
    extra: {description: '', cents: 0, appliesTo: 'BOTH'},
    validUntil: null,
  };
  await assert.rejects(writeProductTariff(db, 'admin-demo', {
    ...input, tariff: {...tariff, managementCents: 799_999},
  }), /tarifa particular autorizada/);
  assert.equal((await privateTariff.get()).exists, false);
  const saved = await writeProductTariff(db, 'admin-demo', input);
  assert.deepEqual((await privateTariff.get()).get('tariff'), tariff);
  assert.equal((await privateTariff.collection('revisions').doc(String(saved.revision)).get()).exists, true);
  assert.deepEqual((await generalRef.get()).get('tariffs'), general);
  const pending = await preview();
  assert.equal(pending.review?.economicStatus[8], 'POSITIVA');
  assert.equal(pending.review?.offer, undefined);
  assert.equal((await previewCatalogReferencePublication(db, comparisonId)).review?.economicStatus[8], 'NEGATIVA');

  const today = todayArgentina();
  const until = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  assert.equal(pending.privateOnly, true);
  assert.equal(pending.review?.privateApprovalAvailable, true);
  const evidence = {
    source: pending.review?.source,
    until,
    territory: 'Cobertura demo',
    legalReference: 'SIMULADA',
    fiscalReference: 'SIMULADA',
    supplierInvoice: 'SIMULADA',
    availability: 'Disponibilidad demo',
    otherServiceTaxes: '0',
    supplierIndirectTax: '0',
    financialReference: 'SIMULADA',
    cashReference: 'SIMULADA',
  };
  const password = randomUUID();
  const actor = await admin.auth().createUser({email: ADMIN_EMAIL, password, emailVerified: true});
  const auth = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: ADMIN_EMAIL, password, returnSecureToken: true}),
  });
  assert.equal(auth.status, 200);
  const {idToken} = await auth.json();
  const request = (body: unknown, token?: string) => new Request('http://localhost/aprobacion-privada', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})},
    body: JSON.stringify(body),
  });
  const context = {params: Promise.resolve({id})};
  const privateApproval = privateTariff.collection('publicationReview').doc('privatePreview');
  assert.equal((await approve(request(evidence), context)).status, 401);
  assert.equal((await approve(request(evidence, idToken), {params: Promise.resolve({id: comparisonId})})).status, 400);
  assert.equal((await approve(request({...evidence, source: '0'.repeat(64)}, idToken), context)).status, 400);
  assert.equal((await approve(request({...evidence, supplierIndirectTax: '999999'}, idToken), context)).status, 400);
  assert.equal((await privateApproval.get()).exists, false);
  const response = await approve(request(evidence, idToken), context);
  assert.equal(response.status, 200, await response.text());
  assert.equal((await privateApproval.get()).get('approvedBy'), actor.uid);
  assert.equal((await privateTariff.collection('publicationReview').doc('current').get()).exists, false);
  const complete = await preview();
  assert.equal(complete.fingerprint, null);
  assert.equal(complete.review?.planStatus[8], 'Completa');
  assert.deepEqual(complete.dto?.planesPublicados, [{cuotas: 8, cuotaEstimada: 3890}]);
  const plan = complete.review?.offer?.plans[0];
  assert.equal(plan?.total, 3_112_000);
  assert.equal((await db.runTransaction(tx => prepareOffer(db, tx, id, product))).review?.offer, undefined);
  assert.equal((await db.doc(`catalogo_publico/${id}`).get()).exists, false);
  assert.equal((await db.doc(`catalogo_publico/${comparisonId}`).get()).exists, false);
  console.log(JSON.stringify({database: db.databaseId, revision: saved.revision, tariff, plan, publicProjection: false}));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
