import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogOffer } from "../src/components/CatalogOffer";
import type { OfferDetails } from "../src/lib/catalogOfferProjection";
import { catalogSortOptions, filterPublicCatalog } from "../src/lib/publicCatalogFilters";
import { publicFixture } from "./helpers/catalogC4Fixtures";

const offer: OfferDetails = {
  cash: 12345678, cashEnabled: true, net: 10000000, cashExtra: "Solo pago completo",
  from: "2026-01-01", until: "2026-12-31", territory: "Zona de prueba", availability: "Disponible",
  plans: [{ count: 8, payment: 2300050, total: 18400400, cftea: 45,
    calendar: "ENTREGA_30D", days: [0, 30, 60, 90, 120, 150, 180, 210] }],
};
const product = { ...publicFixture(), offer, planesPublicados: [{ cuotas: 8, cuotaEstimada: 23000.5 }] };
const props = { name: product.nombre, id: product.referenciaId };
const hidden = /contado|sin impuestos nacionales|123\.456,78|100\.000,00|Solo pago completo|pago completo contra entrega/i;

for (const detail of [false, true]) {
  for (const cashEnabled of [true, false]) {
    const html = renderToStaticMarkup(<CatalogOffer {...props} {...offer} cashEnabled={cashEnabled} detail={detail} />);
    assert.doesNotMatch(html, hidden);
    assert.match(html, /8 cuotas de .*23\.000,50/);
    assert.match(html, /CFTEA 45/);
    assert.match(html, /cuotas=8/);
  }
  const legacy = renderToStaticMarkup(<CatalogOffer {...props} publishedPlans={product.planesPublicados} detail={detail} />);
  assert.doesNotMatch(legacy, hidden);
  assert.match(legacy, /8 cuotas estimadas/);
  const consultation = renderToStaticMarkup(<CatalogOffer {...props} {...offer} plans={[]} detail={detail} />);
  assert.doesNotMatch(consultation, hidden);
  assert.match(consultation, /Consultar condiciones/);
}

const admin = renderToStaticMarkup(<CatalogOffer {...props} {...offer} preview />);
assert.match(admin, /Precio de contado/);
assert.match(admin, /123\.456,78/);
assert.match(admin, /Solo pago completo/);
const sorts = catalogSortOptions([product]);
assert.ok(sorts.some(row => row.value === "8-asc"));
assert.ok(!sorts.some(row => row.value.startsWith("cash-")));
const another = { ...product, nombre: "Zeta", offer: { ...offer, cash: 100000 } };
assert.equal(filterPublicCatalog([another, product], new URLSearchParams("orden=cash-asc"))[0], product);
console.log("PASS cuotas públicas, consulta sin plan, orden y vista privada de Administración");
