import type { AwardDTO, BallotRanks } from "./types";

export const EMPTY_BALLOT: BallotRanks = { "1": null, "2": null, "3": null };

export type BallotSlotKey = "1" | "2" | "3";

export const BALLOT_SLOTS: readonly BallotSlotKey[] = ["1", "2", "3"];

export function sameBallot(a: BallotRanks, b: BallotRanks): boolean {
  return a["1"] === b["1"] && a["2"] === b["2"] && a["3"] === b["3"];
}

export function getRankedIds(ranks: BallotRanks): string[] {
  const out: string[] = [];
  for (const slot of BALLOT_SLOTS) {
    const id = ranks[slot];
    if (id) out.push(id);
  }
  return out;
}

export function filledCount(ranks: BallotRanks): number {
  return getRankedIds(ranks).length;
}

export function compactBallotRanks(ids: readonly string[]): BallotRanks {
  const unique: string[] = [];
  for (const id of ids) {
    if (id && !unique.includes(id)) {
      unique.push(id);
      if (unique.length === 3) break;
    }
  }
  return {
    "1": unique[0] ?? null,
    "2": unique[1] ?? null,
    "3": unique[2] ?? null,
  };
}

export function getEntryRank(ranks: BallotRanks, entryId: string): 1 | 2 | 3 | null {
  if (ranks["1"] === entryId) return 1;
  if (ranks["2"] === entryId) return 2;
  if (ranks["3"] === entryId) return 3;
  return null;
}

export function rankLabel(rank: 1 | 2 | 3): "1ST" | "2ND" | "3RD" {
  return rank === 1 ? "1ST" : rank === 2 ? "2ND" : "3RD";
}

export function rankPointsLabel(rank: 1 | 2 | 3): string {
  return rank === 1 ? "+3 pts" : rank === 2 ? "+2 pts" : "+1 pt";
}

export interface TogglePickResult {
  ranks: BallotRanks;
  saltedIds: string[];
  changed: boolean;
  blocked: boolean;
  removedSalt: boolean;
  assignedRank: 1 | 2 | 3 | null;
  feedback: string | null;
}

/**
 * One-click ranked toggle with Salt <-> Rank conflict resolution.
 * - Tapping an already-ranked deck removes it and compacts remaining picks.
 * - Tapping an unranked deck when 3 picks are already filled is blocked
 *   (never silently replaces an existing pick).
 * - Tapping a salted deck promotes it into the next podium slot and removes
 *   its Table Salt with a visible explanation.
 */
export function toggleRankPick(
  ranks: BallotRanks,
  saltedIds: readonly string[],
  entryId: string,
  entryLabel: string
): TogglePickResult {
  const existingRank = getEntryRank(ranks, entryId);
  if (existingRank !== null) {
    const remaining = getRankedIds(ranks).filter((id) => id !== entryId);
    return {
      ranks: compactBallotRanks(remaining),
      saltedIds: [...saltedIds],
      changed: true,
      blocked: false,
      removedSalt: false,
      assignedRank: null,
      feedback: null,
    };
  }

  const currentIds = getRankedIds(ranks);
  if (currentIds.length >= 3) {
    return {
      ranks,
      saltedIds: [...saltedIds],
      changed: false,
      blocked: true,
      removedSalt: false,
      assignedRank: null,
      feedback: "Remove a pick to make room.",
    };
  }

  const nextRanks = compactBallotRanks([...currentIds, entryId]);
  const assignedRank = getEntryRank(nextRanks, entryId);
  const wasSalted = saltedIds.includes(entryId);
  const nextSalted = wasSalted
    ? saltedIds.filter((id) => id !== entryId)
    : [...saltedIds];

  return {
    ranks: nextRanks,
    saltedIds: nextSalted,
    changed: true,
    blocked: false,
    removedSalt: wasSalted,
    assignedRank,
    feedback: wasSalted
      ? `Removed Table Salt from ${entryLabel} so it can take a podium spot.`
      : null,
  };
}

export interface SaltSelectionResult {
  ranks: BallotRanks;
  saltedIds: string[];
  removedFromRank: boolean;
  addedEntryId: string | null;
  removedEntryIds: string[];
  feedback: string | null;
}

/**
 * Resolves selecting a Table Salt (+1) entry from the dropdown or quick-salt toggle.
 * If the chosen deck was in the ranked Top 3, it is removed from the podium visibly.
 */
export function applySaltSelection(
  ranks: BallotRanks,
  saltedIds: readonly string[],
  entryId: string | null,
  entryLabel: string,
  mode: "dropdown" | "toggle" = "toggle"
): SaltSelectionResult {
  const uniqueSalt = Array.from(new Set(saltedIds));

  if (!entryId) {
    // Selecting "None" in dropdown clears single-salt selection
    return {
      ranks,
      saltedIds: [],
      removedFromRank: false,
      addedEntryId: null,
      removedEntryIds: uniqueSalt,
      feedback: null,
    };
  }

  const alreadySalted = uniqueSalt.includes(entryId);
  if (mode === "toggle" && alreadySalted) {
    return {
      ranks,
      saltedIds: uniqueSalt.filter((id) => id !== entryId),
      removedFromRank: false,
      addedEntryId: null,
      removedEntryIds: [entryId],
      feedback: null,
    };
  }

  if (mode === "dropdown" && alreadySalted && uniqueSalt.length === 1) {
    return {
      ranks,
      saltedIds: uniqueSalt,
      removedFromRank: false,
      addedEntryId: null,
      removedEntryIds: [],
      feedback: null,
    };
  }

  const wasRanked = getEntryRank(ranks, entryId) !== null;
  const nextRanks = wasRanked
    ? compactBallotRanks(getRankedIds(ranks).filter((id) => id !== entryId))
    : ranks;

  // Dropdown replaces when 0 or 1 salt is currently set; adds when user already has 2+ salts.
  const shouldReplaceSingle = mode === "dropdown" && uniqueSalt.length <= 1;
  const removedEntryIds = shouldReplaceSingle
    ? uniqueSalt.filter((id) => id !== entryId)
    : [];
  const nextSaltedIds = shouldReplaceSingle
    ? [entryId]
    : Array.from(new Set([...uniqueSalt, entryId]));

  return {
    ranks: nextRanks,
    saltedIds: nextSaltedIds,
    removedFromRank: wasRanked,
    addedEntryId: alreadySalted ? null : entryId,
    removedEntryIds,
    feedback: wasRanked
      ? `Removed ${entryLabel} from your Top 3 so it can receive Table Salt (+1).`
      : null,
  };
}

