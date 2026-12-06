import {verifyAdminAuth} from "@/lib/adminAuth";
import {admin} from "@/lib/firebaseAdmin";
import {contractHeaders, contractJson} from "@/lib/contractV2Http";
import {ContractError, exact} from "@/lib/contractV2";
import {CatalogPublicationError} from "@/lib/catalogPublicationContent";
import {scheduleCatalogOffer} from "@/lib/catalogOfferSchedulingServer";

export const runtime = "nodejs";

export async function POST(req: Request, {params}: {params: Promise<{id:string}>}) {
  const actor = await verifyAdminAuth(req);
  if (!actor.authorized || actor.errorResponse) {
    return actor.errorResponse ?? Response.json({error:"UNAUTHORIZED"}, {status:401,headers:contractHeaders});
  }
  try {
    const {id} = await params;
    const {source, until} = exact(await contractJson(req), ["source","until"]);
    if (typeof source !== "string" || typeof until !== "string") {
      throw new CatalogPublicationError(400,"INVALID_OFFER_RENEWAL");
    }
    return Response.json(await scheduleCatalogOffer(admin.firestore(),id,source,until), {headers:contractHeaders});
  } catch (error) {
    if (error instanceof CatalogPublicationError) {
      return Response.json({error:error.code}, {status:error.status,headers:contractHeaders});
    }
    if (error instanceof ContractError) {
      return Response.json({error:"INVALID_OFFER_RENEWAL"}, {status:400,headers:contractHeaders});
    }
    return Response.json({error:"OFFER_RENEWAL_FAILED"}, {status:500,headers:contractHeaders});
  }
}
