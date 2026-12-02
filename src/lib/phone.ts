const ALLOWED_PHONE_CHARS = /^\+?[\d\s().-]+$/;

/**
 * Normalizes a Canadian / North American (NANP) phone number to E.164 (+1XXXXXXXXXX).
 * Accepts common formatting variants such as (416) 555-0199, 416.555.0199, 1-416-555-0199, +1 416 555 0199.
 */
export function normalizeCanadianPhone(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || !ALLOWED_PHONE_CHARS.test(trimmed)) {
    return null;
  }

  // Only allow '+' as the very first character
  if (trimmed.indexOf("+", 1) !== -1) {
    return null;
  }

  let digits = trimmed.replace(/\D/g, "");

  if (digits.length === 11) {
    if (!digits.startsWith("1")) {
      return null;
    }
    digits = digits.slice(1);
  } else if (digits.length !== 10) {
    return null;
  }

  // NANP rules: area code (NPA) and exchange (NXX) cannot start with 0 or 1.
  // Also reject N11 service codes (e.g., 911, 411) as area codes.
  const areaCodeFirst = digits[0];
  const exchangeFirst = digits[3];
  if (areaCodeFirst < "2" || areaCodeFirst > "9") {
    return null;
  }
  if (exchangeFirst < "2" || exchangeFirst > "9") {
    return null;
  }
  if (digits[1] === "1" && digits[2] === "1") {
    return null;
  }

  return `+1${digits}`;
}
