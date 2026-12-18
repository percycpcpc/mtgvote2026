import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

export const seedPrisma = new PrismaClient();
const prisma = seedPrisma;

export const SEEDED_AWARDS = [
  {
    sortOrder: 1,
    title: "Saltmine Employee of the Month",
    citation: "The deck nobody wants to sit next to ever again.",
  },
  {
    sortOrder: 2,
    title: "\"Wait, That's Legal?\"",
    citation: "Most horrifying abuse of the Magic rules.",
  },
  {
    sortOrder: 3,
    title: "The Grinch Who Stole Turn 4",
    citation: "Most efficient Stax / resource denial.",
  },
  {
    sortOrder: 4,
    title: "Cardboard Overlord",
    citation: "Most expensive deck that still lost to a precon.",
  },
  {
    sortOrder: 5,
    title: "\"I Swear It's a Casual 7\"",
    citation: "Biggest power-level liar at the table.",
  },
  {
    sortOrder: 6,
    title: "The Christmas Tree",
    citation: "Blingiest, foil-est, hardest-to-shuffle deck.",
  },
  {
    sortOrder: 7,
    title: "\"Wait, Whose Turn Is It?\"",
    citation: "Longest turns; consumed the most table oxygen.",
  },
  {
    sortOrder: 8,
    title: "Poverty Engine",
    citation: "Scariest power level achieved on a takeaway-lunch budget.",
  },
  {
    sortOrder: 9,
    title: "\"Why Do You Have Three of Those?\"",
    citation: "Most suspicious pet cards / spell selection.",
  },
  {
    sortOrder: 10,
    title: "MVP (Most Valuable Potato)",
    citation: "Overall 2026 table chaos agent.",
  },
  {
    sortOrder: 11,
    title: "The Longest Turn Deck",
    citation: "\"Hold on, let me check one more line.\" Most analysis-paralysis turn of 2026.",
  },
];

export const DEMO_COMMANDERS = [
  {
    scryfallId: "14dc88ee-bba9-4625-af0d-89f3762a0ead",
    commanderName: "Tergrid, God of Fright // Tergrid's Lantern",
    imageUrl:
      "https://cards.scryfall.io/grid/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
    artCropUrl:
      "https://cards.scryfall.io/art/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
    displayImageUrl:
      "https://cards.scryfall.io/display/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
    setCode: "khm",
    colors: ["B"],
    deckName: "Our Deck, Comrade",
    tagline: "Plays your permanents faster than you do. Zero friends survived.",
  },
  {
    scryfallId: "d0d33d52-3d28-4635-b985-51e126289259",
    commanderName: "Atraxa, Praetors' Voice",
    imageUrl:
      "https://cards.scryfall.io/grid/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    artCropUrl:
      "https://cards.scryfall.io/art/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    displayImageUrl:
      "https://cards.scryfall.io/display/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    setCode: "2xm",
    colors: ["B", "G", "U", "W"],
    deckName: "Totally Fair Proliferate",
    tagline: "Swore there was no infect in the list right before Turn 5 poison.",
  },
  {
    scryfallId: "10d42b35-844f-4a64-9981-c6118d45e826",
    commanderName: "The Ur-Dragon",
    imageUrl:
      "https://cards.scryfall.io/grid/front/1/0/10d42b35-844f-4a64-9981-c6118d45e826.webp?1783915607",
    artCropUrl:
      "https://cards.scryfall.io/art/front/1/0/10d42b35-844f-4a64-9981-c6118d45e826.webp?1783915607",
    displayImageUrl:
      "https://cards.scryfall.io/display/front/1/0/10d42b35-844f-4a64-9981-c6118d45e826.webp?1783915607",
    setCode: "cmm",
    colors: ["B", "G", "R", "U", "W"],
    deckName: "Five-Color Mortgage Payment",
    tagline: "Worth a used hatchback; still died to a $35 goblin precon.",
  },
  {
    scryfallId: "d67be074-cdd4-41d9-ac89-0a0456c4e4b2",
    commanderName: "Sheoldred, the Apocalypse",
    imageUrl:
      "https://cards.scryfall.io/grid/front/d/6/d67be074-cdd4-41d9-ac89-0a0456c4e4b2.webp?1783921327",
    artCropUrl:
      "https://cards.scryfall.io/art/front/d/6/d67be074-cdd4-41d9-ac89-0a0456c4e4b2.webp?1783921327",
    displayImageUrl:
      "https://cards.scryfall.io/display/front/d/6/d67be074-cdd4-41d9-ac89-0a0456c4e4b2.webp?1783921327",
    setCode: "dmu",
    colors: ["B"],
    deckName: "Taxed for Drawing Cards",
    tagline: "Every draw step feels like an IRS audit at 1:00 AM.",
  },
];

export async function seedAwardsIfEmpty() {
  const count = await prisma.award.count();
  if (count > 0) {
    console.log(`[seed] Awards already present (${count}); skipping award seed.`);
    return false;
  }
  const result = await prisma.award.createMany({
    data: SEEDED_AWARDS,
    skipDuplicates: true,
  });
  console.log(`[seed] Inserted ${result.count} official Jankies awards.`);
  return result.count > 0;
}

export async function seedDemoRoster(force = false) {
  const [memberCount, entryCount] = await Promise.all([
    prisma.member.count(),
    prisma.entry.count(),
  ]);

  if (!force && (memberCount > 0 || entryCount > 0)) {
    console.log(
      `[seed] Database already populated (${memberCount} members, ${entryCount} entries); skipping demo seed.`
    );
    return;
  }

  let demoMember = await prisma.member.findFirst({
    where: { name: "Demo Guest" },
  });
  if (!demoMember) {
    demoMember = await prisma.member.create({
      data: {
        name: "Demo Guest",
        color: "#f2d675",
      },
    });
  }

  let inserted = 0;
  const refreshedAt = new Date();
  for (const card of DEMO_COMMANDERS) {
    const exists = await prisma.entry.findFirst({
      where: {
        scryfallId: card.scryfallId,
        ownerId: demoMember.id,
      },
    });
    if (exists) continue;

    await prisma.entry.create({
      data: {
        ...card,
        artRefreshedAt: refreshedAt,
        ownerId: demoMember.id,
        submittedById: demoMember.id,
        isDemo: true,
      },
    });
    inserted += 1;
  }

  console.log(`[seed] Demo Guest ready with ${inserted} newly seeded demo entries.`);
}

async function main() {
  try {
    await seedAwardsIfEmpty();
    await seedDemoRoster(false);
  } catch (err) {
    console.error("[seed] Error during idempotent seed:", err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main();
}
