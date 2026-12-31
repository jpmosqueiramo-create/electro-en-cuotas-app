import { admin } from '@/lib/firebaseAdmin';
import { contractHeaders } from '@/lib/contractV2Http';
import { GuideError } from '@/lib/dispatchGuides';
import { guideActor, guideFailure, guidePdfBytes } from '@/lib/dispatchGuidesServer';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await guideActor(req); const { id } = await context.params, copies = new URL(req.url).searchParams.get('copies') ?? '1';
    if (copies !== '1' && copies !== '2') throw new GuideError('Cantidad de copias inválida.');
    const { guide, bytes } = await guidePdfBytes(admin.firestore(), id, copies === '2' ? 2 : 1);
    return new Response(new Uint8Array(bytes), { headers: { ...contractHeaders, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${guide.number}${guide.status === 'anulado' ? '-ANULADO' : ''}.pdf"` } });
  } catch (error) { return guideFailure(error); }
}
