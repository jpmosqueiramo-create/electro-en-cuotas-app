import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { publishCatalogReference, previewCatalogReferencePublication } from '../src/lib/catalogPublicationService';
import { catalogC2Fixture } from './helpers/catalogReferenceC2Fixtures';

async function run() {
  assert.equal(process.env.NODE_ENV, 'production'); // Exercise the standard catalog flow against the demo emulator.
  const db = getFirestore(initializeApp({projectId: 'demo-cuenta-hogar'}));
  const id = 'bicicleta-prueba-' + process.pid;
  const product = db.doc('productos/' + id);
  const published = db.doc('catalogo_publico/' + id);
  const preview = () => previewCatalogReferencePublication(db, id);
  const publish = (fingerprint: string) => publishCatalogReference(db, id, fingerprint);
  await product.set({...catalogC2Fixture(), nombre: 'Bicicleta de prueba', planesActivos: {12:true}});
  const first = await preview();
  assert.ok(first.canPublish && first.fingerprint);
  await product.update({descripcion:'Descripción actualizada'});
  await assert.rejects(publish(first.fingerprint), {code:'REFERENCE_CHANGED_SINCE_PREVIEW'});
  const current = await preview();
  assert.ok(current.fingerprint);
  assert.equal((await publish(current.fingerprint)).status, 'PUBLISHED');
  assert.deepEqual((await published.get()).get('planesPublicados'), [{cuotas:12, cuotaEstimada:145000}]);
  assert.equal((await publish(current.fingerprint)).status, 'ALREADY_CURRENT');
  await product.update({planesActivos:{12:true,18:true}});
  const multiple = await preview();
  assert.ok(multiple.fingerprint && !multiple.canPublish);
  await assert.rejects(publish(multiple.fingerprint), {code:'OFFER_PUBLICATION_REVIEW_REQUIRED'});
  console.log('OK · publicación en 12 cuotas, cambio real, reintento y múltiples plazos');
}
run().catch(error => {console.error(error); process.exitCode = 1;});
