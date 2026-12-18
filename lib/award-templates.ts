export interface AwardTemplateDef {
  sortOrder: number;
  title: string;
  citation: string;
  templateKey: string;
  artKey: number;
}

export type SeasonPresetId = "full_season" | "monthly_meme" | "lightning_roast";
export type NextSeasonPresetId = "clone" | SeasonPresetId;

export const MAX_SEASON_AWARDS = 20;

/**
 * The 11 official built-in Jankies award templates, aligned 1:1 with
 * `public/awards/01-saltmine.png` .. `11-longest-turn.png` and `BUILTIN_TEMPLATE_KEYS_BY_SLOT`.
 */
export const ALL_AWARD_TEMPLATES: AwardTemplateDef[] = [
  {
    sortOrder: 1,
    title: "Saltmine Employee of the Month",
    citation: "The deck nobody wants to sit next to ever again.",
    templateKey: "saltmine",
    artKey: 1,
  },
  {
    sortOrder: 2,
    title: "\"Wait, That's Legal?\"",
    citation: "Most horrifying abuse of the Magic rules.",
    templateKey: "thats-legal",
    artKey: 2,
  },
  {
    sortOrder: 3,
    title: "The Oops, All Removal Deck",
    citation: "Zero wincons, 42 board wipes, and pure table spite.",
    templateKey: "all-removal",
    artKey: 3,
  },
  {
    sortOrder: 4,
    title: "The \"I Swear It's Bracket 2\" Deck",
    citation: "Biggest power-level liar at the table.",
    templateKey: "bracket-2",
    artKey: 4,
  },
  {
    sortOrder: 5,
    title: "21 Commander Damage Out of Nowhere",
    citation: "Turned a friendly table into an express trip to the shadow realm.",
    templateKey: "21-damage",
    artKey: 5,
  },
  {
    sortOrder: 6,
    title: "The Holiday Fruitcake Deck",
    citation: "Passed around the table, wildly questionable ingredients, somehow still alive.",
    templateKey: "fruitcake",
    artKey: 6,
  },
  {
    sortOrder: 7,
    title: "Permanent Mana Screw Honorary Plaque",
    citation: "Kept a greedy two-lander and watched everyone else play Magic for four turns.",
    templateKey: "mana-screw",
    artKey: 7,
  },
  {
    sortOrder: 8,
    title: "Most Unhinged Table Politics",
    citation: "Broke three deals before Turn 5 and still convinced the pod to attack someone else.",
    templateKey: "political",
    artKey: 8,
  },
  {
    sortOrder: 9,
    title: "\"One More Quick Game\" at 2:00 AM",
    citation: "Turned a 30-minute nightcap into a three-hour war of attrition.",
    templateKey: "one-more-game",
    artKey: 9,
  },
  {
    sortOrder: 10,
    title: "Chief Missed-Trigger Officer",
    citation: "Fourteen upkeep triggers on board; remembered zero until two turns later.",
    templateKey: "missed-trigger",
    artKey: 10,
  },
  {
    sortOrder: 11,
    title: "The Longest Turn Deck",
    citation: "\"Hold on, let me check one more line.\" Most analysis-paralysis turn of the season.",
    templateKey: "longest-turn",
    artKey: 11,
  },
];

export const BUILTIN_TEMPLATE_KEYS = new Set(
  ALL_AWARD_TEMPLATES.map((t) => t.templateKey)
);

export const LIGHTNING_ROAST_TEMPLATE_KEYS = [
  "saltmine",
  "bracket-2",
  "longest-turn",
] as const;

export const LIGHTNING_ROAST_AWARD_TEMPLATES: AwardTemplateDef[] =
  LIGHTNING_ROAST_TEMPLATE_KEYS.map((key, idx) => {
    const base = ALL_AWARD_TEMPLATES.find((a) => a.templateKey === key)!;
    return {
      sortOrder: idx + 1,
      title: base.title,
      citation: base.citation,
      templateKey: base.templateKey,
      artKey: base.artKey,
    };
  });

// Backward-compatible alias used by earlier Phase 1B callers
export const STARTER_3_SLOTS = [1, 4, 11] as const;
export const STARTER_3_AWARD_TEMPLATES: AwardTemplateDef[] =
  LIGHTNING_ROAST_AWARD_TEMPLATES;

export const SEASON_PRESET_META: ReadonlyArray<{
  id: SeasonPresetId;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    id: "full_season",
    label: "Full Season",
    badge: "11+ AWARDS",
    description:
      "All 11 illustrated Jankies templates plus any custom categories from your board.",
  },
  {
    id: "monthly_meme",
    label: "Meme Award of the Month",
    badge: "1 AWARD",
    description:
      "Quick monthly spotlight — pick any single award from the 11 templates with its art & lineage.",
  },
  {
    id: "lightning_roast",
    label: "Lightning Roast",
    badge: "3 AWARDS",
    description:
      "Three fast crowd-pleasers: Saltmine, \"I Swear It's Bracket 2\", and Longest Turn.",
  },
];

