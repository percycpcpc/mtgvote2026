export const MEMBER_PALETTE = [
  "#39ecff", // Electric Cyan
  "#c0fc49", // Arcade Lime
  "#ff64ac", // Hot Pink
  "#fbbf24", // Sol Ring Amber
  "#a78bfa", // Arcane Violet
  "#fb923c", // Burn Orange
  "#34d399", // Emerald Ramp
  "#60a5fa", // Counterspell Blue
  "#f472b6", // Rose Salt
  "#e2e8f0", // Chrome Ice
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
  {
    sortOrder: 11,
    title: "The Longest Turn Deck",
    citation: "\"Hold on, let me check one more line.\" Most analysis-paralysis turn of 2026.",
  },
];

export const MANA_COLORS = [
  { code: "W", label: "White", bg: "#f8f3dc", fg: "#10192e", border: "#d9cca0" },
  { code: "U", label: "Blue", bg: "#1d4ed8", fg: "#f2f7ff", border: "#39ecff" },
  { code: "B", label: "Black", bg: "#1e1b2e", fg: "#e9d5ff", border: "#a78bfa" },
  { code: "R", label: "Red", bg: "#dc2626", fg: "#fef2f2", border: "#ff64ac" },
  { code: "G", label: "Green", bg: "#15803d", fg: "#ecfdf5", border: "#c0fc49" },
  { code: "C", label: "Colorless", bg: "#334155", fg: "#f2f7ff", border: "#94a3b8" },
] as const;

export const COPY = {
  tickerHeadline:
    "LIVE BRACKET BATTLE • OPEN VOTING — NO DEADLINE • CHANGE YOUR PICKS ANYTIME",
  tickerExtras: [
    "HOUSE RULE: Turn 1 Sol Ring is automatically suspicious",
    "SPONSORED BY: Keeping a 1-land hand because you had a Cultivate",
    "COMMITTEE NOTICE: Self-voting is legal and loudly judged",
    "NO DEADLINE: Update your picks anytime as friendships collapse",
  ],
  selfVoteToast:
    "Self-Vote Alert: You just voted for your own deck. Bold. Shameless. Logged.",
  ballotSealedToast:
    "Ballot locked in! Thanks for your petty honesty.",
  ballotAmendedToast:
    "Ballot updated. History has been quietly rewritten.",
  ballotClearedToast:
    "Ballot cleared. Your conscience remains questionable.",
  ballotWithdrawnToast:
    "🔓 Ballot unsealed & withdrawn — your podium points were removed.",
  networkRetryError:
    "Connection glitched mid-turn. Please submit your ballot again.",
} as const;

export const ADMIN_COOKIE_NAME = "jankies_admin";
export const ACTOR_STORAGE_KEY = "actor";
export const SNOW_STORAGE_KEY = "jankies_snow";
export const POLL_INTERVAL_MS = 6000;
