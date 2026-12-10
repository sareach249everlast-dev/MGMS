/**
 * Sanity-check module verifying @wgms/typescript-config strict compiler options.
 */
export function verifyStrictConfig(items: readonly string[]): string {
  const first = items[0];
  return first ?? "none";
}
