import {verifyAdminAuth} from '@/lib/adminAuth';
import {contractHeaders, contractJson} from '@/lib/contractV2Http';
import {admin} from '@/lib/firebaseAdmin';
import {KanjiPrivateApprovalError, saveKanjiPrivateApproval} from '@/lib/kanjiPrivateApprovalServer';
import {ContractError} from '@/lib/contractV2';

export const runtime = 'nodejs';

export async function POST(req: Request, context: {params: Promise<{id: string}>}) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized) return actor.errorResponse!;
  const {id} = await context.params;
  try {
    const result = await saveKanjiPrivateApproval(admin.firestore(), id, actor.uid!, await contractJson(req));
    return Response.json(result, {headers: contractHeaders});
  } catch (error) {
    const invalid = error instanceof KanjiPrivateApprovalError || error instanceof ContractError;
    return Response.json({error: invalid ? error.message : 'No se pudo registrar la aprobación.'}, {
      status: invalid ? 400 : 500, headers: contractHeaders,
    });
  }
}
