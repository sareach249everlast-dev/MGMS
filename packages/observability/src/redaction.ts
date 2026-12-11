export const REDACTED_VALUE = "[REDACTED]" as const;

const SENSITIVE_KEY_PATTERN =
  /(password|passphrase|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|signed[-_]?url|database[-_]?url|signature|dsn)/i;

const PII_TELEMETRY_KEY_PATTERN =
  /^(email|emailNormalized|recipientEmail|targetEmail|phone|address|guestName|fullName)$/i;

export interface RedactOptions {
  readonly redactPii?: boolean;
}

function redactRecursive(value: unknown, options: RedactOptions, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();

  if (seen.has(value)) {
    return "[CIRCULAR]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactRecursive(item, options, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = REDACTED_VALUE;
    } else if (options.redactPii && PII_TELEMETRY_KEY_PATTERN.test(key)) {
      out[key] = REDACTED_VALUE;
    } else {
      out[key] = redactRecursive(entry, options, seen);
    }
  }
  return out;
}

/**
 * Recursively redacts secrets, credentials, tokens, and optional PII from payloads and logs.
 */
export function redactSensitiveData<T>(value: T, options: RedactOptions = {}): T {
  return redactRecursive(value, options, new WeakSet<object>()) as T;
}
