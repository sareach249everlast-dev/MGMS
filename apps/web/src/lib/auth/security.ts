import type { WebServerEnv } from "@/lib/env";

const SAFE_HOST_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class CsrfOriginError extends Error {
  readonly status = 403;
  readonly code = "FORBIDDEN";

  constructor(message = "Cross-origin mutation denied") {
    super(message);
    this.name = "CsrfOriginError";
  }
}

/**
 * Sanitizes a post-login or logout redirect path to block open redirects and loop targets.
 */
export function sanitizeCallbackUrl(
  rawUrl: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (typeof rawUrl !== "string") {
    return fallback;
  }
  const trimmed = rawUrl.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 512 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "http://wgms.local");
  } catch {
    return fallback;
  }

  if (
    parsed.origin !== "http://wgms.local" ||
    !parsed.pathname.startsWith("/") ||
    parsed.pathname.startsWith("//") ||
    parsed.pathname === "/login"
  ) {
    return fallback;
  }

  return `${parsed.pathname}${parsed.search}`;
}

/**
 * Resolves the trusted HTTP origin of the current BFF request.
 */
export function resolveTrustedRequestOrigin(headers: Headers, env: WebServerEnv): string | null {
  if (env.AUTH_URL) {
    return new URL(env.AUTH_URL).origin;
  }

  const rawHost = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  const host = rawHost.split(",")[0]?.trim() ?? "";
  if (!host || !SAFE_HOST_REGEX.test(host)) {
    return null;
  }

  const rawProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const protocol =
    rawProto === "https" || rawProto === "http"
      ? rawProto
      : env.NODE_ENV === "production"
        ? "https"
        : "http";

  return `${protocol}://${host}`;
}

/**
 * Enforces strict same-origin validation on state-changing BFF requests to block CSRF.
 */
export function assertSameOriginMutation(
  request: { method: string; headers: Headers },
  env: WebServerEnv,
): void {
  if (!MUTATION_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const expectedOrigin = resolveTrustedRequestOrigin(request.headers, env);
  if (!expectedOrigin) {
    throw new CsrfOriginError();
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    if (originHeader !== expectedOrigin) {
      throw new CsrfOriginError();
    }
    return;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      if (new URL(refererHeader).origin === expectedOrigin) {
        return;
      }
    } catch {
      throw new CsrfOriginError();
    }
  }

  throw new CsrfOriginError();
}

/**
 * Determines whether the Auth.js browser session cookie requires the Secure attribute.
 */
export function shouldUseSecureSessionCookie(env: WebServerEnv): boolean {
  if (env.NODE_ENV !== "production") {
    return false;
  }
  if (env.AUTH_URL && env.AUTH_URL.startsWith("http://")) {
    return false;
  }
  return true;
}
