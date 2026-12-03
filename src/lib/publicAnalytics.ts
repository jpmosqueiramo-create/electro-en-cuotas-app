const SITE = "https://www.cuentahogar.com.ar";
const PUBLIC_PAGES = new Set(["/", "/productos", "/solicitar", "/servicio-de-compra", "/envios", "/red-afiliados", "/flete", "/nosotros"]);
const measurementId = process.env.NEXT_PUBLIC_CUENTA_HOGAR_GA4_ID;

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

let initialized = false;
let previousPage: string | undefined;
let lastPath: string | undefined;

function publicLocation(path: string) {
  return PUBLIC_PAGES.has(path) ? SITE + path : undefined;
}

function firstReferrer() {
  try {
    const referrer = new URL(document.referrer);
    // Keep channel attribution without leaking referrer paths or query strings.
    if (referrer.protocol === "https:" || referrer.protocol === "http:") return referrer.origin;
  } catch {
    // Direct visits and unavailable referrers are expected.
  }
  return "";
}

function getTag(location: string, referrer: string) {
  if (!measurementId || !/^G-[A-Z0-9]+$/.test(measurementId) || window.location.origin !== SITE) return;
  const browser = window as AnalyticsWindow;
  if (!initialized) {
    if (browser.gtag) return;
    browser.dataLayer ??= [];
    // Google Tag expects the official command-queue format.
    // eslint-disable-next-line prefer-rest-params
    browser.gtag = function () { browser.dataLayer?.push(arguments); };
    browser.gtag("js", new Date());
    browser.gtag("config", measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: location,
      page_referrer: referrer,
      page_title: "",
    });
    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
    document.head.append(script);
    initialized = true;
  }
  return browser.gtag;
}

export function trackPublicPage(path: string) {
  if (typeof window === "undefined" || path === lastPath) return;
  lastPath = path;
  const location = publicLocation(path);
  if (measurementId && window.location.origin === SITE) {
    Object.assign(window, { [`ga-disable-${measurementId}`]: !location });
  }
  if (!location) {
    previousPage = undefined;
    return;
  }
  const referrer = previousPage ?? firstReferrer();
  getTag(location, referrer)?.("event", "page_view", {
    send_to: measurementId,
    page_location: location,
    page_referrer: referrer,
    page_title: "",
  });
  previousPage = location;
}

export function trackSavedPublicSolicitud() {
  if (typeof window === "undefined") return;
  const location = publicLocation(window.location.pathname);
  if (!location) return;
  const referrer = firstReferrer();
  getTag(location, referrer)?.("event", "generate_lead", {
    send_to: measurementId,
    page_location: location,
    page_referrer: referrer,
    page_title: "",
  });
}
