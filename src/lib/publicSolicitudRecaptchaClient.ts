"use client";

import { PUBLIC_SOLICITUD_RECAPTCHA_ACTION } from "./publicSolicitud";

type Enterprise = {
  ready: (callback: () => void) => void;
  execute: (key: string, options: { action: string }) => Promise<string>;
};

let loading: Promise<Enterprise> | undefined;

function loadRecaptcha(key: string) {
  loading ??= new Promise<Enterprise>((resolve, reject) => {
    const browser = window as Window & { grecaptcha?: { enterprise?: Enterprise } };
    const script = document.createElement("script");
    script.src = "https://www.google.com/recaptcha/enterprise.js?render=" + encodeURIComponent(key);
    script.async = true;
    const timeout = window.setTimeout(() => fail(), 5_000);
    function fail() {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error("reCAPTCHA unavailable"));
    }
    script.onerror = fail;
    script.onload = () => {
      const enterprise = browser.grecaptcha?.enterprise;
      if (!enterprise) return fail();
      enterprise.ready(() => {
        window.clearTimeout(timeout);
        resolve(enterprise);
      });
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

const siteKey = process.env.NEXT_PUBLIC_SOLICITUD_RECAPTCHA_SITE_KEY?.trim();

// Start loading while the visitor fills out the form.
if (siteKey && typeof window !== "undefined") void loadRecaptcha(siteKey).catch(() => {});

export async function getPublicSolicitudRecaptchaToken(): Promise<string | undefined> {
  if (!siteKey || typeof window === "undefined") return undefined;
  let timeout: number | undefined;
  try {
    return await Promise.race([
      loadRecaptcha(siteKey).then(enterprise => enterprise.execute(siteKey, { action: PUBLIC_SOLICITUD_RECAPTCHA_ACTION })),
      new Promise<undefined>(resolve => { timeout = window.setTimeout(resolve, 1_200); }),
    ]);
  } catch {
    return undefined;
  } finally {
    window.clearTimeout(timeout);
  }
}
