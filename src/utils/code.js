import { randomInt } from "node:crypto";

// Excludes 0, O, 1 and I so codes are easy to read aloud at the gate.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePassCode(length = 6) {
  let code = "";

  for (let index = 0; index < length; index += 1) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }

  return code;
}
