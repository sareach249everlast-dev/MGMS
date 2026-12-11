import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { WgmsApiClient, WgmsApiError } from "@wgms/api-client";
import { z } from "zod";
import { getVerifiedBffSession } from "@/lib/auth/bff-session";
import { assertSameOriginMutation, CsrfOriginError } from "@/lib/auth/security";
import { parseWebServerEnv } from "@/lib/env";

const patchMeBodySchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().nullable().optional(),
    expectedVersion: z.number().int().positive(),
  })
  .strict();

export async function GET() {
  const session = await getVerifiedBffSession();
  if (session.status === "unauthenticated") {
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Authentication required", fieldErrors: [] } },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  if (session.status === "unavailable") {
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: session.message, fieldErrors: [] } },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      data: {
        user: session.user,
        platformPermissions: session.platformPermissions,
      },
    },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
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

  const session = await getVerifiedBffSession();
  if (session.status === "unauthenticated") {
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Authentication required", fieldErrors: [] } },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  if (session.status === "unavailable") {
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: session.message, fieldErrors: [] } },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Malformed JSON request", fieldErrors: [] } },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const parsed = patchMeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid profile payload", fieldErrors: [] } },
      { status: 422, headers: { "cache-control": "no-store" } },
    );
  }

  const client = new WgmsApiClient({
    baseUrl: env.API_GATEWAY_URL,
    getAccessToken: () => session.accessToken,
  });

  try {
    const result = await client.request<unknown>("/api/v1/me", {
      method: "PATCH",
      body: JSON.stringify(parsed.data),
      correlationId: randomUUID(),
    });
    return NextResponse.json(result, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof WgmsApiError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            fieldErrors: error.fieldErrors,
          },
          correlationId: error.correlationId,
        },
        { status: error.status || 503, headers: { "cache-control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: "Gateway unavailable", fieldErrors: [] } },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
