export const MEMBER_PALETTE = [
  "#f2d675", // Champagne Gold
  "#e11d48", // Velvet Crimson
  "#34d399", // Holly Emerald
  "#60a5fa", // Sapphire Foil
  "#c084fc", // Mythic Amethyst
  "#fb923c", // Copper Chalice
  "#f472b6", // Rose Champagne
  "#2dd4bf", // Aether Teal
  "#fbbf24", // Sol Ring Amber
  "#cbd5e1", // Platinum Silver
] as const;

export const RANK_POINTS: Record<1 | 2 | 3, number> = {
  1: 3,
  2: 2,
  3: 1,
};

export const AWARD_REVEAL_THRESHOLD = 3;

export interface SeedAwardDef {
  sortOrder: number;
  title: string;
  citation: string;
}

export const SEEDED_AWARDS: SeedAwardDef[] = [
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
];

export const MANA_COLORS = [
  { code: "W", label: "White", bg: "#f8f3dc", fg: "#2a2312", border: "#d9cca0" },
  { code: "U", label: "Blue", bg: "#1d4ed8", fg: "#eff6ff", border: "#60a5fa" },
  { code: "B", label: "Black", bg: "#261c2c", fg: "#e9d5ff", border: "#7e5ca6" },
  { code: "R", label: "Red", bg: "#b91c1c", fg: "#fef2f2", border: "#f87171" },
  { code: "G", label: "Green", bg: "#15803d", fg: "#ecfdf5", border: "#4ade80" },
  { code: "C", label: "Colorless", bg: "#475569", fg: "#f8fafc", border: "#94a3b8" },
] as const;

export const COPY = {
  tickerHeadline:
    "LIVE FROM THE RED CARPET • OPEN VOTING — NO DEADLINE • CHANGE YOUR MIND ANYTIME • FORMAL ATTIRE OPTIONAL",
  tickerExtras: [
    "DRESS CODE REMINDER: Black tie optional; Sol Ring on Turn 1 strictly judged",
    "SPONSORED BY: Keeping a 1-land hand because you had a Cultivate",
    "ACADEMY NOTICE: Self-voting is permitted and shamelessly audited",
    "NO DEADLINE: Change your ballot anytime as friendships deteriorate",
  ],
  selfVoteToast:
    "Academy Audit: You just voted for your own deck. Bold. Shameless. Recorded.",
  ballotSealedToast:
    "Ballot sealed in crimson wax. The Academy thanks you for your petty honesty.",
  ballotAmendedToast:
    "Amendment notarized. History has been quietly rewritten.",
  ballotClearedToast:
    "Envelope wiped clean. Your conscience remains questionable.",
  ballotWithdrawnToast:
    "🔓 Ballot unsealed & withdrawn — your podium points were removed.",
  networkRetryError:
    "The teleprompter caught fire. Please try your ballot submission again.",
} as const;

export const ADMIN_COOKIE_NAME = "jankies_admin";
export const ACTOR_STORAGE_KEY = "actor";
export const SNOW_STORAGE_KEY = "jankies_snow";
export const POLL_INTERVAL_MS = 6000;
