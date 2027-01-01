import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { admin } from "../src/lib/firebaseAdmin";
import { ADMIN_EMAIL } from "../src/lib/adminIdentity";
import * as manage from "../src/app/api/admin/zonas-entrega/route";
import * as coverage from "../src/app/api/public/zonas-entrega/route";
import { POST as submit } from "../src/app/api/public/solicitudes/route";
import { deliveryTestPrices as prices } from "./helpers/deliveryFixture";
import { publicFixture } from "./helpers/catalogC4Fixtures";
import { publicCatalogSelection } from "../src/lib/publicCatalogContract";

const db = admin.firestore();
const run = randomUUID();
const users: string[] = [];
const requestIds: string[] = [];
const cp = "0138";
const first = { codigoPostal: cp, localidad: "Villa Prueba " + run };
const second = { codigoPostal: cp, localidad: "Zona Sur " + run };
const product = publicFixture("zona-" + run, "Heladera ficticia");
const productRef = db.collection("catalogo_publico").doc(product.referenciaId);

async function login(email: string) {
  const password = randomUUID();
  const user = await admin.auth().createUser({ email, password, emailVerified: true });
  users.push(user.uid);
  const response = await fetch("http://" + process.env.FIREBASE_AUTH_EMULATOR_HOST +
    "/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.ok(response.ok);
  return (await response.json()).idToken as string;
}

function request(method: string, data?: object, token?: string) {
  return new Request("http://localhost/api", { method, body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) } });
}

async function lookup(value: string) {
  const response = await coverage.GET(new Request("http://localhost/api?cp=" + value));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  return (await response.json()).localidades as string[];
}

async function main() {
  assert.equal(ADMIN_EMAIL, "admin-zonas@example.test", "Use the isolated emulator admin identity");
  const token = await login(ADMIN_EMAIL);
  const outsider = await login(run + "@example.test");
  const add = (body: object) => manage.POST(request("POST", body, token));
  const list = async () => (await (await manage.GET(request("GET", undefined, token))).json()).zonas;
  const change = async (destination: typeof first, activa: boolean) => {
    const result = await manage.PATCH(request("PATCH", { ...destination, activa }, token));
    assert.equal(result.status, 200);
    assert.deepEqual((await result.json()).zona, { ...destination, activa });
  };
  const check = (body: object) => coverage.POST(request("POST", body));
  assert.deepEqual(await lookup(cp), [], "Use a spare test CP");
  assert.equal((await manage.POST(request("POST", first))).status, 401);
  assert.equal((await manage.POST(request("POST", first, outsider))).status, 403);
  assert.equal((await manage.GET(request("GET", undefined, outsider))).status, 403);
  for (const codigoPostal of [138, "013", "01388", "01A8", " 0138"]) {
    assert.equal((await add({ ...first, codigoPostal })).status, 400);
  }
  assert.equal((await add({ ...first, localidad: "  " })).status, 400);
  assert.equal((await add({ ...first, activa: true })).status, 400);
  assert.equal((await add(first)).status, 201);
  assert.equal((await add({ ...first, localidad: "  VILLA   PRUEBA " + run + " " })).status, 409);
  const race = await Promise.all([add(second), add(second)]);
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
  assert.deepEqual((await list()).filter((z: typeof first) => z.localidad.endsWith(run)),
    [{ ...first, activa: false }, { ...second, activa: false }]);
  assert.equal((await manage.PATCH(request("PATCH", { ...first, activa: true }, outsider))).status, 403);
  const direct = await fetch("http://" + process.env.FIRESTORE_EMULATOR_HOST + "/v1/projects/" +
    process.env.GCLOUD_PROJECT + "/databases/(default)/documents/zonas_entrega/" + run, {
    method: "PATCH", headers: { Authorization: "Bearer " + outsider, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { activa: { booleanValue: true } } }),
  });
  assert.equal(direct.status, 403);
  assert.deepEqual(await lookup(cp), []);
  await change(first, true);
  assert.deepEqual(await lookup(cp), [first.localidad]);
  await change(second, true);
  assert.deepEqual(await lookup(cp), [first.localidad, second.localidad]);
  assert.equal((await check(first)).status, 200);
  assert.equal((await check({ ...first, codigoPostal: "0139" })).status, 409);

  await productRef.create({ ...product, storePrices: prices });
  const getnet = { id: product.referenciaId, name: product.nombre, visaPayment: prices.visaPayment, visaCfteaBps: prices.visaCfteaBps };
  const authorized = await check({ ...first, getnet });
  assert.equal(authorized.status, 200);
  const url = new URL((await authorized.json()).whatsapp);
  assert.equal(url.origin, "https://wa.me");
  for (const text of [first.localidad, first.codigoPostal, product.nombre, product.referenciaId, "Visa en 3 cuotas"]) {
    assert.ok(url.searchParams.get("text")?.includes(text));
  }
  await productRef.update({ "storePrices.visaPayment": prices.visaPayment + 1 });
  const stale = await check({ ...first, getnet });
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { code: "PRODUCT_CHANGED" });
  await productRef.update({ storePrices: prices, publicado: false });
  assert.equal((await check({ ...first, getnet })).status, 409);
  await productRef.update({ publicado: true });
  const input = { tipo: "consulta_v2", nombreCompleto: "Cliente ficticio", whatsapp: "0000000000",
    ...first, productoId: product.referenciaId, productoNombre: product.nombre };
  const send = (payload: object, id = randomUUID()) => {
    requestIds.push("web_" + id);
    return submit(request("POST", { submissionId: id, payload }));
  };
  await change(first, false);
  assert.equal((await check(first)).status, 409);
  assert.equal((await check({ ...first, getnet })).status, 409);
  assert.deepEqual(await lookup(cp), [second.localidad]);
  for (const payload of [input, { ...input, codigoPostal: "0139" }, { ...input, localidad: "Inexistente" }]) {
    const result = await send(payload);
    assert.equal(result.status, 409);
    assert.equal((await result.json()).code, "DELIVERY_UNAVAILABLE");
    assert.equal((await db.collection("solicitudes_cuenta").doc(requestIds.at(-1)!).get()).exists, false);
  }
  assert.equal((await send({ ...input, codigoPostal: undefined })).status, 400);
  await change(first, true);
  assert.equal((await send({ ...input, ...publicCatalogSelection(product, "3") })).status, 409);
  const id = randomUUID();
  assert.equal((await send(input, id)).status, 200);
  const saved = (await db.collection("solicitudes_cuenta").doc("web_" + id).get()).data()!;
  for (const [key, value] of Object.entries(input)) assert.equal(saved[key], value);
  assert.equal((await (await send(input, id)).json()).replay, true);
  await change(first, false);
  assert.equal((await send(input, id)).status, 409);
  await change(second, false);
  assert.deepEqual(await lookup(cp), []);
  console.log("Delivery zones OK: authorization, duplicates, persistence, shared CP, pause, transaction, replay and product.");
}

async function cleanup() {
  const zones = await db.collection("zonas_entrega").where("codigoPostal", "==", cp).get();
  const batch = db.batch();
  for (const doc of zones.docs) if (doc.get("localidad")?.endsWith(run)) batch.delete(doc.ref);
  for (const id of new Set(requestIds)) {
    batch.delete(db.collection("solicitudes_cuenta").doc(id));
    batch.delete(db.collection("alertas_admin").doc(id));
  }
  batch.delete(productRef);
  await batch.commit();
  for (const uid of users) await admin.auth().deleteUser(uid);
}

main().finally(cleanup).finally(() => admin.app().delete()).catch(error => { console.error(error); process.exitCode = 1; });
