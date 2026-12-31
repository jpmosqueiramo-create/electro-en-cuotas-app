import { admin } from '@/lib/firebaseAdmin';
import { contractHeaders } from '@/lib/contractV2Http';
import { GuideError } from '@/lib/dispatchGuides';
import { guideActor, guideFailure, guideJson, readGuide, readGuideDefaults, listGuides, guideRecipients, issueGuide, saveGuideDefaults, changeGuideStatus } from '@/lib/dispatchGuidesServer';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    await guideActor(req);
    const params = new URL(req.url).searchParams, db = admin.firestore(), mode = params.get('mode') ?? 'list';
    let result: unknown;
    if (mode === 'list') result = await listGuides(db, params);
    else if (mode === 'defaults') result = await readGuideDefaults(db);
    else if (mode === 'detail') {
      const guide = await readGuide(db, params.get('id'));
      // Bounded by the finite state machine: issuance plus at most two transitions.
      const events = await db.collection('dispatch_guides').doc(guide.id).collection('events').orderBy('revision').limit(10).get();
      result = { guide, events: events.docs.map(d => { const e = d.data(); return { action: e.action, status: e.status, from: e.from ?? null, reason: e.reason ?? '', actor: e.actor, at: e.at, revision: e.revision }; }) };
    } else if (mode === 'recipients') result = await guideRecipients(db, params.get('source') ?? '', params.get('cursor'));
    else throw new GuideError('Consulta inválida.');
    return Response.json(result, { headers: contractHeaders });
  } catch (error) { return guideFailure(error); }
}
export async function POST(req: Request) {
  try {
    const actor = await guideActor(req), body = await guideJson(req), db = admin.firestore();
    let result: unknown;
    if (body.action === 'ISSUE') result = await issueGuide(db, actor, body);
    else if (body.action === 'STATUS') result = await changeGuideStatus(db, actor, body);
    else if (body.action === 'DEFAULTS') result = await saveGuideDefaults(db, actor, body);
    else throw new GuideError('Acción inválida.');
    return Response.json(result, { headers: contractHeaders });
  } catch (error) { return guideFailure(error); }
}
