/**
 * Prisma filter for blocks that actually apply to a resident's house.
 * Estate-level blocks (houseId === null) apply everywhere; resident blocks
 * apply only to the house that created them.
 */
export function relevantBlockWhere({ estateId, houseId, normalizedPhone, visitorName }) {
  const name = { equals: String(visitorName).trim(), mode: "insensitive" };

  return {
    estateId,
    OR: [
      { houseId: null, normalizedPhone },
      { houseId, normalizedPhone },
      { houseId: null, fullName: name },
      { houseId, fullName: name },
    ],
  };
}

/**
 * A phone match is a hard BLOCKED; a name-only match is a warning.
 */
export function classifyBlocks(blocks, normalizedPhone) {
  const phoneBlock = blocks.find((block) => block.normalizedPhone === normalizedPhone);
  const nameOnlyMatch = blocks.find((block) => block.normalizedPhone !== normalizedPhone);

  return { phoneBlock, nameOnlyMatch };
}
