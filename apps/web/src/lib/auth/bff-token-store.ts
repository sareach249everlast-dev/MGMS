import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { WebServerEnv } from "@/lib/env";

export interface BffSessionTokens {
  readonly bffSessionId: string;
  readonly userId: string;
  readonly sid: string;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessExpiresAtMs: number;
  readonly refreshExpiresAtMs: number;
}

type RotateTokens = (current: BffSessionTokens) => Promise<BffSessionTokens | null>;

export interface BffTokenStore {
  get(bffSessionId: string): Promise<BffSessionTokens | null>;
  set(record: BffSessionTokens): Promise<void>;
  delete(bffSessionId: string): Promise<void>;
  refresh(expected: BffSessionTokens, rotate: RotateTokens): Promise<BffSessionTokens | null>;
}

const GLOBAL_STORE_SYMBOL = Symbol.for("wgms.web.bffTokenStore");
const GLOBAL_LOCK_SYMBOL = Symbol.for("wgms.web.bffRefreshLocks");

function getGlobalLocks(): Map<string, Promise<unknown>> {
  const globalMap = globalThis as Record<symbol, Map<string, Promise<unknown>> | undefined>;
  if (!globalMap[GLOBAL_LOCK_SYMBOL]) {
    globalMap[GLOBAL_LOCK_SYMBOL] = new Map<string, Promise<unknown>>();
  }
  return globalMap[GLOBAL_LOCK_SYMBOL];
}

async function runSerializedRefresh<T>(bffSessionId: string, fn: () => Promise<T>): Promise<T> {
  const locks = getGlobalLocks();
  const active = locks.get(bffSessionId);
  if (active) {
    return active as Promise<T>;
  }

  const promise = fn().finally(() => {
    if (locks.get(bffSessionId) === promise) {
      locks.delete(bffSessionId);
    }
  });
  locks.set(bffSessionId, promise);
  return promise;
}

function deriveAesKey(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

function hashSessionKey(bffSessionId: string): string {
  return `wgms:bff:v1:${createHash("sha256").update(bffSessionId, "utf8").digest("hex")}`;
}

function encryptTokenRecord(record: BffSessionTokens, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(record), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptTokenRecord(encoded: string, key: Buffer): BffSessionTokens | null {
  const parts = encoded.split(".");
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0] ?? "", "base64url");
    const tag = Buffer.from(parts[1] ?? "", "base64url");
    const ciphertext = Buffer.from(parts[2] ?? "", "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      "utf8",
    );
    return JSON.parse(plaintext) as BffSessionTokens;
  } catch {
    return null;
  }
}

/**
 * In-memory single-node BFF session store for development, smoke testing, and unit tests.
 */
export class InMemoryBffTokenStore implements BffTokenStore {
  private readonly store: Map<string, BffSessionTokens>;

  constructor(store?: Map<string, BffSessionTokens>) {
    if (store) {
      this.store = store;
      return;
    }
    const globalObj = globalThis as Record<symbol, Map<string, BffSessionTokens> | undefined>;
    if (!globalObj[GLOBAL_STORE_SYMBOL]) {
      globalObj[GLOBAL_STORE_SYMBOL] = new Map<string, BffSessionTokens>();
    }
    this.store = globalObj[GLOBAL_STORE_SYMBOL];
  }

  async get(bffSessionId: string): Promise<BffSessionTokens | null> {
    const record = this.store.get(bffSessionId);
    if (!record) return null;
    if (record.refreshExpiresAtMs <= Date.now()) {
      this.store.delete(bffSessionId);
      return null;
    }
    return record;
  }

  async set(record: BffSessionTokens): Promise<void> {
    this.store.set(record.bffSessionId, record);
  }

  async delete(bffSessionId: string): Promise<void> {
    this.store.delete(bffSessionId);
  }

  async refresh(
    expected: BffSessionTokens,
    rotate: RotateTokens,
  ): Promise<BffSessionTokens | null> {
    const id = expected.bffSessionId;
    return runSerializedRefresh(id, async () => {
      const latest = await this.get(id);
      if (!latest || latest.refreshToken !== expected.refreshToken) return latest;
      const updated = await rotate(latest);
      if (this.store.get(id) !== latest) return null;
      if (updated) this.store.set(id, updated);
      else this.store.delete(id);
      return updated;
    });
  }
}

