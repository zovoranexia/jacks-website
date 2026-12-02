/**
 * Timor-Leste mobile numbers: country code +670, national number is 8 digits starting with 7.
 *   Telemor (Mosan wallet):        +670 75 / 76 xxxxxx
 *   Timor Telecom (T-Pay wallet):  +670 77 / 78 xxxxxx
 */
export const MOSAN_PREFIXES = ["75", "76"] as const;
export const TPAY_PREFIXES = ["77", "78"] as const;

/** Accepts "+670 7712 3456", "0067077123456", "670-77123456", "77123456" → "+67077123456" or null. */
export function normalizeTlPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("670")) digits = digits.slice(3);
  if (!/^7[0-9]{7}$/.test(digits)) return null;
  return `+670${digits}`;
}

export function phonePrefix(e164: string): string {
  return e164.slice(4, 6);
}

export function isMosanNumber(e164: string): boolean {
  return (MOSAN_PREFIXES as readonly string[]).includes(phonePrefix(e164));
}

export function isTPayNumber(e164: string): boolean {
  return (TPAY_PREFIXES as readonly string[]).includes(phonePrefix(e164));
}
