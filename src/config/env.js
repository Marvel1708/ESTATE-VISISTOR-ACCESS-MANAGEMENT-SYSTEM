import "dotenv/config";

const required = [
  "DATABASE_URL",
  "JWT_SECRET",
  "QR_SIGNING_KEY",
  "QR_SIGNING_KEY_ID",
];

const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

function parseQrSigningKeys() {
  const raw = process.env.QR_SIGNING_KEYS;
  if (!raw) return {};

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("QR_SIGNING_KEYS must be a JSON object mapping key IDs to signing keys.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("QR_SIGNING_KEYS must be a JSON object mapping key IDs to signing keys.");
  }

  return Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => typeof value === "string" && value.length > 0),
  );
}

const qrSigningKeys = parseQrSigningKeys();
// The active key always wins for the active kid, so signing and verification agree.
qrSigningKeys[process.env.QR_SIGNING_KEY_ID] = process.env.QR_SIGNING_KEY;

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  clientUrl: process.env.CLIENT_URL || "*",
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  qrSigningKey: process.env.QR_SIGNING_KEY,
  qrKid: process.env.QR_SIGNING_KEY_ID,
  qrSigningKeys,
};
