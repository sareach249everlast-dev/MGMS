import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { getSessionCookieName } from "@/auth";
import { createBffTokenStore } from "@/lib/auth/bff-token-store";
import { logoutWithGateway } from "@/lib/auth/gateway-auth-client";
import {
  assertSameOriginMutation,
  CsrfOriginError,
  shouldUseSecureSessionCookie,
} from "@/lib/auth/security";
import { parseWebServerEnv, resolveBffSecret } from "@/lib/env";

export async function POST(request: Request) {
  const env = parseWebServerEnv();
  try {
    assertSameOriginMutation(request, env);
  } catch (error) {
    if (error instanceof CsrfOriginError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message, fieldErrors: [] } },
        { status: 403, headers: { "cache-control": "no-store" } },
      );
    }
    throw error;
  }

  const secret = resolveBffSecret(env);
  const useSecureCookie = shouldUseSecureSessionCookie(env);
  const cookieName = getSessionCookieName(useSecureCookie);
  const cookieHeader = request.headers.get("cookie") ?? "";

  if (cookieHeader) {
    try {
      const token = await getToken({
        req: { headers: { cookie: cookieHeader } },
        secret,
        cookieName,
        secureCookie: useSecureCookie,
      });
      if (token && typeof token.bffSessionId === "string") {
        const store = createBffTokenStore(env, secret);
        const existing = await store.get(token.bffSessionId);
        await store.delete(token.bffSessionId);
        if (existing) {
          await logoutWithGateway(env, {
            accessToken: existing.accessToken,
            refreshToken: existing.refreshToken,
          });
        }
      }
    } catch {
      // Proceed to clear browser session cookies even if token decode fails.
    }
  }

  const response = NextResponse.json(
    { data: { loggedOut: true } },
    { status: 200, headers: { "cache-control": "no-store" } },
  );

  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    response.cookies.set({
      name,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: name.startsWith("__Secure-") ? true : useSecureCookie,
      maxAge: 0,
    });
  }

  return response;
}
