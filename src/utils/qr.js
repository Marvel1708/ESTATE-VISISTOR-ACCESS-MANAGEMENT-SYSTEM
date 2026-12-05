import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

const decode = (value) =>
  JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

/**
 * QR payload = base64url(JSON).base64url(HMAC-SHA256)
 * The JSON includes `kid` so old signing keys can still verify until passes expire.
 */
export function signQrPayload({ passId, code, estateId, validFrom, validTo }) {
  const payload = {
    passId,
    code,
    estateId,
    validFrom: new Date(validFrom).toISOString(),
    validTo: new Date(validTo).toISOString(),
    kid: env.qrKid,
  };

  const body = encode(payload);
  const signature = createHmac("sha256", env.qrSigningKey)
    .update(body)
    .digest("base64url");

  return `${body}.${signature}`;
}

export function verifyQrPayload(token) {
  const [body, signature] = String(token).split(".");

  if (!body || !signature) return null;

  let payload;
  try {
    payload = decode(body);
  } catch {
    return null;
  }

  // The kid is untrusted until the HMAC passes, but it is safe to use it only
  // to select which locally configured key should verify the signature.
  const signingKey = payload?.kid ? env.qrSigningKeys?.[payload.kid] : env.qrSigningKey;
  if (!signingKey) return null;

  const expected = createHmac("sha256", signingKey)
    .update(body)
    .digest("base64url");

  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  return payload;
}
