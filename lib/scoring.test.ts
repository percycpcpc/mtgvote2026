import { describe, expect, it } from "vitest";
import { AWARD_REVEAL_THRESHOLD } from "./constants";
import {
  canUpvoteEntry,
  computeAwardStandings,
  computeBallotTransition,
  computeOverallStandings,
  detectSelfVote,
  partitionAwardStandings,
  pickNextPaletteColor,
  pointsForRank,
  validateBallotRanks,
} from "./scoring";
import type { AwardDTO, EntryDTO, MemberDTO } from "./types";

const memberA: MemberDTO = {
  id: "m-1",
  name: "Dave",
  color: "#f2d675",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const memberB: MemberDTO = {
  id: "m-2",
  name: "Sarah",
  color: "#e11d48",
  createdAt: "2026-12-01T00:01:00.000Z",
};

function makeEntry(
  id: string,
  name: string,
  owner: MemberDTO,
  createdAt: string
): EntryDTO {
  return {
    id,
    scryfallId: `scry-${id}`,
    commanderName: name,
    imageUrl: `https://cards.scryfall.io/normal/${id}.jpg`,
    artCropUrl: `https://cards.scryfall.io/art_crop/${id}.jpg`,
    setCode: "cmm",
    colors: ["B"],
    deckName: `${owner.name}'s ${name}`,
    tagline: "Completely fair Magic.",
    ownerId: owner.id,
    submittedById: owner.id,
    isDemo: false,
    createdAt,
    owner,
    submittedBy: owner,
  };
}

const award1: AwardDTO = {
  id: "a-1",
  title: "Saltmine Employee of the Month",
  citation: "The deck nobody wants to sit next to ever again.",
  sortOrder: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const award2: AwardDTO = {
  id: "a-2",
  title: "The Christmas Tree",
  citation: "Blingiest, foil-est, hardest-to-shuffle deck.",
  sortOrder: 2,
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("pointsForRank", () => {
  it("assigns 3/2/1 for ranks 1/2/3 and 0 otherwise", () => {
    expect(pointsForRank(1)).toBe(3);
    expect(pointsForRank(2)).toBe(2);
    expect(pointsForRank(3)).toBe(1);
    expect(pointsForRank(0)).toBe(0);
    expect(pointsForRank(4)).toBe(0);
  });
});

describe("validateBallotRanks", () => {
  it("accepts full, partial, and empty ballots", () => {
    const full = validateBallotRanks({ "1": "e1", "2": "e2", "3": "e3" });
    expect(full.ok).toBe(true);
    if (full.ok) {
      expect(full.rankedPairs).toHaveLength(3);
    }

    const partial = validateBallotRanks({ "1": "e1", "2": null, "3": "e3" });
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.rankedPairs).toEqual([
        { rank: 1, entryId: "e1" },
        { rank: 3, entryId: "e3" },
      ]);
    }

    const empty = validateBallotRanks({ "1": null, "2": null, "3": null });
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.rankedPairs).toHaveLength(0);
    }
  });

  it("rejects duplicate entry across slots", () => {
    const dup = validateBallotRanks({ "1": "e1", "2": "e1", "3": null });
    expect(dup.ok).toBe(false);
  });
});

describe("computeBallotTransition (rank replacement & upvote-to-rank migration)", () => {
  it("tracks rank swaps, removals, and marks ranked entries for upvote removal", () => {
    const plan = computeBallotTransition(
      [
        { rank: 1, entryId: "e1" },
        { rank: 2, entryId: "e2" },
      ],
      { "1": "e2", "2": "e3", "3": null }
    );

    expect(plan.isAmendment).toBe(true);
    expect(plan.isClear).toBe(false);
    expect(plan.toInsert).toEqual([
      { rank: 1, entryId: "e2" },
      { rank: 2, entryId: "e3" },
    ]);
    // Both e2 and e3 must have any existing upvotes removed inside the transaction
    expect(plan.entryIdsToRemoveUpvotes).toEqual(["e2", "e3"]);
    expect(plan.events).toEqual([
      { entryId: "e2", action: "rank_1" },
      { entryId: "e3", action: "rank_2" },
      { entryId: "e1", action: "unrank" },
    ]);
  });

  it("handles clearing all slots cleanly", () => {
    const plan = computeBallotTransition(
      [{ rank: 1, entryId: "e1" }],
      { "1": null, "2": null, "3": null }
    );
    expect(plan.isClear).toBe(true);
    expect(plan.toInsert).toEqual([]);
    expect(plan.events).toEqual([{ entryId: "e1", action: "unrank" }]);
  });
});

