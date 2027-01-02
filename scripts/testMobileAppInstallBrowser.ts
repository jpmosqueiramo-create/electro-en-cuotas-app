// Run against Next dev with the demo environment. No account or catalog data is needed.
import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { CatalogBrowser } from "./helpers/catalogBrowser";

async function main() {
  const origin = "http://127.0.0.1:3037";
  const browser = await CatalogBrowser.open({ origin, debugPort: 9337 });
  try {
    await browser.command("Network.setBlockedURLs", {
      urls: ["*/api/*", "*googleapis.com/*", "*:8080/*", "*:9099/*"],
    });
    const viewport = (width: number, height: number, mobile = true) => browser.command("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile,
    });
    await viewport(375, 667);
    await browser.navigate("/");
    await browser.until("typeof window.__FIREBASE_SIGN_IN__ === 'function'", "demo client");
    const { data, errors } = await browser.command("Page.getAppManifest");
    assert.deepEqual(errors, []);
    const manifest = JSON.parse(String(data));
    assert.equal(manifest.name, "Cuenta Hogar");
    assert.equal(manifest.display, "standalone");
    for (const field of ["id", "scope", "start_url"]) assert.equal(manifest[field], "/");
    const apple = await browser.evaluate<string>('document.querySelector("link[rel=apple-touch-icon]").href');
    const icons = [...manifest.icons, { src: apple, sizes: "180x180" }];
    for (const size of ["192x192", "512x512"]) {
      assert.ok(manifest.icons.some((icon: { sizes: string; purpose?: string }) =>
        icon.sizes === size && (!icon.purpose || icon.purpose === "any")));
    }
    for (const icon of icons) {
      const url = new URL(icon.src, origin);
      assert.equal(url.origin, origin);
      const response = await fetch(url);
      assert.equal(response.headers.get("content-type"), "image/png");
      const png = Buffer.from(await response.arrayBuffer());
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
    }
    const { installabilityErrors } = await browser.command("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors, []);

    const trigger = 'button[aria-controls="mobile-navigation"]';
    const install = '#mobile-navigation button[type=button]';
    const visible = `!!document.querySelector('${install}')?.getClientRects().length`;
    // A deferred native event must survive opening and closing the menu.
    assert.equal(await browser.evaluate(`(() => {
      window.promptCalls = 0;
      const event = new Event("beforeinstallprompt", { cancelable: true });
      event.prompt = async () => { window.promptCalls++; return { outcome: "dismissed" }; };
      return window.dispatchEvent(event);
    })()`), false);
    await browser.click(trigger);
    await browser.until(visible, "install action");
    const menuLinks = "[...document.querySelectorAll('#mobile-navigation a')].filter(a => a.getClientRects().length).map(a => a.getAttribute('href'))";
    const expectedLinks = ["/#modelo", "/#soluciones", "/productos", "/servicio-de-compra", "/envios", "/nosotros", "/login", "/login-afiliado"];
    assert.deepEqual(await browser.evaluate(menuLinks), expectedLinks);
    await browser.overflow("mobile menu");
    await browser.screenshot("cuenta-hogar-instalar-menu.png");
    for (const [width, height] of [[320, 568], [667, 375]]) {
      await viewport(width, height);
      await browser.overflow(`menu at ${width}px`);
      assert.ok(await browser.evaluate('document.querySelector("#mobile-navigation").getBoundingClientRect().bottom <= innerHeight'));
    }
    await viewport(375, 667);
    await browser.click(trigger);
    await browser.click(trigger);
    await browser.click(install);
    assert.equal(await browser.evaluate("window.promptCalls"), 1);

    for (const [platform, instruction] of [["iPhone", "Agregar a Inicio"], ["Android", "Instalar y crear acceso directo"]]) {
      await browser.command("Emulation.setUserAgentOverride", { userAgent: `Mozilla/5.0 (${platform}) Mobile` });
      await browser.click(install);
      await browser.until(`document.querySelector('dialog[open]')?.innerText.includes('${instruction}')`, platform);
      await browser.overflow(platform);
      await browser.screenshot(`cuenta-hogar-instalar-${platform}.png`);
      await browser.click('dialog[open] button[aria-label="Cerrar guía de instalación"]');
    }
    assert.equal(await browser.evaluate("window.promptCalls"), 1);
    await viewport(1280, 800, false);
    assert.equal(await browser.evaluate(visible), false);
    assert.equal(await browser.evaluate('window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }))'), true);
    await viewport(375, 667);
    await browser.evaluate('window.dispatchEvent(new Event("appinstalled"))');
    await browser.until(`!(${visible})`, "installed");

    // Headless Chrome ignores display-mode in Emulation.setEmulatedMedia.
    // Simulate each OS signal before hydration and verify the actual menu.
    for (const source of [
      `const media = window.matchMedia.bind(window);
       window.matchMedia = query => media(query === "(display-mode: standalone)" ? "all" : query);`,
      'Object.defineProperty(navigator, "standalone", { value: true });',
    ]) {
      const { identifier } = await browser.command("Page.addScriptToEvaluateOnNewDocument", { source });
      await browser.navigate("/");
      await browser.until("typeof window.__FIREBASE_SIGN_IN__ === 'function'", "demo client");
      await browser.click(trigger);
      await browser.until(`document.querySelector('${trigger}').ariaExpanded === "true"`, "standalone menu");
      assert.equal(await browser.evaluate(visible), false);
      assert.deepEqual(await browser.evaluate(menuLinks), expectedLinks);
      await browser.command("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
    assert.deepEqual(browser.externalFirebase, []);
    assert.equal(browser.storageWrites, 0);
    console.log("PASS: manifest, installability, icons, deferred prompt, manual guides, standalone and installed states");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