export function removeBallotSlot(ranks: BallotRanks, slot: BallotSlotKey): BallotRanks {
  const target = ranks[slot];
  if (!target) return ranks;
  const remaining = getRankedIds(ranks).filter((id) => id !== target);
  return compactBallotRanks(remaining);
}

export function moveBallotSlot(
  ranks: BallotRanks,
  slot: BallotSlotKey,
  direction: "up" | "down"
): BallotRanks {
  const ids = getRankedIds(ranks);
  const target = ranks[slot];
  if (!target) return ranks;
  const idx = ids.indexOf(target);
  if (idx === -1) return ranks;
  const nextIdx = direction === "up" ? idx - 1 : idx + 1;
  if (nextIdx < 0 || nextIdx >= ids.length) return ranks;

  const swapped = [...ids];
  const temp = swapped[idx];
  swapped[idx] = swapped[nextIdx];
  swapped[nextIdx] = temp;
  return compactBallotRanks(swapped);
}

export function swapBallotSlots(
  ranks: BallotRanks,
  from: BallotSlotKey,
  to: BallotSlotKey
): BallotRanks {
  if (from === to) return ranks;
  if (!ranks[from] && !ranks[to]) return ranks;
  const next: BallotRanks = {
    ...ranks,
    [from]: ranks[to],
    [to]: ranks[from],
  };
  return compactBallotRanks(getRankedIds(next));
}

export function formatDeckDisplayName(deckName: string, commanderName: string): string {
  const trimmedDeck = deckName.trim();
  return trimmedDeck || commanderName.trim();
}

export function hasDistinctCommander(deckName: string, commanderName: string): boolean {
  const d = deckName.trim().toLowerCase();
  const c = commanderName.trim().toLowerCase();
  return Boolean(d && c && d !== c);
}

/**
 * Produces a concise mobile sticky top-bar identifier like "04 / Bracket 2"
 * while staying safe for any custom/admin-edited award title.
 */
export function formatShortAwardIdentifier(awardIndex: number, title: string): string {
  const num = awardIndex > 0 ? String(awardIndex).padStart(2, "0") : "—";
  let clean = title.trim();
  // Strip outer "The ... Deck" wrapper
  clean = clean.replace(/^the\s+/i, "").replace(/\s+deck$/i, "").trim();
  // Strip surrounding smart or straight quotes
  clean = clean.replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim();
  // Strip common conversational lead-ins for compact mobile bars
  clean = clean
    .replace(/^i\s+swear\s+it['’]s\s+(?:a\s+)?/i, "")
    .replace(/^wait,\s+/i, "")
    .replace(/^oops,\s+/i, "")
    .replace(/^why\s+do\s+you\s+have\s+/i, "")
    .trim();
  clean = clean.replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim();

  if (!clean) clean = title.trim() || `Award ${num}`;

  const maxLen = 18;
  if (clean.length > maxLen) {
    const words = clean.split(/\s+/);
    let acc = "";
    for (const word of words) {
      const candidate = acc ? `${acc} ${word}` : word;
      if (candidate.length > maxLen && acc) break;
      acc = candidate;
    }
    clean = acc.length > maxLen ? `${acc.slice(0, maxLen - 1).trimEnd()}…` : acc;
  }

  return `${num} / ${clean}`;
}

export interface NextAwardInfo<
  T extends Pick<AwardDTO, "id" | "sortOrder"> = AwardDTO,
> {
  award: T;
  /** 1-based position of the next award when sorted by sortOrder ascending. */
  index: number;
  total: number;
}

/**
 * Returns the next award after `currentAwardId` when awards are ordered by
 * `sortOrder` ascending, along with its 1-based position and total count.
 * Returns `null` on the last award, an unknown award ID, or an empty list
 * (intentionally never wraps back to Award 01).
 */
export function getNextAward<T extends Pick<AwardDTO, "id" | "sortOrder">>(
  awards: readonly T[],
  currentAwardId: string
): NextAwardInfo<T> | null {
  if (!awards.length || !currentAwardId) return null;
  const ordered = [...awards].sort((a, b) => a.sortOrder - b.sortOrder);
  const currentIndex = ordered.findIndex((award) => award.id === currentAwardId);
  if (currentIndex < 0 || currentIndex >= ordered.length - 1) {
    return null;
  }
  return {
    award: ordered[currentIndex + 1],
    index: currentIndex + 2,
    total: ordered.length,
  };
}