const REPLACE_IF_CURRENT = `
  if redis.call("GET", KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] == "" then
    redis.call("DEL", KEYS[1])
  else
    redis.call("SET", KEYS[1], ARGV[2], "PX", ARGV[3])
  end
  return 1
`;

/**
 * Shared AES-256-GCM encrypted HTTP KV BFF token store for serverless production deployments.
 */
export class EncryptedKvBffTokenStore implements BffTokenStore {
  private readonly baseUrl: string;
  private readonly authToken: string;
  private readonly aesKey: Buffer;

  constructor(params: {
    readonly kvUrl: string;
    readonly kvToken: string;
    readonly secret: string;
  }) {
    this.baseUrl = params.kvUrl.replace(/\/+$/, "");
    this.authToken = params.kvToken;
    this.aesKey = deriveAesKey(params.secret);
  }

  private async command(args: readonly (string | number)[]): Promise<unknown> {
    const res = await fetch(this.baseUrl, {
      method: "POST",
      headers: { authorization: "Bearer " + this.authToken, "content-type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error("BFF session store unavailable");
    const json = await res.json();
    if (!Object.hasOwn(json, "result")) throw new Error("Invalid BFF session store response");
    return json.result;
  }

  private decode(value: string): BffSessionTokens | null {
    const sealed = value.startsWith("pending:") ? value.slice("pending:".length) : value;
    const record = decryptTokenRecord(sealed, this.aesKey);
    return record && record.refreshExpiresAtMs > Date.now() ? record : null;
  }

  async get(bffSessionId: string): Promise<BffSessionTokens | null> {
    const value = await this.command(["GET", hashSessionKey(bffSessionId)]);
    return typeof value === "string" ? this.decode(value) : null;
  }

  async set(record: BffSessionTokens): Promise<void> {
    await this.command([
      "SET",
      hashSessionKey(record.bffSessionId),
      encryptTokenRecord(record, this.aesKey),
      "PX",
      Math.max(1, record.refreshExpiresAtMs - Date.now()),
    ]);
  }

  async delete(bffSessionId: string): Promise<void> {
    await this.command(["DEL", hashSessionKey(bffSessionId)]);
  }

  private async replace(
    key: string,
    expected: string,
    next: string,
    ttlMs: number,
  ): Promise<boolean> {
    const result = await this.command(["EVAL", REPLACE_IF_CURRENT, 1, key, expected, next, ttlMs]);
    if (result !== 0 && result !== 1) throw new Error("Invalid BFF session update response");
    return result === 1;
  }

  async refresh(
    expected: BffSessionTokens,
    rotate: RotateTokens,
  ): Promise<BffSessionTokens | null> {
    const key = hashSessionKey(expected.bffSessionId);
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      const value = await this.command(["GET", key]);
      if (typeof value !== "string") return null;
      const current = this.decode(value);
      if (!current) return null;
      if (!value.startsWith("pending:")) {
        if (current.refreshToken !== expected.refreshToken) return current;
        // An interrupted refresh expires the claim and requires another sign-in.
        // Re-submitting its credential could revoke an already rotated session.
        const pending = "pending:" + value;
        const claimMs = Math.min(15_000, Math.max(1, current.refreshExpiresAtMs - Date.now()));
        if (await this.replace(key, value, pending, claimMs)) {
          const updated = await rotate(current);
          const sealed = updated ? encryptTokenRecord(updated, this.aesKey) : "";
          const ttlMs = updated ? Math.max(1, updated.refreshExpiresAtMs - Date.now()) : 1;
          return (await this.replace(key, pending, sealed, ttlMs)) ? updated : null;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
    throw new Error("Session refresh still in progress");
  }
}

export function createBffTokenStore(env: WebServerEnv, secret: string): BffTokenStore {
  if (env.BFF_SESSION_KV_URL && env.BFF_SESSION_KV_TOKEN) {
    return new EncryptedKvBffTokenStore({
      kvUrl: env.BFF_SESSION_KV_URL,
      kvToken: env.BFF_SESSION_KV_TOKEN,
      secret,
    });
  }
  return new InMemoryBffTokenStore();
}
