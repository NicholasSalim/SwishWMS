import { PrismaClient } from "@prisma/client";
import { seedInventory } from "./seed-inventory";
import { seedInbound } from "./seed-inbound";

const prisma = new PrismaClient();

async function runDemoSeed() {
  await seedInventory(prisma);
  await seedInbound(prisma);
}

runDemoSeed()
  .catch((error) => {
    console.error("Failed to seed demo transactions:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
