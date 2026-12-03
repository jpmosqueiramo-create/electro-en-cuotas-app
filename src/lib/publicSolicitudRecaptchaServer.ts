import { PUBLIC_SOLICITUD_RECAPTCHA_ACTION } from "./publicSolicitud";

type Assessment =
  | { status: "disabled" | "missing_token" | "invalid_token" | "unavailable" }
  | { status: "scored"; score: number; suspectedAutomation: boolean };

export async function assessPublicSolicitud(
  token: unknown,
  origin: string | null,
  env: Readonly<Record<string, string | undefined>> = process.env,
  request: typeof fetch = fetch,
): Promise<Assessment> {
  const project = env.SOLICITUD_RECAPTCHA_PROJECT_ID?.trim();
  const siteKey = env.NEXT_PUBLIC_SOLICITUD_RECAPTCHA_SITE_KEY?.trim();
  const apiKey = env.SOLICITUD_RECAPTCHA_API_KEY?.trim();
  if (!project || !siteKey || !apiKey) return { status: "disabled" };
  if (token === undefined || token === "") return { status: "missing_token" };
  if (!origin || typeof token !== "string" || token.length > 8_192) return { status: "invalid_token" };

  try {
    const url = new URL("https://recaptchaenterprise.googleapis.com/v1/projects/" + encodeURIComponent(project) + "/assessments");
    const response = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey },
      signal: AbortSignal.timeout(1_500),
      body: JSON.stringify({ event: { token, siteKey, expectedAction: PUBLIC_SOLICITUD_RECAPTCHA_ACTION } }),
      cache: "no-store",
    });
    if (!response.ok) return { status: "unavailable" };

    const assessment = await response.json();
    const properties = assessment?.tokenProperties;
    if (properties?.valid !== true || properties.action !== PUBLIC_SOLICITUD_RECAPTCHA_ACTION
        || properties.hostname !== new URL(origin).hostname) {
      return { status: "invalid_token" };
    }
    const score: unknown = assessment?.riskAnalysis?.score;
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) {
      return { status: "unavailable" };
    }
    return { status: "scored", score, suspectedAutomation: score < 0.5 };
  } catch {
    return { status: "unavailable" };
  }
}
