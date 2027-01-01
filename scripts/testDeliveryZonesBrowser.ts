import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { admin } from "../src/lib/firebaseAdmin";
import { ADMIN_EMAIL } from "../src/lib/adminIdentity";
import { noDeliveryMessage } from "../src/lib/deliveryZones";
import { saveDeliveryZone } from "../src/lib/deliveryZonesServer";
import { ars } from "../src/lib/storePrices";
import { deliveryTestPrices as prices } from "./helpers/deliveryFixture";
import { CatalogBrowser } from "./helpers/catalogBrowser";
import { publicFixture } from "./helpers/catalogC4Fixtures";

const db = admin.firestore();
const run = randomUUID();
const product = publicFixture("entrega-" + run, "Heladera de prueba " + run.slice(0, 6));
const first = { localidad: "Villa Ficticia", codigoPostal: "0237" };
const second = { localidad: "Puerto de Prueba", codigoPostal: "0237" };
const single = { localidad: "Ciudad Modelo", codigoPostal: "0238" };
const productRef = db.collection("catalogo_publico").doc(product.referenciaId);
const cp = 'input[name="codigoPostal"]';
const select = 'select[name="localidad"]';
const go = 'form button[type="submit"]';
const client = "Prueba local " + run;

async function main() {
  assert.equal(ADMIN_EMAIL, "admin-zonas@example.test");
  assert.equal(process.env.NEXT_PUBLIC_E2E_TEST_MODE, "1");
  const codes = ["0237", "0238", "0239"];
  const fixtures = db.collection("zonas_entrega").where("codigoPostal", "in", codes);
  assert.ok((await fixtures.get()).empty, "Test postal codes in use");
  const password = randomUUID();
  let uid: string | undefined;
  const browser = await CatalogBrowser.open({ origin: "http://127.0.0.1:3000", debugPort: 9239 });
  const has = (text: string) => browser.until("document.body.innerText.includes(" + JSON.stringify(text) + ")", text);
  const exists = (selector: string) => browser.until("!!document.querySelector(" + JSON.stringify(selector) + ")", selector);
  const canContinue = () => browser.until(`document.querySelector('${go}')?.disabled === false`, "active destination");
  const blocked = async () => assert.equal(await browser.evaluate(`document.querySelector('${go}').disabled`), true);
  const choose = async () => {
    await exists(select);
    assert.deepEqual(await browser.evaluate(`[...document.querySelector('${select}').options].map(o=>o.value)`),
      ["", second.localidad, first.localidad]);
    await blocked();
    await browser.evaluate(`(()=>{const s=document.querySelector('${select}');s.value='${first.localidad}';s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
    await canContinue();
  };
  const blockedURLs = ["*wa.me/*", "*whatsapp.com/*", "*googleapis.com/v1/projects/*", "*firebasestorage.googleapis.com/*"];
  const add = async (destination: typeof first) => {
    await browser.change("input[name=localidad]", destination.localidad);
    await browser.change(cp, destination.codigoPostal);
    await browser.clickText("Agregar en pausa");
    await has("se agregó en pausa");
  };
  // El emulador puede contener otras zonas. Solo accionar sobre las filas de esta prueba.
  const toggle = (action: "Activar" | "Pausar", zone: typeof first) =>
    browser.click('button[aria-label="' + action + " " + zone.localidad + ", CP " + zone.codigoPostal + '"]');
  try {
    uid = (await admin.auth().createUser({ email: ADMIN_EMAIL, password, emailVerified: true })).uid;
    await browser.command("Network.setBlockedURLs", { urls: blockedURLs });
    await browser.command("Page.addScriptToEvaluateOnNewDocument", {
      source: `navigation.addEventListener('navigate', e => {
        const url = new URL(e.destination.url);
        if (url.hostname==='wa.me') { window.testMessage=url.searchParams.get('text'); e.preventDefault(); }
      })`,
    });
    await productRef.create({ ...product, planesPublicados: [], storePrices: prices });
    await browser.command("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    await browser.navigate("/login");
    await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'", "Auth emulator");
    await browser.evaluate(`window.__FIREBASE_SIGN_IN__('${ADMIN_EMAIL}','${password}').then(()=>true)`);
    await browser.navigate("/admin/zonas-entrega");
    await browser.until("document.querySelector('input[name=localidad]') && !document.querySelector('form button').disabled", "admin panel");
    // Resultados locales controlados. La API y los permisos se verifican en la suite de emuladores.
    await browser.evaluate(`(() => {
      const original = window.fetch;
      let fail = true;
      window.fetch = async (url, options) => {
        if (!String(url).startsWith('/api/admin/zonas-entrega/buscar?')) return original(url, options);
        if (fail) { fail = false; return new Response("", {status:503}); }
        return Response.json({coincidencias:[
          { localidad: "Villa Ficticia", partido: "Zona Norte", codigoPostal: "0239" },
          { localidad: "Villa Ficticia", partido: "Zona Sur", codigoPostal: "0237" },
        ], hayMas:false});
      };
    })()`);
    const province = (id: string) => browser.evaluate(`(() => {
      const select=document.querySelector("select[name=provincia]");
      select.value=${JSON.stringify(id)};
      select.dispatchEvent(new Event("change",{bubbles:true}));
    })()`);
    const postalValue = () => browser.evaluate("document.querySelector('input[name=codigoPostal]').value");
    await province("B");
    await browser.change("input[name=localidad]", "Villa Fic");
    await has("No pudimos consultar Correo Argentino");
    await browser.clickText("Reintentar");
    await has("Zona Norte");
    await has("Zona Sur");
    assert.equal(await postalValue(), "");
    await browser.command("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await browser.overflow("postal lookup");
    await browser.evaluate("document.querySelector('form').scrollIntoView()");
    await browser.screenshot("zonas-correo.png");
    const chooseCP = () => browser.evaluate(`[...document.querySelectorAll("button")].find(b=>b.innerText.includes("Usar CP 0237")).click()`);
    await chooseCP();
    assert.equal(await postalValue(), first.codigoPostal);
    assert.equal(await browser.evaluate("document.querySelector('input[name=localidad]').value"), first.localidad);
    await province("C");
    assert.equal(await postalValue(), "");
    await has("el CP depende de la calle");
    await browser.evaluate(`(() => {
      const data=new DataTransfer(); data.setData("text/plain","C0239ABC");
      document.querySelector("input[name=codigoPostal]").dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    })()`);
    assert.equal(await postalValue(), "0239");
    await browser.change(cp, "");
    await province("B");
    await has("Zona Sur");
    await chooseCP();
    await browser.change("input[name=localidad]", "Villa");
    assert.equal(await postalValue(), "");
    await has("Zona Sur");
    await chooseCP();
    await browser.command("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    await browser.clickText("Agregar en pausa");
    await has("se agregó en pausa");
    console.log("Mobile postal lookup, retry, selection, province change, pasted CPA and paused creation OK");
    await browser.change("input[name=localidad]", "  VILLA   ficticia ");
    await browser.change(cp, first.codigoPostal);
    await browser.clickText("Agregar en pausa");
    await has("ya está cargada");
    await toggle("Activar", first);
    await has("se activó");
    await browser.navigate("/admin/zonas-entrega");
    await has("Villa Ficticia");
    await toggle("Pausar", first);
    await has("se pausó");
    await toggle("Activar", first);
    await has("se activó");
    await add(second);
    await toggle("Activar", second);
    await has("Puerto de Prueba (CP 0237) se activó");
    await add(single);
    await toggle("Activar", single);
    await has("Ciudad Modelo (CP 0238) se activó");
    await browser.evaluate("window.scrollTo(0,0)");
    await browser.screenshot("zonas-admin.png");
    // Simular una sola lectura con zonas de referencia sin tocar la cobertura del emulador.
    await browser.evaluate(`(() => {
      const original = window.fetch;
      window.fetch = async (url, options) => {
        if (url !== '/api/admin/zonas-entrega' || options?.method !== 'GET') return original(url, options);
        window.fetch = original;
        return Response.json({zonas:[
          {localidad:'Capital Federal',codigoPostal:'1431',activa:false},
          {localidad:'Ciudad Autónoma de Buenos Aires',codigoPostal:'1023',activa:true},
          {localidad:'CABA',codigoPostal:'0000',activa:false},
          {localidad:'Otra localidad',codigoPostal:'1431',activa:true},
        ]});
      };
    })()`);
    await browser.clickText("Actualizar");
    await has("4 de 4 zonas");
    await has("Barrios de referencia");
    await has("Sin datos para este CP");
    const filter = "input[name=filtrarZonas]";
    await browser.change(filter, "1431");
    await has("2 de 4 zonas");
    assert.equal(await browser.evaluate("document.querySelectorAll('tbody tr')[1].innerText.includes('Urquiza')"), false);
    await browser.change(filter, "villa ortuzar");
    await has("1 de 4 zonas");
    await has("Villa Urquiza, Parque Chas, Saavedra, Villa Ortúzar");
    await browser.command("Emulation.setDeviceMetricsOverride", { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    await browser.overflow("barrios de Capital Federal");
    assert.equal(await browser.evaluate("document.querySelector('tbody').innerText.includes('Datos parciales')"), true);
    await browser.change(filter, "Recoleta");
    await has("CP 1023");
    assert.equal(await browser.evaluate("document.querySelector('tbody').innerText.includes('Datos parciales')"), false);
    await browser.change(filter, "sin coincidencias");
    await has("No hay zonas que coincidan");
    console.log("Barrios de CABA, CP compartido, filtro, datos parciales y vista móvil OK");
    await browser.evaluate("window.__FIREBASE_SIGN_OUT__().then(()=>true)");
    console.log("Admin panel OK");

    await browser.command("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    // Sólo esta pestaña de prueba necesita mostrar las tarjetas. Se conserva la
    // preferencia de visibilidad del emulador y se leen los productos por la API real.
    const visibility = await fetch("http://127.0.0.1:3000/api/catalogo-visibilidad");
    assert.equal(visibility.status, 200);
    if ((await visibility.json()).homeVisible === false) {
      await browser.command("Page.addScriptToEvaluateOnNewDocument", {
        source: `const originalFetch = window.fetch;
          window.fetch = (url, init) => url === '/api/catalogo-visibilidad'
            ? Promise.resolve(Response.json({homeVisible:true})) : originalFetch(url, init);`,
      });
      console.log("Local catalog hidden. Simulating visibility only in this test tab.");
    }
    await browser.navigate("/productos?q=" + encodeURIComponent(product.nombre));
    const link = '[data-public-reference="' + product.referenciaId + '"] a[href^="/solicitar"]';
    await exists(link);
    const getnet = '[data-public-reference="' + product.referenciaId + '"] button.store-request';
    await browser.click(getnet);
    await exists("dialog[open] " + cp);
    await browser.change("dialog[open] " + cp, single.codigoPostal);
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.overflow("mobile Getnet");
    await saveDeliveryZone(db, single, false);
    await browser.click("dialog[open] " + go);
    await has(noDeliveryMessage);
    assert.equal(await browser.evaluate("!!window.testMessage"), false);
    await saveDeliveryZone(db, single, true);
    await browser.clickText("Reintentar");
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.click("dialog[open] " + go);
    await browser.until("!!window.testMessage && !document.querySelector('dialog[open]')", "Getnet WhatsApp");
    const message = await browser.evaluate<string>("window.testMessage");
    for (const value of [product.nombre, product.referenciaId, "Visa en 3 cuotas", "Getnet",
      ars(prices.visaPayment), ars(prices.visaPayment * 3), single.localidad, single.codigoPostal]) {
      assert.ok(message.includes(value), value);
    }
    await browser.evaluate("window.testMessage=null");
    console.log("Getnet, price, pause before WhatsApp and mobile dialog OK");
    await browser.click(link);
    await exists(cp);
    await has("3 cuotas de");
    assert.equal(await browser.evaluate(`document.querySelector('${cp}').inputMode`), "numeric");
    await browser.change(cp, single.codigoPostal);
    await has("Sí, hacemos entregas en " + single.localidad);
    await canContinue();
    await browser.change(cp, "023");
    await blocked();
    assert.equal(await browser.evaluate("document.body.innerText.includes('Ciudad Modelo')"), false);
    await browser.change(cp, "0239");
    await has(noDeliveryMessage);
    await blocked();
    await browser.command("Network.setBlockedURLs", { urls: [...blockedURLs, "*api/public/zonas-entrega*"] });
    await browser.change(cp, first.codigoPostal);
    await has("Revisá tu conexión");
    await blocked();
    await browser.command("Network.setBlockedURLs", { urls: blockedURLs });
    await browser.clickText("Reintentar");
    await choose();
    await browser.overflow("mobile delivery");
    assert.ok(await browser.evaluate(`document.querySelector('${select}').getBoundingClientRect().height>=44`));
    await browser.screenshot("zonas-celular.png");
    await saveDeliveryZone(db, first, false);
    await browser.click(go);
    await has(noDeliveryMessage);
    await blocked();
    await saveDeliveryZone(db, first, true);
    await browser.clickText("Reintentar");
    await choose();
    await browser.click(go);
    await exists("input[autocomplete=name]");
    await browser.change("input[autocomplete=name]", client);
    await browser.change("input[type=tel]", "0000000000");
    await saveDeliveryZone(db, first, false);
    await browser.click(go);
    await has(noDeliveryMessage);
    await blocked();
    assert.ok((await db.collection("solicitudes_cuenta").where("nombreCompleto", "==", client).get()).empty);
    await browser.change(cp, single.codigoPostal);
    await canContinue();
    await browser.click(go);
    await exists("input[autocomplete=name]");
    assert.equal(await browser.evaluate("document.querySelector('input[autocomplete=name]').value"), client);
    assert.equal(await browser.evaluate("!!document.querySelector('select[aria-label=\"Plan publicado\"]')"), false);
    assert.ok((await browser.evaluate<string>("document.querySelector('.store-visa').textContent")).includes(ars(prices.visaPayment)));
    await browser.click(go);
    await browser.until("!!window.testMessage", "intercepted WhatsApp");
    const text = await browser.evaluate<string>("window.testMessage");
    for (const term of [product.nombre, single.localidad, single.codigoPostal]) assert.ok(text.includes(term), term);
    const saved = await db.collection("solicitudes_cuenta").where("nombreCompleto", "==", client).get();
    assert.equal(saved.size, 1);
    const data = saved.docs[0].data();
    assert.deepEqual([data.productoId, data.productoNombre, data.planElegido, data.montoCuota, data.localidad, data.codigoPostal],
      [product.referenciaId, product.nombre, undefined, undefined, single.localidad, single.codigoPostal]);
    console.log("Catalog, network retry, pause on both steps, mobile selector, request and WhatsApp OK");

    await browser.navigate("/");
    await browser.until("document.readyState === 'complete' && typeof window.__FIREBASE_SIGN_IN__==='function'", "home ready");
    await browser.delay(400);
    await browser.clickText("Solicitá una compra");
    await exists("dialog[open] " + cp);
    await browser.change("dialog[open] " + cp, single.codigoPostal);
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.overflow("mobile WhatsApp");
    await browser.screenshot("zonas-whatsapp.png");
    await browser.click("dialog[open] " + go);
    await browser.until("window.testMessage?.includes('Ciudad Modelo (CP 0238)')", "direct WhatsApp");
    await browser.change("#contacto " + cp, single.codigoPostal);
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.click("#contacto " + go);
    await exists("#contacto textarea");
    await browser.change("#contacto input[autocomplete=name]", client);
    await browser.change("#contacto input[type=tel]", "0000000001");
    await browser.change("#contacto textarea", "Producto fuera del catálogo");
    await browser.click("#contacto " + go);
    await browser.until("window.testMessage?.includes('Producto fuera del catálogo') && window.testMessage.includes('Ciudad Modelo (CP 0238)')", "quick form");
    const quick = (await db.collection("solicitudes_cuenta").where("nombreCompleto", "==", client).get())
      .docs.find(doc => !doc.get("productoId"));
    assert.equal(quick?.get("codigoPostal"), single.codigoPostal);
    assert.equal(quick?.get("localidad"), single.localidad);

    await browser.navigate("/productos/" + product.referenciaId);
    await has("Consultar pago al contado");
    await browser.until("document.readyState === 'complete' && typeof window.__FIREBASE_SIGN_IN__==='function'", "detail ready");
    await browser.delay(400);
    await exists("button[aria-label='Consultar por WhatsApp']");
    await browser.click("button[aria-label='Consultar por WhatsApp']");
    await exists("dialog[open] " + cp);
    await browser.change("dialog[open] " + cp, single.codigoPostal);
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.click("dialog[open] " + go);
    await browser.until(`window.testMessage?.includes('${product.referenciaId}') && window.testMessage.includes('Ciudad Modelo (CP 0238)')`, "detail WhatsApp");
    await browser.click('a[href^="/solicitar?id="]');
    await exists(cp);
    await has(product.nombre);
    await blocked();
    await productRef.update({ storePrices: null });
    await browser.navigate("/productos/" + product.referenciaId);
    await has("Consultar precio");
    assert.equal(await browser.evaluate("!!document.querySelector('button.store-request')"), false);
    await browser.click('a[href^="/solicitar?id="]');
    await exists(cp);
    await has(product.nombre);
    await blocked();
    await browser.navigate("/servicio-de-compra");
    await exists("#contacto " + cp);
    await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'", "service ready");
    await browser.delay(400);
    await browser.change("#contacto " + cp, single.codigoPostal);
    await has("Sí, hacemos entregas en Ciudad Modelo");
    await browser.click("#contacto " + go);
    await exists("#contacto textarea");
    console.log("Quick forms, detail purchase link and request without price OK");
    assert.deepEqual(browser.externalFirebase, []);
    assert.equal(browser.storageWrites, 0);
    console.log("Direct WhatsApp OK. No external Firebase or uploads.");
  } catch (error) {
    await browser.screenshot("zonas-error.png").catch(() => {});
    throw error;
  } finally {
    await browser.close();
    const batch = db.batch();
    for (const doc of (await fixtures.get()).docs) {
      if ([first, second, single].some(d => d.localidad === doc.get("localidad") && d.codigoPostal === doc.get("codigoPostal"))) batch.delete(doc.ref);
    }
    for (const doc of (await db.collection("solicitudes_cuenta").where("nombreCompleto", "==", client).get()).docs) {
      batch.delete(doc.ref);
      batch.delete(db.collection("alertas_admin").doc(doc.id));
    }
    batch.delete(productRef);
    await batch.commit();
    if (uid) await admin.auth().deleteUser(uid);
  }
}

main().finally(() => admin.app().delete()).catch(error => { console.error(error); process.exitCode = 1; });
