import { ApiError } from "./errors.js";

const LAGOS_OFFSET = "+01:00";
const THIRTY_MINUTES = 30 * 60 * 1000;
const FOUR_HOURS = 4 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/;

export function parseDateTime(value, fieldName = "date") {
  if (!value) {
    throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} is required.`);
  }

  const raw = String(value).trim();
  const iso = HAS_OFFSET.test(raw) ? raw : `${raw}${LAGOS_OFFSET}`;
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    throw new ApiError(400, "VALIDATION_ERROR", `${fieldName} is not a valid date.`);
  }

  return date;
}

/**
 * Applies the confirmed policy:
 * default = expected time -30m to +4h, maximum window = 24h.
 */
export function computeWindow(expectedAt, validFrom, validTo) {
  const expected = parseDateTime(expectedAt || validFrom, "expectedAt");
  const from = validFrom ? parseDateTime(validFrom, "validFrom") : new Date(expected.getTime() - THIRTY_MINUTES);
  const to = validTo ? parseDateTime(validTo, "validTo") : new Date(expected.getTime() + FOUR_HOURS);

  if (to <= from) {
    throw new ApiError(400, "VALIDATION_ERROR", "validTo must be after validFrom.");
  }

  if (to.getTime() - from.getTime() > TWENTY_FOUR_HOURS) {
    throw new ApiError(400, "VALIDATION_ERROR", "A pass window cannot exceed 24 hours.");
  }

  return { expected, from, to };
}
