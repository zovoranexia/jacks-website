/**
 * USD helpers. Server-side arithmetic uses Prisma.Decimal; these helpers cover display and
 * integer-cent conversion (safe for gateways that want cents) without ever touching floats
 * for storage.
 */

/** "12.5" | 12.5 -> "$12.50" (always en-US grouping so the symbol is a plain "$") */
export function formatUsd(value: string | number): string {
  const n = typeof value === "string" ? Number(value) : value;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/** "USD 12.50" variant for invoices / receipts */
export function formatUsdCode(value: string | number): string {
  const n = typeof value === "string" ? Number(value) : value;
  return `USD ${n.toFixed(2)}`;
}

/** Decimal string with exactly two places -> integer cents. Throws on malformed input. */
export function toCents(amount: string): number {
  if (!/^-?\d+(\.\d{1,2})?$/.test(amount)) throw new Error(`Invalid money amount: ${amount}`);
  const negative = amount.startsWith("-");
  const [whole = "0", frac = ""] = amount.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return negative ? -cents : cents;
}

export function fromCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return negative ? `-${s}` : s;
}
