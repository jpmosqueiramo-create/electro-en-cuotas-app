import {legacyAffiliateAction} from '@/lib/legacyAffiliateActions';
import { isAdminEmail } from "@/lib/adminIdentity";
import { NextRequest, NextResponse } from "next/server";
import { admin } from "@/lib/firebaseAdmin";

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "No autorizado - Token ausente" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const decodedToken = await admin.auth().verifyIdToken(token);
    const userEmail = (decodedToken.email || "").toLowerCase().trim();

    if (!userEmail) {
      return NextResponse.json({ error: "Token inválido sin email" }, { status: 401 });
    }

    const vendedoresSnap = await admin.firestore().collection("vendedores").where("email", "==", userEmail).get();
    let esActivo = false;
    let commissionHistoryAfter = '';
    if (!vendedoresSnap.empty) {
      vendedoresSnap.forEach((doc) => {
        const vendor = doc.data();
        if (vendor.activo === false) return;
        esActivo = true;
        if (vendor.authUid === decodedToken.uid && typeof vendor.commissionHistoryAfter === 'string' && vendor.commissionHistoryAfter > commissionHistoryAfter) {
          commissionHistoryAfter = vendor.commissionHistoryAfter;
        }
      });
    } else if (isAdminEmail(userEmail)) {
      esActivo = true;
    }

    if (!esActivo) {
      return NextResponse.json({ error: "Acceso denegado: Vendedor inactivo o no autorizado" }, { status: 403 });
    }

    const snap = await admin.firestore().collection("notificaciones").where("afiliadoEmail", "==", userEmail).get();

    const notificaciones = snap.docs.flatMap((d) => {
      const data = d.data();
      if (commissionHistoryAfter && (typeof data.comisionAsociada === 'number' || /comisi[oó]n/i.test(String(data.mensaje ?? '')))) {
        const notificationDate = typeof data.fecha === 'string' ? Date.parse(data.fecha) : data.fecha?.toMillis?.();
        if (!Number.isFinite(notificationDate) || notificationDate <= Date.parse(commissionHistoryAfter)) return [];
      }
      // FILTRAR Y SANITIZAR CUALQUIER INFORMACIÓN FINANCIERA PRIVADA DE COMISIONES
      let msj = data.mensaje || "";
      if (msj.includes("Comisión asignada") || msj.includes("%")) {
        // Limpiar texto que contenga detalles de comisión
        msj = msj.split(". Comisión")[0] + ".";
      }

      return [{
        id: d.id,
        operacionId: data.operacionId || null,
        tipo: data.tipo || "OPERATIVA",
        mensaje: msj,
        fecha: data.fecha || new Date().toISOString(),
        leida: data.leida === true,
        clienteNombre: data.clienteNombre || null,
        cuotaAsociada: data.cuotaAsociada || null
      }];
    });

    notificaciones.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    return NextResponse.json({ notificaciones });

  } catch (error: unknown) {
    console.error("Error en GET /api/afiliado/notificaciones:", error);
    return NextResponse.json({ error: "No se pudieron consultar las notificaciones." }, { status: 500 });
  }
}

export async function PATCH(req:Request){return legacyAffiliateAction(req,'READ');}
