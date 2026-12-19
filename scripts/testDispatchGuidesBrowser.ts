import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin } from '../src/lib/firebaseAdmin';
import { CatalogBrowser } from './helpers/catalogBrowser';
import { guideTestOwner, syntheticPassword } from './testDispatchGuidesEmulator';
import { syntheticGuideDraft } from './testDispatchGuides';
async function main() {
  const { owner } = await guideTestOwner(), db = admin.firestore(), prefix = 'guide-browser-' + randomUUID();
  for (const collection of ['solicitudes', 'solicitudes_cuenta']) await db.collection(collection).doc(prefix).set({ nombreCompleto: 'Persona Sintética Compartida', dni: '22000000', telefono: '0000000000', domicilio: 'Dirección Sintética 123', localidad: 'Lincoln, Buenos Aires', fechaCreacion: new Date().toISOString() });
  const browser = await CatalogBrowser.open({ origin: 'http://localhost:3300', debugPort: 19327 });
  try {
    await browser.navigate('/login'); await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'", 'synthetic login'); await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(owner.email)},${JSON.stringify(syntheticPassword)}).then(()=>true)`);
    await browser.navigate('/admin/guias-traslado'); await browser.until("!!document.querySelector('[data-testid=dispatch-guides]')&&!document.body.innerText.includes('Cargando guías')", 'workspace');
    await browser.clickText('Nueva guía X');
    for (const [key, value] of Object.entries(syntheticGuideDraft.issuer)) await browser.change(`[name="${key}"]`, value);
    for (const key of ['issueDate', 'vehiclePlate', 'driverName', 'driverDni', 'clientName', 'clientTaxId', 'destinationAddress', 'destinationCity', 'clientPhone', 'supplierName', 'originalRemitoNumber', 'originalRemitoDate', 'notes'] as const) await browser.change(`[name="${key}"]`, syntheticGuideDraft[key]);
    await browser.change('[aria-label="Descripción 1"]', syntheticGuideDraft.items[0].description); await browser.change('[aria-label="Serie 1"]', 'SERIE-PRUEBA');
    await browser.click('form details summary'); await browser.clickText('Consultar destinatarios'); await browser.until("document.body.innerText.includes('Persona Sintética Compartida')", 'source recipients');
    await browser.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Persona Sintética Compartida')).click()");
    assert.equal(await browser.evaluate("document.querySelector('[name=clientName]').value"), 'Persona Sintética Compartida');
    // A matching person in the second collection remains independently selectable.
    await browser.evaluate("(()=>{const s=document.querySelector('[aria-label=\"Fuente de destinatarios\"]');s.value='solicitudes';s.dispatchEvent(new Event('change',{bubbles:true}));})()");await browser.clickText('Consultar destinatarios');await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('solicitudes/guide-browser-'))", 'second collection');
    await browser.clickText('Usar carga manual'); await browser.change('[name="clientName"]', prefix); await browser.change('[name="clientTaxId"]', '20000000'); await browser.change('[name="destinationAddress"]', 'Calle de Prueba 456'); await browser.change('[name="destinationCity"]', 'Lincoln, Buenos Aires');
    assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Emitir y guardar guía').disabled"), true);
    await browser.click('input[type=checkbox]'); await browser.change('[name="notes"]', 'Cambio después de confirmar'); assert.equal(await browser.evaluate("document.querySelector('input[type=checkbox]').checked"), false); await browser.click('input[type=checkbox]');
    for (const width of [1280, 390, 320]) { await browser.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 }); await browser.overflow('guide form ' + width); await browser.screenshot('dispatch-guide-form-' + width + '.png'); }
    await browser.clickText('Emitir y guardar guía'); await browser.until("document.body.innerText.includes('emitida y guardada')", 'issued');
    const emitted = (await db.collection('dispatch_guides').where('clientName', '==', prefix).get()).docs; assert.equal(emitted.length, 1); const id = emitted[0].id, number = emitted[0].get('number');
    await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Ver / Imprimir PDF'&&!b.disabled)", 'PDF ready'); await browser.clickText('Ver / Imprimir PDF'); await browser.until("!!document.querySelector('iframe[title=\"Vista previa de guía de traslado\"]')", 'pdf viewer');
    const pdf = await browser.evaluate<string>("document.querySelector('iframe[title=\"Vista previa de guía de traslado\"]').src"); assert(pdf.startsWith('blob:'));
    await browser.evaluate("(()=>{const s=document.querySelector('[aria-label=\"Copias del PDF\"]');s.value='2';s.dispatchEvent(new Event('change',{bubbles:true}));})()"); await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Ver / Imprimir PDF'&&!b.disabled)", 'PDF ready'); await browser.clickText('Ver / Imprimir PDF');
    await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Marcar en tránsito'&&!b.disabled)", 'status ready'); await browser.clickText('Marcar en tránsito'); await browser.clickText('Confirmar cambio de estado'); await browser.until("document.body.innerText.includes('Estado actualizado.')", 'status'); assert.equal((await db.collection('dispatch_guides').doc(id).get()).get('status'), 'en_transito');
    await browser.navigate('/admin/guias-traslado'); await browser.until("!document.body.innerText.includes('Cargando guías')&&!!document.querySelector('[aria-label=\"Buscar guías\"]')", 'reload history');
    await browser.change('[aria-label="Buscar guías"]', number); await browser.clickText('Aplicar filtros'); await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Aplicar filtros'&&!b.disabled)", 'filter completed');
    for(let page=0;page<10&&!await browser.evaluate(`document.querySelector('tbody').innerText.includes(${JSON.stringify(number)})`);page++){await browser.clickText('Consultar siguientes guías');await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Aplicar filtros'&&!b.disabled)", 'next search page');}
    assert.equal(await browser.evaluate("document.querySelectorAll('tbody tr').length"), 1);
    await browser.clickText('Duplicar'); await browser.until("!!document.querySelector('[name=clientName]')", 'duplicate draft'); assert.equal(await browser.evaluate("document.querySelector('[name=clientName]').value"), prefix); assert.equal((await db.collection('dispatch_guides').where('clientName', '==', prefix).get()).size, 1);
    assert.equal(await browser.evaluate("document.querySelector('input[type=checkbox]').checked"), false);
    await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)'); await browser.until("!!document.querySelector('input[type=password]')", 'logout clears private data');
    assert.deepEqual(browser.externalFirebase, []); assert.equal(browser.storageWrites, 0);
    console.log('PASS browser desktop/mobile: manual form, separate recipient collections, confirmation invalidation, emission, private PDF/copies, status, recovery after reload, search, duplication without issue, logout. No production connections.');
  } catch(error) { await browser.screenshot('dispatch-guide-browser-failure.png'); console.log(await browser.evaluate("document.querySelector('form')?.innerText.slice(-2000)")); throw error; } finally { await browser.close(); await admin.app().delete(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
