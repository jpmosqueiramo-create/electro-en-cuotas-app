import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { catalogCategoryLabel, catalogProductType, catalogTypeOptions } from "../src/lib/catalogProductType";
import { filterPublicCatalog, sortedCatalogValues } from "../src/lib/publicCatalogFilters";
import { catalogListRows, catalogFilterOptions, filterSortCatalog } from "../src/lib/catalogAdminList";
import { createCatalogReferenceDraft } from "../src/lib/catalogReferenceEditor";
import { ReferenceConfigurator } from "../src/components/admin/references/ReferenceConfigurator";
import CatalogProductCard from "../src/components/CatalogProductCard";
import { publicFixture } from "./helpers/catalogC4Fixtures";

const pairs = [
  ["Bicicleta", "Bicicletas"], ["ASPIRADORA", "Aspiradoras"],
  ["Monopatin electrico", "Monopatines eléctricos"], ["Aire acondicionado", "Aires acondicionados"],
  ["Sartén", "Sartenes"], ["Batería de cocina", "Baterías de cocina"], ["Horno eléctrico", "Hornos eléctricos"],
  ["Microondas", "Microondas"], ["Lavarropas", "Lavarropas"], ["Secarropas", "Secarropas"],
];
for (const [singular, plural] of pairs) {
  assert.equal(catalogCategoryLabel(singular), plural);
  assert.equal(catalogCategoryLabel(plural), plural);
  assert(catalogTypeOptions.includes(plural));
}
assert.equal(catalogCategoryLabel("Especiales a pedido"), "Especiales a pedido");
assert.equal(catalogCategoryLabel(null), "");
assert.equal(catalogProductType({ nombre: "Batería de cocina 5 piezas" }), "Baterías de cocina");
assert.equal(catalogProductType({ nombre: "Kit 15" }), "Otros productos");
const products = ["Monopatín eléctrico", "Monopatines eléctricos", "Bicicleta"].map((tipoProducto, index) => ({
  ...publicFixture("model-" + index, "Modelo " + index), tipoProducto,
}));
const before = structuredClone(products);
assert.deepEqual(sortedCatalogValues(products.map(catalogProductType)), ["Bicicletas", "Monopatines eléctricos"]);
for (const key of ["q", "tipo"]) {
  for (const value of ["monopatin electrico", "Monopatines eléctricos"]) {
    assert.deepEqual(filterPublicCatalog(products, new URLSearchParams({ [key]: value })), products.slice(0, 2));
  }
}
const rows = catalogListRows(products.map(p => ({ ...p, id: p.referenciaId })));
assert.deepEqual(catalogFilterOptions(rows, "kind"), ["Bicicletas", "Monopatines eléctricos"]);
for (const kind of ["Monopatín eléctrico", "Monopatines eléctricos"]) {
  assert.equal(filterSortCatalog(rows, {kind: JSON.stringify(kind), brand:"", search:kind, sort:"name", descending:false}).length, 2);
}
const draft = createCatalogReferenceDraft(products[2]);
const noop = () => {};
const editor = renderToStaticMarkup(createElement(ReferenceConfigurator, {
  draft, onChange: noop, externalUrl: "", files: [], onExternalUrlChange: noop,
  onAddUrl: noop, onAddFiles: noop, onRemoveFile: noop,
}));
assert.match(editor, /<input[^>]*value="Bicicletas"/);
assert.match(editor, /<option value="Aspiradoras"/);
assert.equal(draft.tipoProducto, "Bicicleta");
const card = renderToStaticMarkup(createElement(CatalogProductCard, {
  product: products[2], highlight: "destacado", query: "tipo=Bicicletas", onImage: noop,
}));
assert.match(card, /href="\/productos\/model-2\?tipo=Bicicletas"/);
assert.match(card, /Compartir por WhatsApp/);
assert.match(card, /Consultar precio/);
assert.match(card, /Características/);
assert.deepEqual(products, before);
console.log("PASS categorías, enlaces anteriores, búsquedas, editor y tarjeta pública");
