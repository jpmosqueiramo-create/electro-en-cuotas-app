import { NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/adminAuth";
import { withdrawalInput, WithdrawalError, withdrawCatalogPlans } from "@/lib/catalogBulkWithdrawal";
import { admin } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await verifyAdminAuth(request);
  if (!auth.authorized || auth.errorResponse) {
    return auth.errorResponse ?? NextResponse.json({ error: "Acceso administrativo requerido." }, { status: 401 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 650_000) throw new WithdrawalError(413, "La selección es demasiado grande.");
    let body: unknown;
    try { body = JSON.parse(raw); }
    catch { throw new WithdrawalError(400, "Solicitud inválida."); }
    const result = await withdrawCatalogPlans(admin.firestore(), withdrawalInput(body));
    return NextResponse.json(result, { headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof WithdrawalError ? error.message : "No pudimos confirmar la operación. Volvé a previsualizar el catálogo." },
      { status: error instanceof WithdrawalError ? error.status : 500, headers },
    );
  }
}
