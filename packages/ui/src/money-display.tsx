import type { CurrencyCode } from "@wgms/contracts";

/**
 * Formats a canonical decimal string in one native currency (BR-04, BR-05).
 * Unknown physical estimates (null) render "Unknown", never zero.
 */
export function formatNativeCurrency(
  amount: string | null | undefined,
  currency: CurrencyCode | null | undefined,
): string {
  if (amount === null || amount === undefined || currency === null || currency === undefined) {
    return "Unknown";
  }
  const trimmed = amount.trim();
  const [wholeRaw = "0", fracRaw = ""] = trimmed.split(".");
  const groupedWhole = wholeRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (currency === "KHR") {
    return `${groupedWhole} KHR`;
  }
  const frac = fracRaw.padEnd(2, "0").slice(0, 2);
  return `$${groupedWhole}.${frac} USD`;
}

export function MoneyDisplay({
  amount,
  currency,
  className,
}: {
  readonly amount: string | null | undefined;
  readonly currency: CurrencyCode | null | undefined;
  readonly className?: string;
}) {
  return <span className={className}>{formatNativeCurrency(amount, currency)}</span>;
}
