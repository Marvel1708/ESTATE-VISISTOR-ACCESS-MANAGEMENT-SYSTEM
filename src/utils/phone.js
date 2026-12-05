const NIGERIAN_MOBILE = /^\+234\d{10}$/;

/**
 * Strip separators and convert Nigerian local formats to +234.
 * Examples: "0803 123 4567" -> "+2348031234567", "+2348031234567" stays.
 */
export function normalizePhone(input) {
  if (input === null || input === undefined) return "";

  let digits = String(input).trim().replace(/[\s\-()]/g, "");

  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("234")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);

  return `+234${digits}`;
}

export function isValidNigerianPhone(input) {
  return NIGERIAN_MOBILE.test(normalizePhone(input));
}
