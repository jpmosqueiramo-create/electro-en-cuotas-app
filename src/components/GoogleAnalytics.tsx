"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const measurementId = "G-TJFC24SVLH";
const productionHost = "www.cuentahogar.com.ar";
const publicPaths = new Set([
  "/",
  "/envios",
  "/flete",
  "/nosotros",
  "/productos",
  "/red-afiliados",
  "/servicio-de-compra",
  "/solicitar",
]);

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  ["ga-disable-G-TJFC24SVLH"]?: boolean;
};

export default function GoogleAnalytics() {
  const pathname = usePathname();
  const lastPage = useRef<string | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (window.location.hostname !== productionHost) return;

    const analytics = window as AnalyticsWindow;
    if (!publicPaths.has(pathname)) {
      analytics["ga-disable-G-TJFC24SVLH"] = true;
      lastPage.current = null;
      return;
    }
    if (lastPage.current === pathname) return;

    analytics["ga-disable-G-TJFC24SVLH"] = false;
    const pageLocation = new URL(pathname, window.location.origin).href;
    const pageReferrer = lastPage.current
      ? new URL(lastPage.current, window.location.origin).href
      : document.referrer && new URL(document.referrer).origin !== window.location.origin
        ? new URL(document.referrer).origin
        : "";
    const dataLayer = (analytics.dataLayer ??= []);

    // The Google tag expects each queued command as an arguments object.
    function gtag(..._command: unknown[]) {
      dataLayer.push(arguments);
    }

    if (!initialized.current) {
      gtag("js", new Date());
      gtag("config", measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        page_location: pageLocation,
        page_referrer: pageReferrer,
      });

      const script = document.createElement("script");
      script.async = true;
      script.referrerPolicy = "no-referrer";
      script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.appendChild(script);
      initialized.current = true;
    }

    gtag("set", { page_location: pageLocation, page_referrer: pageReferrer });
    gtag("event", "page_view", { send_to: measurementId });
    lastPage.current = pathname;
  }, [pathname]);

  return null;
}
