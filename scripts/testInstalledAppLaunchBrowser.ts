// Next dev on 127.0.0.1:3037 with NEXT_PUBLIC_ADMIN_EMAIL=admin-arranque@example.test.
import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { admin } from "../src/lib/firebaseAdmin";
import { CatalogBrowser } from "./helpers/catalogBrowser";

async function main() {
  const adminEmail = "admin-arranque@example.test";
  const clientEmail = "cliente-" + randomUUID() + "@example.test";
  const affiliateEmail = "afiliado-" + randomUUID() + "@example.test";
  const unverifiedEmail = "pendiente-" + randomUUID() + "@example.test";
  const password = randomUUID();
  assert.equal(process.env.NEXT_PUBLIC_ADMIN_EMAIL, adminEmail);
  assert.equal(process.env.GCLOUD_PROJECT, "demo-cuenta-hogar");
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  const browser = await CatalogBrowser.open({ origin: "http://127.0.0.1:3037", debugPort: 9338 });
  const created: string[] = [];
  const vendor = admin.firestore().collection("vendedores").doc();
  const duplicate = admin.firestore().collection("vendedores").doc();
  const shell = 'document.querySelector("[data-testid=admin-original-interface]")';
  const authReady = 'typeof window.__FIREBASE_SIGN_IN__ === "function" && window.__FIREBASE_AUTH_EMULATOR_CONNECTED__';
  async function open(path: string) {
    // Force a fresh document even when only the fragment would change.
    await browser.command("Page.navigate", { url: "about:blank" });
    await browser.navigate(path);
    await browser.until(authReady, "Auth Emulator");
    await browser.evaluate("window.__FIREBASE_AUTH__.authStateReady().then(() => true)");
  }
  async function expectPublic(path: string) {
    await browser.until('!!document.querySelector("header") && !document.body.innerText.includes("Abriendo Cuenta Hogar")', path);
    await browser.delay(400);
    assert.equal(await browser.evaluate("location.pathname + location.search + location.hash"), path);
    assert.equal(await browser.evaluate(`!!${shell}`), false);
  }
  async function signIn(email: string) {
    await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)}, ${JSON.stringify(password)}).then(() => true)`);
  }
  async function expectClient() {
    await browser.until('location.pathname === "/cliente" && document.querySelector("header h1")?.textContent.includes("Portal del Cliente")', "client portal");
    assert.equal(await browser.evaluate('localStorage.getItem("userRole")'), "cliente");
  }
  async function expectAffiliate() {
    await browser.until('location.pathname === "/afiliado/cuotas" && !!document.querySelector("[data-testid=affiliate-portal]")', "affiliate portal");
    assert.equal(await browser.evaluate("window.__FIREBASE_AUTH__.currentUser.uid"), created[2]);
  }
  try {
    for (const email of [adminEmail, clientEmail, affiliateEmail, unverifiedEmail]) {
      const account = await admin.auth().createUser({ email, password, emailVerified: email !== unverifiedEmail });
      created.push(account.uid);
    }
    await vendor.create({ authUid: created[2], activo: true });
    const blocked = ["*/api/admin/*", "*/api/cliente/*", "*/api/afiliado/*", "*:8080/*", "https://*.googleapis.com/*"];
    await browser.command("Network.setBlockedURLs", { urls: blocked });
    await browser.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const android = await browser.command("Page.addScriptToEvaluateOnNewDocument", {
      source: `const media = window.matchMedia.bind(window);
        window.matchMedia = query => media(query === "(display-mode: standalone)" ? "all" : query);`,
    });
    await open("/");
    await expectPublic("/");
    assert.equal(await browser.evaluate('fetch("/api/panel-inicial").then(r => r.status)'), 401);
    await signIn(clientEmail);
    await expectPublic("/");
    await browser.evaluate('localStorage.setItem("userRole", "afiliado")');
    await open("/");
    await expectClient();
    assert.equal(await browser.evaluate("window.__FIREBASE_AUTH__.currentUser.uid"), created[1]);
    await browser.overflow("client launch");
    await open("/?origen=prueba");
    await signIn(affiliateEmail);
    await open("/");
    await expectAffiliate();
    await browser.overflow("affiliate launch");
    await open("/login");
    await expectClient();
    await open("/");
    await expectClient(); // Both portals, last explicit choice for this user.
    await open("/login-afiliado");
    await expectAffiliate();
    await open("/");
    await expectAffiliate();
    await open("/?origen=prueba");
    await expectPublic("/?origen=prueba");
    await signIn(adminEmail);
    await expectPublic("/?origen=prueba"); // No redirect from a later session change.
    await open("/");
    await browser.until(`location.pathname === "/admin" && !!${shell}`, "admin launch on Android");
    await browser.until('!!document.querySelector("[data-testid=admin-module-cards]")', "admin dashboard");
    await browser.overflow("admin launch");
    await open("/#modelo");
    await expectPublic("/#modelo");
    await open("/?origen=prueba");
    await expectPublic("/?origen=prueba");
    await open("/productos");
    await expectPublic("/productos");
    await browser.click('header a[href="/"]');
    await browser.until('location.pathname === "/"', "return to home");
    await expectPublic("/");
    await browser.command("Page.removeScriptToEvaluateOnNewDocument", { identifier: android.identifier });
    await open("/");
    await expectPublic("/");
    assert.equal(await browser.evaluate("window.__FIREBASE_AUTH__.currentUser.uid"), created[0]);
    for (const email of [clientEmail, affiliateEmail]) {
      await signIn(email);
      await open("/");
      await expectPublic("/");
    }
    await browser.command("Page.addScriptToEvaluateOnNewDocument", {
      source: 'Object.defineProperty(navigator, "standalone", { value: true });',
    });
    await open("/");
    await expectAffiliate();
    await browser.clickText("Cerrar sesión");
    await browser.until("window.__FIREBASE_AUTH__.currentUser === null", "affiliate logout");
    await open("/");
    await expectPublic("/");
    await signIn(clientEmail);
    await open("/");
    await expectClient();
    await open("/?origen=prueba");
    await signIn(affiliateEmail);
    await browser.command("Network.setBlockedURLs", { urls: [...blocked, "*/api/panel-inicial"] });
    await open("/");
    await expectPublic("/"); // Do not guess the panel when the server is unavailable.
    await browser.command("Network.setBlockedURLs", { urls: blocked });
    await duplicate.create({ authUid: created[2], activo: true });
    await open("/");
    await expectClient();
    await duplicate.delete();
    await vendor.update({ activo: false });
    await open("/login-afiliado");
    await expectAffiliate();
    await open("/");
    await expectClient(); // A saved preference cannot override deactivation.
    await vendor.update({ activo: true });
    await open("/");
    await expectAffiliate(); // Re-enabling the account restores the chosen portal.
    await open("/?origen=prueba");
    await signIn(unverifiedEmail);
    await open("/");
    await browser.until('location.pathname === "/cliente" && document.body.innerText.includes("Verificá tu correo electrónico")', "verification required");
    await open("/?origen=prueba");
    await signIn(adminEmail);
    await open("/");
    await browser.until(`location.pathname === "/admin" && !!${shell}`, "admin launch on iOS");
    await browser.clickText("Salir");
    await browser.until("window.__FIREBASE_AUTH__.currentUser === null", "logout");
    await open("/");
    await expectPublic("/");
    assert.deepEqual(browser.externalFirebase, []);
    assert.equal(browser.storageWrites, 0);
    console.log("PASS: admin, client and affiliate on Android and iOS, dual access, stale role, guest, logout, links, browser, verification, inactive/duplicate profiles and network failure");
  } finally {
    await browser.close();
    await Promise.all([vendor.delete(), duplicate.delete()]);
    for (const uid of created) await admin.auth().deleteUser(uid);
    await admin.app().delete();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
