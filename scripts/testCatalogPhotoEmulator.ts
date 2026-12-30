import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { GET } from "../src/app/api/catalogo/[id]/vista-previa.jpg/route";
import { admin } from "../src/lib/firebaseAdmin";
import { catalogPreview, publicSiteOrigin } from "../src/lib/publicSiteMetadata";
import { publicFixture } from "./helpers/catalogC4Fixtures";

async function run() {
  const id = `foto catálogo ${randomUUID()}`;
  const doc = admin.firestore().collection("catalogo_publico").doc(id);
  const url = `${publicSiteOrigin}/api/catalogo/${encodeURIComponent(id)}/vista-previa.jpg`;
  const get = () => GET(new Request(url), { params: Promise.resolve({ id }) });
  const product = publicFixture(id, "Termotanque");
  assert.equal((await get()).status, 404);
  await doc.create({ ...product, proveedor: "PRIVADO" });
  try {
    for (const format of ["jpeg", "png", "webp"] as const) {
      const bytes = await sharp({ create: { width: 173, height: 282, channels: 3, background: "red" } })
        .toFormat(format).toBuffer();
      const imagenUrls = [`data:image/${format};base64,${bytes.toString("base64")}`, "/otra.jpg"];
      await doc.update({ imagenUrls });
      const preview = catalogPreview({ ...product, imagenUrls });
      assert.deepEqual(preview.openGraph?.images, [{ url, alt: product.nombre, width: 600, height: 600 }]);
      assert.deepEqual(preview.twitter?.images, preview.openGraph?.images);
      const response = await get();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "image/jpeg");
      assert.equal(response.headers.get("cache-control"), "no-store");
      const body = Buffer.from(await response.arrayBuffer());
      assert.equal(Number(response.headers.get("content-length")), body.length);
      assert.equal(body.includes("PRIVADO"), false);
      const { data, info } = await sharp(body).raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height], [600, 600]);
      assert.ok(data[1] > 245 && data[(300 * 600 + 300) * 3 + 1] < 10, "Bordes blancos sin recorte");
    }
    await doc.update({ publicado: false });
    assert.equal((await get()).status, 404);
    for (const source of ["https://example.org/photo.jpg", "data:image/svg+xml;base64,PHN2Zy8+",
      "data:image/jpeg;base64,/9j/" + "A".repeat(80)]) {
      await doc.update({ publicado: true, imagenUrls: [source] });
      assert.equal((await get()).status, 404);
    }
    console.log("PASS fotos integradas, proporciones, privacidad, entradas inválidas y despublicación");
  } finally {
    await doc.delete();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => admin.app().delete());
