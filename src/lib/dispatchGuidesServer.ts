import { createHash } from 'node:crypto';
import { FieldPath, type Firestore } from 'firebase-admin/firestore';
import { admin } from './firebaseAdmin';
import { verifyAdminAuth } from './adminAuth';
import { contractHeaders } from './contractV2Http';
import { readAdminRequestPage } from './adminSolicitudesServer';
import { dispatchGuidePdf } from './dispatchGuidePdf';
import { GuideError, record, guideId, guideDate, guideRevision, guideText, parseGuideDraft, parseGuideIssuer, initialGuideDefaults, guideNumber, guideStatuses, canGuideTransition, matchesGuide, type DispatchGuide, type GuideDefaults, type GuideStatus } from './dispatchGuides';
export const guideCollections = { guides: 'dispatch_guides', counters: 'dispatch_guide_counters', settings: 'dispatch_guide_settings' };
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function guideActor(req: Request) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authorized || !auth.uid) throw new GuideError('Se requiere una sesión administrativa vigente.', 403);
  const user = await admin.auth().getUser(auth.uid);
  if (!user.emailVerified || user.disabled) throw new GuideError('Se requiere correo administrativo verificado.', 403);
  return auth.uid;
}
export function guideFailure(error: unknown) { return Response.json({ error: error instanceof GuideError ? error.message : 'No se pudo completar la operación. Reintentá con la misma solicitud.' }, { status: error instanceof GuideError ? error.status : 503, headers: contractHeaders }); }
export async function guideJson(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json') || req.headers.has('content-encoding')) throw new GuideError('Formato de solicitud inválido.');
  const reader = req.body?.getReader(); if (!reader) throw new GuideError('Faltan datos.');
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 65536) { await reader.cancel(); throw new GuideError('Solicitud demasiado grande.'); } chunks.push(value); } } finally { reader.releaseLock(); }
  try { return record(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { throw new GuideError('Solicitud inválida.'); }
}
export async function readGuideDefaults(db: Firestore): Promise<GuideDefaults> {
  const [settings, transport] = await Promise.all([db.collection(guideCollections.settings).doc('issuer').get(), db.collection(guideCollections.settings).doc('transport').get()]);
  return { issuer: settings.exists ? parseGuideIssuer(settings.get('issuer')) : { ...initialGuideDefaults.issuer }, revision: settings.exists ? guideRevision(settings.get('revision')) : 0, vehiclePlate: transport.get('vehiclePlate') ?? '', driverName: transport.get('driverName') ?? '', driverDni: transport.get('driverDni') ?? '' };
}
export async function saveGuideDefaults(db: Firestore, actor: string, body: Record<string, unknown>) {
  const issuer = parseGuideIssuer(body.issuer), expected = guideRevision(body.revision), ref = db.collection(guideCollections.settings).doc('issuer');
  await db.runTransaction(async tx => { const old = await tx.get(ref); const revision = old.exists ? guideRevision(old.get('revision')) : 0; if (JSON.stringify(old.get('issuer')) === JSON.stringify(issuer)) return; if (revision !== expected) throw new GuideError('La configuración cambió. Actualizá antes de guardarla.', 409); tx.set(ref, { issuer, revision: revision + 1, updatedAt: new Date().toISOString(), updatedBy: actor }); });
  return readGuideDefaults(db);
}
function publicGuide(data: FirebaseFirestore.DocumentData): DispatchGuide {
  return { ...parseGuideDraft(data), id: guideId(data.id), number: String(data.number), type: 'REMITO_X_TRASLADO', status: data.status, revision: data.revision, createdAt: data.createdAt, createdBy: data.createdBy, updatedAt: data.updatedAt, updatedBy: data.updatedBy, pdfVersion: 1 };
}
export async function readGuide(db: Firestore, id: unknown) { const snap = await db.collection(guideCollections.guides).doc(guideId(id)).get(); if (!snap.exists) throw new GuideError('Guía no encontrada.', 404); return publicGuide(snap.data()!); }
export async function issueGuide(db: Firestore, actor: string, body: Record<string, unknown>) {
  if (body.confirmed !== true) throw new GuideError('Confirmá los datos y la emisión.');
  const draft = parseGuideDraft(body.draft), id = guideId(body.commandId), fingerprint = digest({ actor, draft }), ref = db.collection(guideCollections.guides).doc(id), counter = db.collection(guideCollections.counters).doc('0001');
  return db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    if (existing.exists) { if (existing.get('fingerprint') !== fingerprint) throw new GuideError('La solicitud ya se utilizó con otros datos. Consultá el historial.', 409); return publicGuide(existing.data()!); }
    const count = await tx.get(counter), previous = count.exists ? count.get('lastNumber') : 0;
    if (!Number.isSafeInteger(previous) || previous < 0) throw new GuideError('Contador inválido. No se emitió la guía.', 409);
    if (draft.recipientRef && !(await tx.get(db.collection(draft.recipientRef.collection).doc(draft.recipientRef.id))).exists) throw new GuideError('El destinatario seleccionado ya no existe. Revisá la ficha o elegí carga manual.', 409);
    const now = new Date().toISOString(), guide: DispatchGuide = { ...draft, id, number: guideNumber(previous + 1), type: 'REMITO_X_TRASLADO', status: 'emitido', revision: 1, createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor, pdfVersion: 1 };
    const pdfs = ([1, 2] as const).map(copies => ({ copies, bytes: Buffer.from(dispatchGuidePdf(guide, copies)) }));
    if (pdfs.some(pdf => pdf.bytes.length > 850000)) throw new GuideError('Documento demasiado grande. Reducí el detalle.');
    tx.create(ref, { ...guide, fingerprint });
    for (const pdf of pdfs) tx.create(ref.collection('pdfs').doc(String(pdf.copies)), { bytes: pdf.bytes, sha256: digest(pdf.bytes.toString('base64')), version: 1 });
    tx.create(ref.collection('events').doc(id), { action: 'ISSUE', actor, at: now, revision: 1, status: 'emitido' });
    tx.set(counter, { lastNumber: previous + 1 });
    tx.set(db.collection(guideCollections.settings).doc('transport'), { vehiclePlate: draft.vehiclePlate, driverName: draft.driverName, driverDni: draft.driverDni, updatedAt: now, updatedBy: actor });
    return guide;
  });
}
export async function changeGuideStatus(db: Firestore, actor: string, body: Record<string, unknown>) {
  const ref = db.collection(guideCollections.guides).doc(guideId(body.id)), command = guideId(body.commandId), revision = guideRevision(body.revision), status = body.status as GuideStatus;
  const reason = guideText(body.reason ?? '', 'el motivo', 500, status === 'anulado');
  if (!guideStatuses.includes(status)) throw new GuideError('Estado inválido.');
  const fingerprint = digest({ actor, revision, status, reason }), eventRef = ref.collection('events').doc(command);
  return db.runTransaction(async tx => {
    const [snap, event] = await Promise.all([tx.get(ref), tx.get(eventRef)]);
    if (!snap.exists) throw new GuideError('Guía no encontrada.', 404);
    if (event.exists) { if (event.get('fingerprint') !== fingerprint) throw new GuideError('La solicitud de estado ya fue utilizada.', 409); return publicGuide(snap.data()!); }
    const guide = publicGuide(snap.data()!);
    if (guide.revision !== revision) throw new GuideError('La guía cambió. Actualizá antes de confirmar.', 409);
    if (!canGuideTransition(guide.status, status)) throw new GuideError('Cambio de estado no permitido.', 409);
    const now = new Date().toISOString(), updated = { ...guide, status, revision: revision + 1, updatedAt: now, updatedBy: actor };
    tx.update(ref, { status, revision: updated.revision, updatedAt: now, updatedBy: actor });
    tx.create(eventRef, { fingerprint, action: 'STATUS', from: guide.status, status, reason, actor, at: now, revision: updated.revision });
    return updated;
  });
}
export async function guidePdfBytes(db: Firestore, id: unknown, copies: 1 | 2) {
  const ref = db.collection(guideCollections.guides).doc(guideId(id));
  return db.runTransaction(async tx => {
    const [snap, pdf] = await Promise.all([tx.get(ref), tx.get(ref.collection('pdfs').doc(String(copies)))]);
    if (!snap.exists) throw new GuideError('Guía no encontrada.', 404);
    const guide = publicGuide(snap.data()!);
    // Original bytes are immutable; cancelled guides can only be reprinted visibly marked.
    if (guide.status === 'anulado') return { guide, bytes: dispatchGuidePdf(guide, copies) };
    const bytes = pdf.get('bytes'); if (!(bytes instanceof Uint8Array) || digest(Buffer.from(bytes).toString('base64')) !== pdf.get('sha256')) throw new GuideError('PDF no disponible o inconsistente.', 409);
    return { guide, bytes: new Uint8Array(bytes) };
  });
}
export async function listGuides(db: Firestore, params: URLSearchParams) {
  const search = guideText(params.get('search') ?? '', 'la búsqueda', 160, false), status = params.get('status') ?? '', from = params.get('from'), to = params.get('to'), cursor = params.get('cursor');
  if (status && !guideStatuses.includes(status as GuideStatus)) throw new GuideError('Estado inválido.');
  if (from) guideDate(from); if (to) guideDate(to); if (from && to && from > to) throw new GuideError('Rango de fechas inválido.');
  let query = db.collection(guideCollections.guides).orderBy('issueDate', 'desc').orderBy(FieldPath.documentId(), 'desc');
  if (from) query = query.where('issueDate', '>=', from); if (to) query = query.where('issueDate', '<=', to);
  if (cursor) { const parts = cursor.split('|'); if (parts.length !== 2) throw new GuideError('Cursor inválido.'); query = query.startAfter(guideDate(parts[0]), guideId(parts[1])); }
  const page = await query.limit(101).get(), docs = page.docs.slice(0, 100), items = docs.map(doc => publicGuide(doc.data())).filter(guide => matchesGuide(guide, search, status));
  return { items, nextCursor: page.size > 100 ? `${docs.at(-1)!.get('issueDate')}|${docs.at(-1)!.id}` : null };
}
export async function guideRecipients(db: Firestore, source: string, cursor: string | null) {
  if (!['solicitudes', 'solicitudes_cuenta'].includes(source)) throw new GuideError('Fuente inválida.');
  const page = await readAdminRequestPage(db, source, cursor);
  return { items: page.items.map(i => ({ collection: i.sourceCollection, id: i.documentId, name: i.nombreCliente ?? '', taxId: i.cuil ?? i.dni ?? '', address: i.domicilio ?? '', city: i.localidad ?? '', phone: i.telefono ?? '' })), nextCursor: page.nextCursor };
}
