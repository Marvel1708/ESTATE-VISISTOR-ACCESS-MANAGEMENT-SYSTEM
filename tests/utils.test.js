import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

process.env.DATABASE_URL ||= "postgresql://postgres:postgres@localhost:5432/estategate?schema=public";
process.env.JWT_SECRET ||= "test-secret";
process.env.QR_SIGNING_KEY ||= "test-qr-key";
process.env.QR_SIGNING_KEY_ID ||= "pilot-key-1";
process.env.QR_SIGNING_KEYS ||= JSON.stringify({
  "pilot-key-1": "test-qr-key",
  "legacy-key": "legacy-qr-secret",
});

const { normalizePhone, isValidNigerianPhone } = await import("../src/utils/phone.js");
const { generatePassCode } = await import("../src/utils/code.js");
const { signQrPayload, verifyQrPayload } = await import("../src/utils/qr.js");
const { computeWindow } = await import("../src/utils/time.js");
const { classifyBlocks, relevantBlockWhere } = await import("../src/utils/blocks.js");
const { shouldSendReminder } = await import("../src/utils/walkInTiming.js");

test("normalises Nigerian phone numbers", () => {
  assert.equal(normalizePhone("0803 123 4567"), "+2348031234567");
  assert.equal(normalizePhone("803-123-4567"), "+2348031234567");
  assert.equal(normalizePhone("+2348031234567"), "+2348031234567");
  assert.equal(isValidNigerianPhone("08031234567"), true);
  assert.equal(isValidNigerianPhone("123"), false);
});

test("generates unambiguous 6-character codes", () => {
  const code = generatePassCode();
  assert.equal(code.length, 6);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
});

test("signs and verifies QR payloads", () => {
  const validFrom = new Date("2026-11-25T13:30:00.000Z");
  const validTo = new Date("2026-11-25T18:00:00.000Z");
  const token = signQrPayload({
    passId: "pass-1",
    code: "ABC234",
    estateId: "estate-1",
    validFrom,
    validTo,
  });

  const payload = verifyQrPayload(token);

  assert.equal(payload.passId, "pass-1");
  assert.equal(payload.kid, "pilot-key-1");
  assert.equal(verifyQrPayload(`${token}tampered`), null);
});

test("applies the default 30m/4h window and the 24h maximum", () => {
  const expected = "2026-11-25T14:00:00";
  const { from, to } = computeWindow(expected);

  assert.equal(to.getTime() - from.getTime(), 4.5 * 60 * 60 * 1000);
  assert.match(from.toISOString(), /12:30:00\.000Z$/);

  assert.throws(
    () => computeWindow(expected, "2026-11-25T13:00:00", "2026-11-26T14:00:00"),
    /24 hours/,
  );
});

function signWithKey(kid, key) {
  const body = Buffer.from(
    JSON.stringify({
      passId: "pass-1",
      code: "ABC234",
      estateId: "estate-1",
      validFrom: "2026-11-25T13:30:00.000Z",
      validTo: "2026-11-25T18:00:00.000Z",
      kid,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${signature}`;
}

test("verifies QR payloads signed by a retired key id", () => {
  const token = signWithKey("legacy-key", "legacy-qr-secret");
  const payload = verifyQrPayload(token);

  assert.equal(payload.kid, "legacy-key");
  assert.equal(payload.passId, "pass-1");
  assert.equal(verifyQrPayload(`${token}tampered`), null);
});

test("rejects QR payloads with an unknown key id", () => {
  assert.equal(verifyQrPayload(signWithKey("retired-but-unconfigured", "any-key")), null);
});

test("scopes block lookup to the resident's house and estate-level blocks", () => {
  const normalizedPhone = "+2348031234567";
  const where = relevantBlockWhere({
    estateId: "estate-1",
    houseId: "house-1",
    normalizedPhone,
    visitorName: "Ada Okafor",
  });

  assert.deepEqual(where, {
    estateId: "estate-1",
    OR: [
      { houseId: null, normalizedPhone },
      { houseId: "house-1", normalizedPhone },
      { houseId: null, fullName: { equals: "Ada Okafor", mode: "insensitive" } },
      { houseId: "house-1", fullName: { equals: "Ada Okafor", mode: "insensitive" } },
    ],
  });
});

test("classifies a phone block as hard and a name-only match as a warning", () => {
  const normalizedPhone = "+2348031234567";
  const blocks = [
    { normalizedPhone: "+2348099999999", fullName: "Ada Okafor" },
    { normalizedPhone, fullName: "Different Name" },
  ];

  const { phoneBlock, nameOnlyMatch } = classifyBlocks(blocks, normalizedPhone);

  assert.equal(phoneBlock.fullName, "Different Name");
  assert.equal(nameOnlyMatch.fullName, "Ada Okafor");
});

test("sends the walk-in reminder only at or after 30 seconds", () => {
  const requestedAt = new Date("2026-11-25T14:00:00.000Z");

  assert.equal(
    shouldSendReminder(requestedAt, new Date(requestedAt.getTime() + 29_999)),
    false,
  );
  assert.equal(
    shouldSendReminder(requestedAt, new Date(requestedAt.getTime() + 30_000)),
    true,
  );
});
