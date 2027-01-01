import "./requireSafeEmulatorEnvironment";
import type { Firestore } from "firebase-admin/firestore";
import { listDeliveryZones, saveDeliveryZone } from "../../src/lib/deliveryZonesServer";
import type { CatalogBrowser } from "./catalogBrowser";

export async function deliveryFixture(db: Firestore, localidad = "Ciudad ficticia", codigoPostal = "0000") {
  const destination = { localidad, codigoPostal };
  const zones = await listDeliveryZones(db);
  if (!zones.some(zone => zone.codigoPostal === codigoPostal && zone.localidad === localidad)) {
    await saveDeliveryZone(db, destination);
  }
  await saveDeliveryZone(db, destination, true);
  return destination;
}

export async function confirmDeliveryFixture(browser: CatalogBrowser, codigoPostal: string) {
  await browser.until("!!document.querySelector('input[name=codigoPostal]')", "delivery check");
  await browser.change("input[name=codigoPostal]", codigoPostal);
  await browser.until("document.body.innerText.includes('Sí, hacemos entregas en')", "active delivery");
  await browser.clickText("Continuar con la consulta");
  await browser.until("!!document.querySelector('form input[autocomplete=name]')", "contact form");
}

export const deliveryTestPrices = {
  single: 60000000, transfer: 58000000, net: 49586777, transferNet: 47933884, visaPayment: 21000033, visaCfteaBps: 2830,
};
