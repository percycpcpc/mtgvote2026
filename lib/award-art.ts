export interface AwardHeroImage {
  webp: string;
  png: string;
  alt: string;
}

const AWARD_HERO_ART: Readonly<Record<number, AwardHeroImage>> = {
  1: {
    webp: "/awards/01-saltmine.webp",
    png: "/awards/01-saltmine.png",
    alt: "A sinister sleeved Commander deck wearing a miner's hard hat atop a glowing salt mine shaft, flanked by crystal salt clusters and a golden salt shaker trophy.",
  },
  2: {
    webp: "/awards/02-thats-legal.webp",
    png: "/awards/02-thats-legal.png",
    alt: "A bespectacled Commander deck in a powdered judge's wig banging a golden gavel at a gilded bench amidst swirling green scales of dubious legality.",
  },
  3: {
    webp: "/awards/03-all-removal.webp",
    png: "/awards/03-all-removal.png",
    alt: "A furious crimson Commander deck in a fire helmet perched atop a smoldering mountain of swords, warhammers, and arrows.",
  },
  4: {
    webp: "/awards/04-bracket-2.webp",
    png: "/awards/04-bracket-2.png",
    alt: "A Commander deck wearing a cozy snowflake sweater, halo, and teddy bear with a pink number-2 balloon while its crackling golden mech gauntlet shatters the power-level meter.",
  },
  5: {
    webp: "/awards/05-21-damage.webp",
    png: "/awards/05-21-damage.png",
    alt: "A Commander deck in aviator goggles rocketing across a festive dinner table on a jet-propelled gilded sword-sleigh, scattering roast turkey and wine glasses.",
  },
  6: {
    webp: "/awards/06-fruitcake.webp",
    png: "/awards/06-fruitcake.png",
    alt: "A Commander deck wedged into a glowing candied-cherry holiday fruitcake on a golden pedestal surrounded by levitating slices radiating dubious green mist.",
  },
  7: {
    webp: "/awards/07-mana-screw.webp",
    png: "/awards/07-mana-screw.png",
    alt: "A sweating, tearful Commander deck wrapped in a ragged cloak sitting on parched desert ground clutching red lands while staring at a tiny distant oasis.",
  },
  8: {
    webp: "/awards/08-political.webp",
    png: "/awards/08-political.png",
    alt: "A crowned Commander deck in a velvet pinstripe suit shaking hands across a poker table while slipping a bribe coin beneath the tablecloth under a king marionette.",
  },
  9: {
    webp: "/awards/09-one-more-game.webp",
    png: "/awards/09-one-more-game.png",
    alt: "A knit-scarfed Commander deck slumped in a tattered velvet armchair next to a 3:00 AM alarm clock and giant popcorn bowl beneath a moonlit snowy window.",
  },
  10: {
    webp: "/awards/10-missed-trigger.webp",
    png: "/awards/10-missed-trigger.png",
    alt: "A yawning Commander deck in striped pajamas and a sleep mask as hourglass sands run out beside a violently ringing alarm bell.",
  },
  11: {
    webp: "/awards/11-longest-turn.webp",
    png: "/awards/11-longest-turn.png",
    alt: "The Longest Turn Deck — a frantic clockwork Commander deck surrounded by spinning timers, stacked triggers, and a buzzing alarm clock while the rest of the pod waits.",
  },
};

/**
 * Returns the pre-generated 16:9 key-art hero banner for any mapped award slot
 * in AWARD_HERO_ART, or null for custom admin-added awards without art so callers
 * render an arcade mascot fallback.
 */
export function getAwardHeroImage(sortOrder: number): AwardHeroImage | null {
  if (!Number.isInteger(sortOrder) || sortOrder < 1) {
    return null;
  }
  return AWARD_HERO_ART[sortOrder] ?? null;
}
