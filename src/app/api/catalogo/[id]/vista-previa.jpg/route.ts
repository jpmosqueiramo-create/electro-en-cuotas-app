import sharp from "sharp";
import { catalogPhotoSize, embeddedCatalogPhoto } from "@/lib/embeddedCatalogPhoto";
import { admin } from "@/lib/firebaseAdmin";
import { readPublicCatalogReference } from "@/lib/publicCatalogReader";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let photo: string | null;
  try {
    const product = await readPublicCatalogReference(admin.firestore(), id, true);
    photo = embeddedCatalogPhoto(product?.imagenUrls[0]);
  } catch {
    return new Response(null, { status: 503, headers });
  }
  if (!photo) return new Response(null, { status: 404, headers });

  try {
    const image = sharp(Buffer.from(photo, "base64"), { limitInputPixels: 16_000_000 });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) return new Response(null, { status: 404, headers });
    const jpeg = await image.rotate().flatten({ background: "white" })
      .resize(catalogPhotoSize, catalogPhotoSize, { fit: "contain", background: "white" })
      .jpeg({ quality: 85 }).toBuffer();
    return new Response(new Uint8Array(jpeg), {
      headers: { ...headers, "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length) },
    });
  } catch {
    return new Response(null, { status: 404, headers });
  }
}
