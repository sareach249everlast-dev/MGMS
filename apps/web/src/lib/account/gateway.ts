import { randomUUID } from "node:crypto";
import { WgmsApiClient } from "@wgms/api-client";
import { parseWebServerEnv } from "@/lib/env";

export function accountGateway(accessToken?: string) {
  return new WgmsApiClient({
    baseUrl: parseWebServerEnv().API_GATEWAY_URL,
    getAccessToken: () => accessToken,
    fetchImpl: (url, init) => fetch(url, { ...init, cache: "no-store", redirect: "error" }),
  });
}

export async function readAccountData<T>(accessToken: string, path: string) {
  return accountGateway(accessToken).request<{ data: T; meta?: { nextCursor: string | null } }>(
    "/api/v1/" + path,
    { correlationId: randomUUID() },
  );
}

export interface Profile {
  id: string;
  displayName: string;
  emailNormalized: string;
  phone: string | null;
  version: number;
  status: "ACTIVE" | "INVITED" | "DISABLED";
  preferences: { locale: string; theme: string; timezone: string; version: number } | null;
}
export interface DirectoryRole {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  scope: "PLATFORM" | "EVENT";
  permissionCodes: string[];
  version: number;
}
export interface DirectoryPermission {
  code: string;
  scope: DirectoryRole["scope"];
  description: string;
}
