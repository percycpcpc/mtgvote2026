import { describe, expect, it } from "vitest";
import { AWARD_REVEAL_THRESHOLD } from "./constants";
import {
  applyBallotWithdrawal,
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
import { dedupeDispatchEvents, describeVoteEvent } from "./events";
import type { AwardDTO, EntryDTO, MemberDTO, VoteEventDTO } from "./types";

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
    commentCount: 0,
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

describe("ballot withdrawal & unsealing semantics", () => {
  const e1 = makeEntry("e1", "Tergrid, God of Fright", memberA, "2026-12-01T10:00:00.000Z");
  const e2 = makeEntry("e2", "Atraxa, Praetors' Voice", memberB, "2026-12-01T11:00:00.000Z");
  const e3 = makeEntry("e3", "The Ur-Dragon", memberA, "2026-12-01T12:00:00.000Z");

  it("drops an entry from 3 supporters to 2 and re-seals standings when a voter withdraws", () => {
    const initialBallots = [
      { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
      { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 1 },
      { awardId: award1.id, entryId: "e1", memberId: "m-3", rank: 2 },
    ];
    const initialUpvotes = [
      { awardId: award1.id, entryId: "e2", memberId: "m-1" },
    ];

    // Before withdrawal: e1 has 3 supporters -> revealed on public podium
    const beforeStandings = computeAwardStandings(
      [e1, e2, e3],
      initialBallots,
      initialUpvotes,
      award1.id,
      "m-1"
    );
    const beforePartition = partitionAwardStandings(beforeStandings);
    expect(beforePartition.revealed.map((s) => s.entry.id)).toEqual(["e1"]);
    expect(beforePartition.revealed[0].isRevealed).toBe(true);
    expect(beforePartition.revealed[0].voteCount).toBe(3);

    // m-1 withdraws their ballot (default includeUpvotes: false)
    const afterWithdraw = applyBallotWithdrawal(initialBallots, initialUpvotes, {
      awardId: award1.id,
      memberId: "m-1",
      includeUpvotes: false,
    });

    expect(afterWithdraw.removedBallots).toHaveLength(1);
    expect(afterWithdraw.removedUpvotes).toHaveLength(0);

    // Standings now have 2 supporters -> returned to sealed (excluded from public podium)
    const afterStandings = computeAwardStandings(
      [e1, e2, e3],
      afterWithdraw.ballots,
      afterWithdraw.upvotes,
      award1.id,
      "m-1"
    );
    const e1Standing = afterStandings.find((s) => s.entry.id === "e1");
    expect(e1Standing?.voteCount).toBe(2);
    expect(e1Standing?.isRevealed).toBe(false);
    expect(e1Standing?.viewerRank).toBeNull();

    const afterPartition = partitionAwardStandings(afterStandings);
    expect(afterPartition.revealed).toEqual([]);
    // e1 (2 votes) and e2 (1 preserved upvote) are both sealed
    expect(afterPartition.sealedCount).toBe(2);

    // Overall standings must also exclude e1 now that award1 dropped below 3 votes
    const overall = computeOverallStandings(
      [e1, e2, e3],
      [award1],
      afterWithdraw.ballots,
      afterWithdraw.upvotes
    );
    expect(overall).toEqual([]);
  });

  it("does not delete other voters' ballots or upvotes, nor ballots in other awards", () => {
    const ballots = [
      { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
      { awardId: award1.id, entryId: "e2", memberId: "m-1", rank: 2 },
      { awardId: award2.id, entryId: "e1", memberId: "m-1", rank: 1 }, // other award
      { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 1 }, // other voter
    ];
    const upvotes = [
      { awardId: award1.id, entryId: "e3", memberId: "m-1" },
      { awardId: award2.id, entryId: "e3", memberId: "m-1" }, // other award
      { awardId: award1.id, entryId: "e3", memberId: "m-2" }, // other voter
    ];

    const res = applyBallotWithdrawal(ballots, upvotes, {
      awardId: award1.id,
      memberId: "m-1",
      includeUpvotes: true,
    });

    expect(res.removedBallots).toEqual([
      { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
      { awardId: award1.id, entryId: "e2", memberId: "m-1", rank: 2 },
    ]);
    expect(res.removedUpvotes).toEqual([
      { awardId: award1.id, entryId: "e3", memberId: "m-1" },
    ]);
    expect(res.ballots).toEqual([
      { awardId: award2.id, entryId: "e1", memberId: "m-1", rank: 1 },
      { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 1 },
    ]);
    expect(res.upvotes).toEqual([
      { awardId: award2.id, entryId: "e3", memberId: "m-1" },
      { awardId: award1.id, entryId: "e3", memberId: "m-2" },
    ]);
  });

  it("preserves standalone Table Salt upvotes when includeUpvotes is false and removes them when true", () => {
    const ballots = [
      { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
    ];
    const upvotes = [
      { awardId: award1.id, entryId: "e2", memberId: "m-1" },
      { awardId: award1.id, entryId: "e3", memberId: "m-1" },
    ];

    const keepSalt = applyBallotWithdrawal(ballots, upvotes, {
      awardId: award1.id,
      memberId: "m-1",
      includeUpvotes: false,
    });
    expect(keepSalt.removedBallots).toHaveLength(1);
    expect(keepSalt.removedUpvotes).toHaveLength(0);
    expect(keepSalt.upvotes).toHaveLength(2);

    const dropSalt = applyBallotWithdrawal(ballots, upvotes, {
      awardId: award1.id,
      memberId: "m-1",
      includeUpvotes: true,
    });
    expect(dropSalt.removedBallots).toHaveLength(1);
    expect(dropSalt.removedUpvotes).toHaveLength(2);
    expect(dropSalt.upvotes).toHaveLength(0);
  });

  it("treats re-sealing after withdrawal as a fresh ballot and unseals podium again at 3 supporters", () => {
    const initialBallots = [
      { awardId: award1.id, entryId: "e1", memberId: "m-1", rank: 1 },
      { awardId: award1.id, entryId: "e1", memberId: "m-2", rank: 1 },
      { awardId: award1.id, entryId: "e1", memberId: "m-3", rank: 2 },
    ];

    const withdrawn = applyBallotWithdrawal(initialBallots, [], {
      awardId: award1.id,
      memberId: "m-1",
      includeUpvotes: false,
    });

    // Previous ballots for m-1 in award1 is now empty
    const m1PrevBallots = withdrawn.ballots.filter(
      (b) => b.awardId === award1.id && b.memberId === "m-1"
    );
    expect(m1PrevBallots).toEqual([]);

    const resealPlan = computeBallotTransition(m1PrevBallots, {
      "1": "e1",
      "2": "e2",
      "3": null,
    });
    expect(resealPlan.isAmendment).toBe(false);
    expect(resealPlan.isClear).toBe(false);
    expect(resealPlan.toInsert).toEqual([
      { rank: 1, entryId: "e1" },
      { rank: 2, entryId: "e2" },
    ]);

    const resealedBallots = [
      ...withdrawn.ballots,
      ...resealPlan.toInsert.map((item) => ({
        awardId: award1.id,
        entryId: item.entryId,
        memberId: "m-1",
        rank: item.rank,
      })),
    ];

    const finalStandings = computeAwardStandings(
      [e1, e2, e3],
      resealedBallots,
      [],
      award1.id,
      "m-1"
    );
    const { revealed } = partitionAwardStandings(finalStandings);
    expect(revealed.map((s) => s.entry.id)).toEqual(["e1"]);
    expect(revealed[0].voteCount).toBe(3);
    expect(revealed[0].isRevealed).toBe(true);
  });

  it("formats unseal/withdraw and unknown VoteEvent actions safely and dedupes multi-slot unseals", () => {
    expect(describeVoteEvent({ action: "unseal" })).toBe("🔓 withdrew a ballot");
    expect(describeVoteEvent({ action: "withdraw" })).toBe("🔓 withdrew a ballot");
    expect(describeVoteEvent({ action: "unknown_future_action" })).toBe(
      "updated their ballot"
    );

    const events: VoteEventDTO[] = [
      {
        id: "ev-1",
        memberId: "m-1",
        memberName: "Dave",
        memberColor: "#f2d675",
        awardTitle: award1.title,
        commanderName: "",
        action: "unseal",
        createdAt: "2026-12-17T12:00:01.000Z",
      },
      {
        id: "ev-2",
        memberId: "m-1",
        memberName: "Dave",
        memberColor: "#f2d675",
        awardTitle: award1.title,
        commanderName: "",
        action: "unseal",
        createdAt: "2026-12-17T12:00:01.200Z",
      },
      {
        id: "ev-3",
        memberId: "m-1",
        memberName: "Dave",
        memberColor: "#f2d675",
        awardTitle: award1.title,
        commanderName: "",
        action: "rank_1",
        createdAt: "2026-12-17T12:00:00.500Z",
      },
    ];

    const deduped = dedupeDispatchEvents(events);
    // The two unseal rows collapse into one, while keeping the distinct seal event visible
    expect(deduped.map((e) => e.id)).toEqual(["ev-1", "ev-3"]);
  });
});