export function findAwardTemplateByKey(
  templateKey: string | null | undefined
): AwardTemplateDef | null {
  const clean = String(templateKey ?? "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  return ALL_AWARD_TEMPLATES.find((t) => t.templateKey === clean) ?? null;
}

export interface CustomAwardCarryover {
  title: string;
  citation: string;
  templateKey: string | null;
  artKey: number | null;
}

export function normalizeSeasonPresetInput(
  rawPreset: string | null | undefined
): SeasonPresetId | null {
  switch (rawPreset) {
    case "full_season":
    case "all11":
      return "full_season";
    case "monthly_meme":
      return "monthly_meme";
    case "lightning_roast":
    case "starter3":
      return "lightning_roast";
    default:
      return null;
  }
}

/**
 * Resolves the concrete ordered award definitions for a season preset.
 * Always preserves each template's canonical `templateKey` and `artKey` independent of `sortOrder`.
 */
export function resolveSeasonPresetAwards(params: {
  preset: SeasonPresetId | "all11" | "starter3";
  monthlyTemplateKey?: string | null;
  customAwards?: CustomAwardCarryover[];
}): { ok: true; awards: AwardTemplateDef[] } | { ok: false; error: string } {
  const normalized = normalizeSeasonPresetInput(params.preset);
  if (!normalized) {
    return { ok: false, error: "Unsupported season preset." };
  }

  if (normalized === "monthly_meme") {
    const requestedKey = (params.monthlyTemplateKey ?? "").trim() || "saltmine";
    const template = findAwardTemplateByKey(requestedKey);
    if (!template) {
      return {
        ok: false,
        error: `Unknown monthly award template "${requestedKey}". Choose one of the 11 built-in templates.`,
      };
    }
    return {
      ok: true,
      awards: [
        {
          sortOrder: 1,
          title: template.title,
          citation: template.citation,
          templateKey: template.templateKey,
          artKey: template.artKey,
        },
      ],
    };
  }

  if (normalized === "lightning_roast") {
    return {
      ok: true,
      awards: LIGHTNING_ROAST_AWARD_TEMPLATES.map((t, idx) => ({
        ...t,
        sortOrder: idx + 1,
      })),
    };
  }

  // full_season: all 11 built-in templates + any custom categories (capped at MAX_SEASON_AWARDS)
  const base: AwardTemplateDef[] = ALL_AWARD_TEMPLATES.map((t, idx) => ({
    ...t,
    sortOrder: idx + 1,
  }));

  const seenTitles = new Set(base.map((a) => a.title.trim().toLowerCase()));
  const extras = (params.customAwards ?? []).filter((c) => {
    const key = c.templateKey?.trim().toLowerCase() ?? "";
    if (key && BUILTIN_TEMPLATE_KEYS.has(key)) return false;
    const normTitle = c.title.trim().toLowerCase();
    if (!normTitle || seenTitles.has(normTitle)) return false;
    seenTitles.add(normTitle);
    return true;
  });

  for (const custom of extras) {
    if (base.length >= MAX_SEASON_AWARDS) break;
    const nextOrder = base.length + 1;
    base.push({
      sortOrder: nextOrder,
      title: custom.title.trim(),
      citation: custom.citation.trim(),
      templateKey: custom.templateKey ?? "",
      artKey: custom.artKey ?? nextOrder,
    });
  }

  return { ok: true, awards: base };
}

export const RESERVED_BOARD_SLUGS = new Set([
  "admin",
  "api",
  "auth",
  "awards",
  "b",
  "billing",
  "ceremony",
  "demo",
  "favicon",
  "hall",
  "health",
  "help",
  "host",
  "join",
  "login",
  "logout",
  "new",
  "pricing",
  "privacy",
  "s",
  "settings",
  "signup",
  "static",
  "terms",
  "_next",
]);

export function slugifyBoardSlug(input: string): string {
  return String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function isValidBoardSlug(slug: string): { ok: boolean; error?: string } {
  const clean = slug.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 48) {
    return { ok: false, error: "Board slug must be between 3 and 48 characters." };
  }
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(clean)) {
    return {
      ok: false,
      error: "Slug may only contain lowercase letters, numbers, and hyphens (no leading/trailing hyphens).",
    };
  }
  if (clean.includes("--")) {
    return { ok: false, error: "Slug cannot contain consecutive hyphens." };
  }
  if (RESERVED_BOARD_SLUGS.has(clean)) {
    return { ok: false, error: `"${clean}" is a reserved route name. Pick a different slug.` };
  }
  return { ok: true };
}
