import prisma from "../config/db.js";

export async function getDefaultEstate() {
  let estate = await prisma.estate.findFirst({
    include: { settings: { take: 1 } },
  });

  if (!estate) {
    estate = await prisma.estate.create({
      data: {
        name: "Palmview Gardens Estate",
        code: "DEFAULT",
      },
      include: { settings: { take: 1 } },
    });
  }

  return estate;
}