describe("canUpvoteEntry (409 conflict guard)", () => {
  it("returns 409 when the entry is currently in the voter's Top 3", () => {
    const res = canUpvoteEntry("e2", ["e1", "e2"]);
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.status).toBe(409);
    }
  });

  it("allows upvoting an entry not in the voter's Top 3", () => {
    const res = canUpvoteEntry("e4", ["e1", "e2", "e3"]);
    expect(res.allowed).toBe(true);
  });
});

describe("computeAwardStandings (scoring math & tie-breaks)", () => {
  const e1 = makeEntry("e1", "Tergrid, God of Fright", memberA, "2026-12-01T10:00:00.000Z");
  const e2 = makeEntry("e2", "Atraxa, Praetors' Voice", memberB, "2026-12-01T11:00:00.000Z");
  const e3 = makeEntry("e3", "The Ur-Dragon", memberA, "2026-12-01T12:00:00.000Z");

  it("computes podium points (3/2/1) + upvotes (+1) and breaks ties by podiumPoints -> upvotes -> earlier createdAt", () => {
    // e1: 1st place (3) + 0 upvotes = 3 pts (3 podium)
    // e2: 3rd place (1) + 2 upvotes = 3 pts (1 podium, 2 upvotes)
    // e3: 1st place (3) + 0 upvotes = 3 pts (3 podium, created LATER than e1)
    const standings = computeAwardStandings(
      [e3, e2, e1],
      [
        { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
        { awardId: award1.id, entryId: "e2", memberId: "m-1", rank: 3 },
        { awardId: award1.id, entryId: "e3", memberId: "m-2", rank: 1 },
      ],
      [
        { awardId: award1.id, entryId: "e2", memberId: "m-2" },
        { awardId: award1.id, entryId: "e2", memberId: "m-3" },
      ],
      award1.id,
      "m-1"
    );

    // All three have totalScore === 3:
    // e1 beats e3 on earlier createdAt; both beat e2 on higher podiumPoints (3 vs 1).
    expect(standings.map((s) => s.entry.id)).toEqual(["e1", "e3", "e2"]);
    expect(standings[0].totalScore).toBe(3);
    expect(standings[0].podiumPoints).toBe(3);
    expect(standings[0].viewerRank).toBe(1);
    expect(standings[2].podiumPoints).toBe(1);
    expect(standings[2].upvoteCount).toBe(2);
    expect(standings[2].viewerRank).toBe(3);
  });

  it("tracks viewerUpvoted accurately and ignores other awards", () => {
    const standings = computeAwardStandings(
      [e1, e2],
      [{ awardId: award2.id, entryId: "e1", memberId: "m-1", rank: 1 }],
      [{ awardId: award1.id, entryId: "e2", memberId: "m-1" }],
      award1.id,
      "m-1"
    );

    expect(standings[0].entry.id).toBe("e2");
    expect(standings[0].totalScore).toBe(1);
    expect(standings[0].viewerUpvoted).toBe(true);
    expect(standings[1].totalScore).toBe(0);
  });
});

describe("reveal threshold & partitionAwardStandings (3+ supporters)", () => {
  const e0 = makeEntry("e0", "Zero Votes Deck", memberA, "2026-12-01T09:00:00.000Z");
  const e1 = makeEntry("e1", "One Vote Deck", memberA, "2026-12-01T10:00:00.000Z");
  const e2 = makeEntry("e2", "Two Votes Deck", memberB, "2026-12-01T11:00:00.000Z");
  const e3 = makeEntry("e3", "Three Votes Mixed Deck", memberB, "2026-12-01T12:00:00.000Z");

  it("keeps 0, 1, and 2 supporters sealed and unseals at 3 supporters (including 2 podium + 1 upvote)", () => {
    expect(AWARD_REVEAL_THRESHOLD).toBe(3);

    const standings = computeAwardStandings(
      [e0, e1, e2, e3],
      [
        // e1: 1 supporter (rank 1 = 3 pts, still sealed!)
        { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
        // e2: 2 supporters (rank 1 + rank 2 = 5 pts, still sealed!)
        { awardId: award1.id, entryId: "e2", memberId: "m-1", rank: 1 },
        { awardId: award1.id, entryId: "e2", memberId: "m-2", rank: 2 },
        // e3: 2 podium + 1 upvote = 3 supporters (rank 2 + rank 3 + upvote = 4 pts -> REVEALED!)
        { awardId: award1.id, entryId: "e3", memberId: "m-1", rank: 2 },
        { awardId: award1.id, entryId: "e3", memberId: "m-2", rank: 3 },
      ],
      [
        { awardId: award1.id, entryId: "e3", memberId: "m-3" },
      ],
      award1.id
    );

    const byId = new Map(standings.map((s) => [s.entry.id, s]));
    expect(byId.get("e0")?.voteCount).toBe(0);
    expect(byId.get("e0")?.isRevealed).toBe(false);

    expect(byId.get("e1")?.voteCount).toBe(1);
    expect(byId.get("e1")?.isRevealed).toBe(false);

    expect(byId.get("e2")?.voteCount).toBe(2);
    expect(byId.get("e2")?.isRevealed).toBe(false);

    expect(byId.get("e3")?.voteCount).toBe(3);
    expect(byId.get("e3")?.totalScore).toBe(4);
    expect(byId.get("e3")?.isRevealed).toBe(true);

    const { revealed, sealedCount } = partitionAwardStandings(standings);
    expect(revealed.map((s) => s.entry.id)).toEqual(["e3"]);
    // e1 (1 vote) and e2 (2 votes) are building momentum; e0 (0 votes) is not counted in sealedCount
    expect(sealedCount).toBe(2);
  });

  it("unseals at 3 pure upvotes (0 podium + 3 upvotes = 3 supporters)", () => {
    const standings = computeAwardStandings(
      [e1],
      [],
      [
        { awardId: award1.id, entryId: "e1", memberId: "m-1" },
        { awardId: award1.id, entryId: "e1", memberId: "m-2" },
        { awardId: award1.id, entryId: "e1", memberId: "m-3" },
      ],
      award1.id
    );

    const { revealed, sealedCount } = partitionAwardStandings(standings);
    expect(revealed).toHaveLength(1);
    expect(revealed[0].voteCount).toBe(3);
    expect(revealed[0].totalScore).toBe(3);
    expect(revealed[0].isRevealed).toBe(true);
    expect(sealedCount).toBe(0);
  });
});

describe("computeOverallStandings (Deck of the Year — revealed awards only)", () => {
  const e1 = makeEntry("e1", "Tergrid, God of Fright", memberA, "2026-12-01T10:00:00.000Z");
  const e2 = makeEntry("e2", "Atraxa, Praetors' Voice", memberB, "2026-12-01T11:00:00.000Z");
  const e3 = makeEntry("e3", "Unrevealed Menace", memberB, "2026-12-01T12:00:00.000Z");

  it("accumulates points, upvotes, and leadingAwardsCount only from awards where the entry has 3+ votes", () => {
    const overall = computeOverallStandings(
      [e1, e2, e3],
      [award1, award2],
      [
        // Award 1: e1 has 3 supporters (2 podium + 1 upvote = 6 pts) -> REVEALED & leads Award 1
        { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 }, // 3
        { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 2 }, // 2
        // Award 1: e3 has only 2 supporters (rank 1 x2 = 6 pts) -> SEALED, must NOT appear or block e1!
        { awardId: award1.id, entryId: "e3", memberId: "m-3", rank: 1 }, // 3
        { awardId: award1.id, entryId: "e3", memberId: "m-4", rank: 1 }, // 3
        // Award 2: e1 has only 2 supporters (rank 1 + rank 2 = 5 pts) -> SEALED, must be IGNORED in overall!
        { awardId: award2.id, entryId: "e1", memberId: "m-1", rank: 1 }, // 3
        { awardId: award2.id, entryId: "e1", memberId: "m-2", rank: 2 }, // 2
        // Award 2: e2 has 3 supporters (rank 1 + rank 2 + rank 3 = 6 pts) -> REVEALED & leads Award 2
        { awardId: award2.id, entryId: "e2", memberId: "m-1", rank: 1 }, // 3
        { awardId: award2.id, entryId: "e2", memberId: "m-2", rank: 2 }, // 2
        { awardId: award2.id, entryId: "e2", memberId: "m-3", rank: 3 }, // 1
      ],
      [
        // 3rd supporter for e1 in Award 1
        { awardId: award1.id, entryId: "e1", memberId: "m-3" }, // +1 (total 6 in Award 1)
        // 1 unrevealed upvote for e2 in Award 1 -> must be IGNORED
        { awardId: award1.id, entryId: "e2", memberId: "m-4" },
      ]
    );

    // e3 has 0 revealed awards so it is completely excluded from overallStandings
    expect(overall.map((o) => o.entry.id)).toEqual(["e2", "e1"]);

    // e2: 6 podium pts + 0 upvotes = 6 pts (only from Award 2; unrevealed Award 1 upvote ignored)
    expect(overall[0].entry.id).toBe("e2");
    expect(overall[0].totalScore).toBe(6);
    expect(overall[0].podiumPoints).toBe(6);
    expect(overall[0].upvoteCount).toBe(0);
    expect(overall[0].leadingAwardsCount).toBe(1);
    expect(overall[0].awardBreakdown.map((b) => b.awardId)).toEqual([award2.id]);

    // e1: 5 podium pts + 1 upvote = 6 pts (only from Award 1; unrevealed Award 2 ballots ignored)
    // Loses tie-break to e2 on podiumPoints (5 vs 6)
    expect(overall[1].entry.id).toBe("e1");
    expect(overall[1].totalScore).toBe(6);
    expect(overall[1].podiumPoints).toBe(5);
    expect(overall[1].upvoteCount).toBe(1);
    expect(overall[1].leadingAwardsCount).toBe(1);
    expect(overall[1].awardBreakdown.map((b) => b.awardId)).toEqual([award1.id]);
  });

  it("returns an empty array when no entry has reached 3 votes in any award", () => {
    const overall = computeOverallStandings(
      [e1, e2],
      [award1, award2],
      [
        { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
        { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 1 },
        { awardId: award2.id, entryId: "e2", memberId: "m-1", rank: 1 },
      ],
      [{ awardId: award2.id, entryId: "e2", memberId: "m-2" }]
    );

    expect(overall).toEqual([]);
  });
});

describe("detectSelfVote & pickNextPaletteColor", () => {
  it("detects when voter selects their own deck", () => {
    const entries = [
      { id: "e1", ownerId: "m-1" },
      { id: "e2", ownerId: "m-2" },
    ];
    expect(detectSelfVote(entries, ["e1"], "m-1")).toBe(true);
    expect(detectSelfVote(entries, ["e2"], "m-1")).toBe(false);
  });

  it("cycles through unused palette colors evenly", () => {
    const first = pickNextPaletteColor([]);
    const second = pickNextPaletteColor([first]);
    expect(first).not.toBe(second);
  });
});
