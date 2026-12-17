import { seedAwardsIfEmpty, seedDemoRoster, seedPrisma } from "./seed.mjs";

async function run() {
  try {
    await seedAwardsIfEmpty();
    await seedDemoRoster(true);
    console.log("[seed:demo] Complete.");
  } catch (err) {
    console.error("[seed:demo] Failed:", err);
    process.exitCode = 1;
  } finally {
    await seedPrisma.$disconnect();
  }
}

run();
