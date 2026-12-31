import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin } from '../src/lib/firebaseAdmin';
import { GET, POST } from '../src/app/api/admin/guias-traslado/route';
import { GET as pdfGET } from '../src/app/api/admin/guias-traslado/[id]/pdf/route';
import { syntheticGuideDraft } from './testDispatchGuides';
import { guideCollections, listGuides } from '../src/lib/dispatchGuidesServer';
export const syntheticPassword = 'Synthetic-Guide-1234';
export async function guideTestOwner() {
  const email = process.env.NEXT_PUBLIC_ADMIN_EMAIL!; assert(email);
  const old = await admin.auth().getUserByEmail(email).catch(() => null);
  const owner = old ? await admin.auth().updateUser(old.uid, { emailVerified: true, disabled: false, password: syntheticPassword }) : await admin.auth().createUser({ email, emailVerified: true, password: syntheticPassword });
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: syntheticPassword, returnSecureToken: true }) });
  assert.equal(response.status, 200); return { owner, token: (await response.json()).idToken as string };
}
export async function runGuideEmulatorTests() {
  const db = admin.firestore(), { owner, token } = await guideTestOwner();
  const request = (body?: unknown, who: string | undefined = token, query = '') => new Request('http://localhost:3300/api/admin/guias-traslado' + query, { method: body ? 'POST' : 'GET', headers: { ...(who ? { Authorization: `Bearer ${who}` } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const commandId = randomUUID(), body = { action: 'ISSUE', commandId, confirmed: true, draft: syntheticGuideDraft };
  const countBefore = (await db.collection(guideCollections.counters).doc('0001').get()).get('lastNumber') ?? 0;
  const sentinels = ['productos', 'solicitudes', 'solicitudes_cuenta', 'presupuestos_v2', 'ledger_movimientos'].map(c => db.collection(c).doc('guide-protection-' + commandId));
  for (const ref of sentinels) await ref.set({ marker: 'SYNTHETIC-UNCHANGED', stock: [{ id: 'fake', localidad: 'Origen' }] });
  for (const badToken of ['', 'expired-token']) { assert.equal((await GET(request(undefined, badToken))).status, 403); assert.equal((await POST(request(body, badToken))).status, 403); assert.equal((await pdfGET(request(undefined, badToken), { params: Promise.resolve({ id: commandId }) })).status, 403); }
  const outsider = await admin.auth().createUser({ email: `guide-${commandId}@example.invalid`, emailVerified: true, password: syntheticPassword });
  const outsiderLogin = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: outsider.email, password: syntheticPassword, returnSecureToken: true }) });
  const outsiderToken = (await outsiderLogin.json()).idToken; assert.equal((await POST(request(body, outsiderToken))).status, 403);
  assert.equal((await POST(request({ ...body, confirmed: false }))).status, 400); assert.equal((await POST(request({ ...body, draft: { ...syntheticGuideDraft, supplierName: '' } }))).status, 400);
  const results = await Promise.all([POST(request(body)), POST(request(body))]); for (const result of results) assert.equal(result.status, 200);
  const [a, b] = await Promise.all(results.map(r => r.json())); assert.equal(a.number, b.number); assert.equal(a.id, b.id);
  const replay = await (await POST(request(body))).json(); assert.equal(replay.number, a.number);
  assert.equal((await POST(request({ ...body, draft: { ...syntheticGuideDraft, clientName: 'Cambio' } }))).status, 409);
  const concurrent = await Promise.all(Array.from({ length: 4 }, () => POST(request({ ...body, commandId: randomUUID() })))); const numbers = await Promise.all(concurrent.map(async r => { assert.equal(r.status, 200); return (await r.json()).number; })); assert.equal(new Set(numbers).size, 4);
  assert.equal((await db.collection(guideCollections.counters).doc('0001').get()).get('lastNumber'), countBefore + 5);
  const pdfRequest = (copies = '1') => request(undefined, token, '?copies=' + copies);
  const original = await pdfGET(pdfRequest(), { params: Promise.resolve({ id: a.id }) }); assert.equal(original.status, 200); const originalBytes = Buffer.from(await original.arrayBuffer()); assert(originalBytes.subarray(0, 5).toString().startsWith('%PDF'));
  const settings = await (await GET(request(undefined, token, '?mode=defaults'))).json();
  const savedDefaults = await POST(request({ action: 'DEFAULTS', issuer: syntheticGuideDraft.issuer, revision: settings.revision })); assert.equal(savedDefaults.status, 200); const savedRevision = (await savedDefaults.json()).revision;
  assert.equal((await POST(request({ action: 'DEFAULTS', issuer: { ...syntheticGuideDraft.issuer, originAddress: 'Otro depósito' }, revision: savedRevision - 1 }))).status, 409);
  const statusBody = { action: 'STATUS', id: a.id, revision: 1, status: 'en_transito', commandId: randomUUID(), reason: '' };
  const updates = await Promise.all([POST(request(statusBody)), POST(request(statusBody))]); assert(updates.every(r => r.status === 200));
  assert.deepEqual(Buffer.from(await (await pdfGET(pdfRequest(), { params: Promise.resolve({ id: a.id }) })).arrayBuffer()), originalBytes);
  assert.equal((await POST(request({ ...statusBody, status: 'entregado', commandId: randomUUID() }))).status, 409);
  assert.equal((await POST(request({ ...statusBody, revision: 2, status: 'anulado', commandId: randomUUID() }))).status, 400);
  assert.equal((await POST(request({ ...statusBody, revision: 2, status: 'anulado', commandId: randomUUID(), reason: 'Prueba sintética' }))).status, 200);
  assert.equal((await POST(request({ ...statusBody, revision: 3, commandId: randomUUID() }))).status, 409);
  const cancelled = Buffer.from(await (await pdfGET(pdfRequest(), { params: Promise.resolve({ id: a.id }) })).arrayBuffer()); assert(!cancelled.equals(originalBytes));
  const details = await (await GET(request(undefined, token, '?mode=detail&id=' + a.id))).json(); assert.equal(details.events.length, 3); assert.equal(details.guide.status, 'anulado');
  let found = 0, searchCursor: string | null = null; do { const params = new URLSearchParams({ search: a.number, status: 'anulado', from: '2026-12-18', to: '2026-12-18' }); if(searchCursor) params.set('cursor', searchCursor); const filtered = await listGuides(db, params); found += filtered.items.length; searchCursor = filtered.nextCursor; } while(searchCursor); assert.equal(found, 1);
  // Pagination includes all matches, even when a scanned page has no results.
  const batch = db.batch(); for (let i = 0; i < 102; i++) { const id = randomUUID(); batch.set(db.collection(guideCollections.guides).doc(id), { ...a, id, clientName: 'PaginadoSintetico-' + commandId, number: `X-0099-${String(i).padStart(8, '0')}` }); } await batch.commit();
  let cursor: string | null = null, total = 0, pages = 0; do { const p = new URLSearchParams({ search: 'PaginadoSintetico-' + commandId }); if (cursor) p.set('cursor', cursor); const page = await listGuides(db, p); total += page.items.length; cursor = page.nextCursor; pages++; assert(pages < 10); } while (cursor); assert.equal(total, 102);
  // Direct client SDK/REST access denied even for the administrative identity, including subcollections.
  const root = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-cuenta-hogar/databases/(default)/documents/`;
  for (const path of [`dispatch_guides/${a.id}`, `dispatch_guides/${a.id}/pdfs/1`, 'dispatch_guide_counters/0001', 'dispatch_guide_settings/issuer']) for (const who of [token, outsiderToken]) {
    assert.equal((await fetch(root + path, { headers: { Authorization: 'Bearer ' + who } })).status, 403);
    assert.equal((await fetch(root + path, { method: 'PATCH', headers: { Authorization: 'Bearer ' + who, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { hacked: { booleanValue: true } } }) })).status, 403);
  }
  for (const ref of sentinels) assert.deepEqual((await ref.get()).data(), { marker: 'SYNTHETIC-UNCHANGED', stock: [{ id: 'fake', localidad: 'Origen' }] });
  await admin.auth().updateUser(owner.uid, { emailVerified: false }); assert.equal((await POST(request(body))).status, 403); await admin.auth().updateUser(owner.uid, { emailVerified: true, disabled: true }); assert.equal((await GET(request())).status, 403); await admin.auth().updateUser(owner.uid, { disabled: false });
  console.log('PASS Auth/Firestore Emulator: administrative authorization, invalid input, concurrent numbering, lost-response replay, immutable PDF, defaults conflict, status concurrency/audit, pagination, server-only rules, existing sales/stock untouched.');
  await admin.app().delete();
}
if (process.argv[1]?.endsWith('testDispatchGuidesEmulator.ts')) runGuideEmulatorTests().catch(e => { console.error(e); process.exitCode = 1; });
