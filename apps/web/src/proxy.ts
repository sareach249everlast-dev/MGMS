import { NextResponse, type NextRequest } from "next/server";
import { sanitizeCallbackUrl } from "@/lib/auth/security";

const PROTECTED_PREFIXES = ["/dashboard", "/events", "/notifications", "/settings", "/admin"];

const NO_STORE_PUBLIC_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
]);

function hasAuthSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some(
      (c) =>
        c.name === "authjs.session-token" ||
        c.name === "__Secure-authjs.session-token" ||
        c.name.startsWith("authjs.session-token.") ||
        c.name.startsWith("__Secure-authjs.session-token."),
    );
}

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isProtectedPath(pathname) && !hasAuthSessionCookie(request)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("callbackUrl", sanitizeCallbackUrl(`${pathname}${search}`));
    const redirectResponse = NextResponse.redirect(loginUrl);
    redirectResponse.headers.set("cache-control", "no-store");
    redirectResponse.headers.set("x-frame-options", "DENY");
    redirectResponse.headers.set("x-content-type-options", "nosniff");
    redirectResponse.headers.set("referrer-policy", "strict-origin-when-cross-origin");
    return redirectResponse;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-wgms-pathname", `${pathname}${search}`);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("x-frame-options", "DENY");
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if (isProtectedPath(pathname) || NO_STORE_PUBLIC_PATHS.has(pathname)) {
    response.headers.set("cache-control", "no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
