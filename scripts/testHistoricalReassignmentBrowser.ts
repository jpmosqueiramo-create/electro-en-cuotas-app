import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { admin } from '../src/lib/firebaseAdmin';
import { historicalSaleDetail } from '../src/lib/historicalSalesServer';
import type { ProductionRuntime } from '../src/lib/productionV2/runtime';
import { adminEmail, adminPassword } from './helpers/adminSolicitudesFixtures';
import { CatalogBrowser } from './helpers/catalogBrowser';
import { startProductionBrowserServer } from './helpers/productionAdapterBrowserServer';

export async function testHistoricalReassignmentBrowser(runtime: ProductionRuntime, id: string, first: string, second: string) {
  const server = await startProductionBrowserServer(runtime);
  try {
    const browser = await CatalogBrowser.open();
    try {
      const read = async () => (await historicalSaleDetail(admin.firestore(), id, null))!;
      const choose = async (value: string) => {
        await browser.clickText('Reasignar venta');
        await browser.until("!!document.querySelector('[name=assignmentVendor]')", 'destinos');
        await browser.evaluate(`(() => {
          const select = document.querySelector('[name=assignmentVendor]');
          select.value = ${JSON.stringify(value)};
          select.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
      };
      const saved = () => browser.until("!document.querySelector('[name=assignmentVendor]') && !!document.querySelector('dialog [role=status]')", 'reasignación guardada');
      await browser.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await browser.navigate('/login');
      await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'", 'autenticación local');
      await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(adminPassword)}).then(()=>true)`);
      await browser.navigate('/admin/ventas-anteriores');
      await browser.until("!!document.querySelector('[data-historical-sale]')", 'listado de ventas');
      await browser.click('[data-historical-sale] button');
      await browser.until("!!document.querySelector('[data-testid=historical-detail]')", 'detalle');
      const original = await read();
      await choose(first);
      assert.equal(await browser.evaluate("document.querySelectorAll('[name=transferCommission]:checked').length"), 0);
      assert.equal(await browser.evaluate(`document.querySelector('[name=transferCommission][value="3"]').disabled`), true);
      await browser.click('[name=transferCommission][value="1"]');
      await browser.overflow('reasignación móvil');
      await browser.screenshot('historical-assignment-390.png');
      await browser.clickText('Confirmar reasignación');
      await saved();
      const after = await read();
      assert.equal(after.vendorId, first);
      assert.equal(after.commissionByInstallment![1].vendorId, first);
      assert.deepEqual(after.commissionByInstallment![3], original.commissionByInstallment![3]);

      await browser.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await choose(second);
      await browser.clickText('Seleccionar todas');
      assert.equal(await browser.evaluate("document.querySelectorAll('[name=transferCommission]:checked').length"), 2);
      await browser.clickText('Desmarcar todas');
      await browser.overflow('reasignación escritorio');
      await browser.clickText('Confirmar reasignación');
      await saved();
      assert.deepEqual((await read()).commissionByInstallment, after.commissionByInstallment);
      await browser.clickText('Reasignar venta');
      await browser.until("!!document.querySelector('[name=transferCommission]')", 'comisiones del vendedor afiliado previo');
      await browser.click('[name=transferCommission][value="2"]');
      await browser.clickText('Confirmar reasignación');
      await saved();
      await browser.navigate('/admin/ventas-anteriores');
      await browser.until("document.querySelector('[data-historical-sale]')?.innerText.includes('Ana')", 'vendedor afiliado actualizado');
      const final = await read();
      assert.equal(final.vendorId, second);
      assert.equal(final.commissionByInstallment![2].vendorId, second);
      assert.deepEqual(final.payments, original.payments);
      assert.deepEqual(browser.externalFirebase, []);
      assert.equal(browser.storageWrites, 0);
      console.log('HISTORICAL_REASSIGNMENT_BROWSER_390_1280=PASS');
    } finally { await browser.close(); }
  } finally { await server.stop(); }
}
