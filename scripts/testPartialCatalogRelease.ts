// Run under production mode to exercise the same legacy publication rule as the client bundle.
import assert from 'node:assert/strict';
import {parsePublicCatalogReference,selectPublishedPlan} from '../src/lib/publicCatalogContract';
import {publicFixture} from './helpers/catalogC4Fixtures';

assert.equal(process.env.NODE_ENV,'production');
const reference=publicFixture();
const read=(data:unknown)=>parsePublicCatalogReference(reference.referenciaId,data,true);
const first=read(reference);
assert(first);
assert.deepEqual(first.planesPublicados,reference.planesPublicados);
assert.deepEqual(read(first),first);
assert.equal(selectPublishedPlan(first),'12');
const invalidOffer=read({...reference,offer:{validUntil:'2001-01-01'}});
assert(invalidOffer);
assert.deepEqual(invalidOffer.planesPublicados,[]);
assert.deepEqual(read(invalidOffer)?.planesPublicados,[]);
const consultation=read({...reference,planesPublicados:[]});
assert.deepEqual(consultation?.planesPublicados,[]);
console.log('Publicaciones existentes, selección de cuotas y bloqueo de ofertas sin respaldo: PASS');
