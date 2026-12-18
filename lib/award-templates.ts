import { SEEDED_AWARDS } from "./constants";

export interface AwardTemplateDef {
  sortOrder: number;
  title: string;
  citation: string;
  templateKey: string;
  artKey: number;
}

const TEMPLATE_KEYS_BY_SLOT: Readonly<Record<number, string>> = {
  1: "saltmine",
  2: "thats-legal",
  3: "stole-turn-4",
  4: "cardboard-overlord",
  5: "casual-7",
  6: "christmas-tree",
  7: "whose-turn",
  8: "poverty-engine",
  9: "three-of-those",
  10: "mvp",
  11: "longest-turn",
};

export const ALL_AWARD_TEMPLATES: AwardTemplateDef[] = SEEDED_AWARDS.map((a) => ({
  sortOrder: a.sortOrder,
  title: a.title,
  citation: a.citation,
  templateKey: TEMPLATE_KEYS_BY_SLOT[a.sortOrder] ?? `award-${a.sortOrder}`,
  artKey: a.sortOrder,
}));

// Starter 3 funny awards preset (preserves original artKey & templateKey lineage)
export const STARTER_3_SLOTS = [1, 2, 5] as const;

export const STARTER_3_AWARD_TEMPLATES: AwardTemplateDef[] = STARTER_3_SLOTS.map(
  (slot, idx) => {
    const base = ALL_AWARD_TEMPLATES.find((a) => a.artKey === slot)!;
    return {
      sortOrder: idx + 1,
      title: base.title,
      citation: base.citation,
      templateKey: base.templateKey,
      artKey: base.artKey,
    };
  }
);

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
