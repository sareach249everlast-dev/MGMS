import { randomUUID } from "node:crypto";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { createBffTokenStore } from "@/lib/auth/bff-token-store";
import { loginWithGateway, logoutWithGateway } from "@/lib/auth/gateway-auth-client";
import { sanitizeCallbackUrl, shouldUseSecureSessionCookie } from "@/lib/auth/security";
import { parseWebServerEnv, resolveBffSecret } from "@/lib/env";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
});

export function getSessionCookieName(useSecureCookie: boolean): string {
  return useSecureCookie ? "__Secure-authjs.session-token" : "authjs.session-token";
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const env = parseWebServerEnv();
  const secret = resolveBffSecret(env);
  const store = createBffTokenStore(env, secret);
  const useSecureCookie = shouldUseSecureSessionCookie(env);
  const sessionCookieName = getSessionCookieName(useSecureCookie);

  return {
    secret,
    trustHost:
      env.AUTH_TRUST_HOST === "true" || env.NODE_ENV !== "production" || Boolean(env.AUTH_URL),
    session: {
      strategy: "jwt",
      maxAge: 7 * 24 * 60 * 60,
    },
    pages: {
      signIn: "/login",
      error: "/login",
    },
    cookies: {
      sessionToken: {
        name: sessionCookieName,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: useSecureCookie,
        },
      },
    },
    providers: [
      Credentials({
        name: "Email and Password",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
        },
        async authorize(rawCredentials) {
          const parsed = credentialsSchema.safeParse(rawCredentials);
          if (!parsed.success) {
            return null;
          }

          try {
            const { tokens, profile } = await loginWithGateway(env, parsed.data);
            const bffSessionId = randomUUID();
            const nowMs = Date.now();
            await store.set({
              bffSessionId,
              userId: profile.id,
              sid: tokens.sessionId,
              accessToken: tokens.accessToken,
              refreshToken: tokens.refreshToken,
              accessExpiresAtMs: nowMs + tokens.expiresIn * 1000,
              refreshExpiresAtMs: nowMs + tokens.refreshExpiresIn * 1000,
            });

            return {
              id: profile.id,
              name: profile.displayName,
              bffSessionId,
            } as { id: string; name: string; bffSessionId: string };
          } catch {
            return null;
          }
        },
      }),
    ],
    callbacks: {
      jwt({ token, user }) {
        if (user) {
          const authUser = user as { id?: string; name?: string | null; bffSessionId?: string };
          token.sub = authUser.id ?? token.sub;
          token.name = authUser.name ?? token.name;
          if (authUser.bffSessionId) {
            token.bffSessionId = authUser.bffSessionId;
          }
        }
        return token;
      },
      session({ session, token }) {
        // ADR-002: Expose ONLY minimal UI identity to client; never expose tokens or bffSessionId.
        return {
          expires: session.expires,
          user: {
            id: typeof token.sub === "string" ? token.sub : "",
            name: typeof token.name === "string" ? token.name : "WGMS User",
          },
        };
      },
      redirect({ url, baseUrl }) {
        const base = new URL(baseUrl);
        if (url.startsWith("/")) {
          return `${base.origin}${sanitizeCallbackUrl(url)}`;
        }
        try {
          const candidate = new URL(url);
          if (candidate.origin === base.origin) {
            return `${base.origin}${sanitizeCallbackUrl(`${candidate.pathname}${candidate.search}`)}`;
          }
        } catch {
          // Reject malformed URLs below.
        }
        return `${base.origin}/dashboard`;
      },
    },
    events: {
      async signOut(message) {
        if ("token" in message && message.token && typeof message.token.bffSessionId === "string") {
          const bffSessionId = message.token.bffSessionId;
          const existing = await store.get(bffSessionId);
          await store.delete(bffSessionId);
          if (existing) {
            await logoutWithGateway(env, {
              accessToken: existing.accessToken,
              refreshToken: existing.refreshToken,
            });
          }
        }
      },
    },
  };
});
