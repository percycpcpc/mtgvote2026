import { describe, expect, it } from "vitest";
import {
  EMPTY_BALLOT,
  applySaltSelection,
  compactBallotRanks,
  filledCount,
  formatShortAwardIdentifier,
  getNextAward,
  hasDistinctCommander,
  moveBallotSlot,
  removeBallotSlot,
  swapBallotSlots,
  toggleRankPick,
} from "./voting-helpers";

describe("toggleRankPick", () => {
  it("assigns 1ST, 2ND, 3RD sequentially on one-click taps", () => {
    const r1 = toggleRankPick(EMPTY_BALLOT, [], "e1", "Azusa");
    expect(r1.ranks).toEqual({ "1": "e1", "2": null, "3": null });
    expect(r1.assignedRank).toBe(1);
    expect(r1.blocked).toBe(false);

    const r2 = toggleRankPick(r1.ranks, [], "e2", "Jodah");
    expect(r2.ranks).toEqual({ "1": "e1", "2": "e2", "3": null });
    expect(r2.assignedRank).toBe(2);

    const r3 = toggleRankPick(r2.ranks, [], "e3", "Riku");
    expect(r3.ranks).toEqual({ "1": "e1", "2": "e2", "3": "e3" });
    expect(r3.assignedRank).toBe(3);
  });

  it("blocks a 4th pick with a clear message and never silently replaces an existing pick", () => {
    const full = { "1": "e1", "2": "e2", "3": "e3" };
    const r4 = toggleRankPick(full, ["e4"], "e4", "Prosper");
    expect(r4.blocked).toBe(true);
    expect(r4.changed).toBe(false);
    expect(r4.ranks).toEqual(full);
    expect(r4.saltedIds).toEqual(["e4"]);
    expect(r4.feedback).toBe("Remove a pick to make room.");
  });

  it("removes a tapped pick and compacts remaining picks upward", () => {
    const full = { "1": "e1", "2": "e2", "3": "e3" };
    const afterRemoveFirst = toggleRankPick(full, [], "e1", "Azusa");
    expect(afterRemoveFirst.changed).toBe(true);
    expect(afterRemoveFirst.ranks).toEqual({ "1": "e2", "2": "e3", "3": null });
    expect(filledCount(afterRemoveFirst.ranks)).toBe(2);
  });

  it("resolves Salt -> Rank conflict visibly by removing Table Salt when promoted to Top 3", () => {
    const res = toggleRankPick(
      { "1": "e1", "2": null, "3": null },
      ["e2", "e5"],
      "e2",
      "Jodah, Archmage Eternal"
    );
    expect(res.changed).toBe(true);
    expect(res.removedSalt).toBe(true);
    expect(res.assignedRank).toBe(2);
    expect(res.ranks).toEqual({ "1": "e1", "2": "e2", "3": null });
    expect(res.saltedIds).toEqual(["e5"]);
    expect(res.feedback).toBe(
      "Removed Table Salt from Jodah, Archmage Eternal so it can take a podium spot."
    );
  });
});

describe("applySaltSelection", () => {
  it("resolves Rank -> Salt conflict visibly by removing the deck from Top 3", () => {
    const res = applySaltSelection(
      { "1": "e1", "2": "e2", "3": "e3" },
      [],
      "e2",
      "Jodah",
      "toggle"
    );
    expect(res.removedFromRank).toBe(true);
    expect(res.ranks).toEqual({ "1": "e1", "2": "e3", "3": null });
    expect(res.saltedIds).toEqual(["e2"]);
    expect(res.addedEntryId).toBe("e2");
    expect(res.feedback).toBe(
      "Removed Jodah from your Top 3 so it can receive Table Salt (+1)."
    );
  });

  it("replaces single salt selection via dropdown and clears on None", () => {
    const first = applySaltSelection(EMPTY_BALLOT, [], "e4", "Prosper", "dropdown");
    expect(first.saltedIds).toEqual(["e4"]);
    expect(first.addedEntryId).toBe("e4");
    expect(first.removedEntryIds).toEqual([]);

    const switched = applySaltSelection(
      EMPTY_BALLOT,
      first.saltedIds,
      "e5",
      "Bello",
      "dropdown"
    );
    expect(switched.saltedIds).toEqual(["e5"]);
    expect(switched.addedEntryId).toBe("e5");
    expect(switched.removedEntryIds).toEqual(["e4"]);

    const cleared = applySaltSelection(
      EMPTY_BALLOT,
      switched.saltedIds,
      null,
      "",
      "dropdown"
    );
    expect(cleared.saltedIds).toEqual([]);
    expect(cleared.removedEntryIds).toEqual(["e5"]);
  });

  it("supports toggling multiple Table Salt entries independently", () => {
    const a = applySaltSelection(EMPTY_BALLOT, [], "e4", "Prosper", "toggle");
    const b = applySaltSelection(EMPTY_BALLOT, a.saltedIds, "e5", "Bello", "toggle");
    expect(b.saltedIds).toEqual(["e4", "e5"]);

    const removeA = applySaltSelection(EMPTY_BALLOT, b.saltedIds, "e4", "Prosper", "toggle");
    expect(removeA.saltedIds).toEqual(["e5"]);
    expect(removeA.removedEntryIds).toEqual(["e4"]);
  });
});

describe("reorder & remove helpers", () => {
  it("moves slots up and down and removes cleanly", () => {
    const start = compactBallotRanks(["e1", "e2", "e3"]);
    const movedUp = moveBallotSlot(start, "3", "up");
    expect(movedUp).toEqual({ "1": "e1", "2": "e3", "3": "e2" });

    const movedDown = moveBallotSlot(movedUp, "1", "down");
    expect(movedDown).toEqual({ "1": "e3", "2": "e1", "3": "e2" });

    // Out-of-bounds move is a no-op
    expect(moveBallotSlot(movedDown, "1", "up")).toEqual(movedDown);
    expect(moveBallotSlot(movedDown, "3", "down")).toEqual(movedDown);

    const swapped = swapBallotSlots(movedDown, "1", "3");
    expect(swapped).toEqual({ "1": "e2", "2": "e1", "3": "e3" });

    const removed = removeBallotSlot(swapped, "2");
    expect(removed).toEqual({ "1": "e2", "2": "e3", "3": null });
  });
});

describe("display formatting helpers", () => {
  it("detects when deckName differs from commanderName", () => {
    expect(hasDistinctCommander("Moonmoon's Moonmoon Deck", "Tovolar, Dire Overlord")).toBe(true);
    expect(hasDistinctCommander("Azusa, Lost but Seeking", "Azusa, Lost but Seeking")).toBe(false);
    expect(hasDistinctCommander("", "Azusa, Lost but Seeking")).toBe(false);
  });

  it("formats compact mobile top-bar identifiers cleanly", () => {
    expect(formatShortAwardIdentifier(4, 'The "I Swear It\'s Bracket 2" Deck')).toBe(
      "04 / Bracket 2"
    );
    expect(formatShortAwardIdentifier(1, "The Saltmine Deck")).toBe("01 / Saltmine");
    expect(formatShortAwardIdentifier(2, 'The "Wait, That\'s Legal?" Deck')).toBe(
      "02 / That's Legal?"
    );
    expect(formatShortAwardIdentifier(3, 'The "Oops, All Removal" Deck')).toBe(
      "03 / All Removal"
    );
    expect(formatShortAwardIdentifier(11, "The Longest Turn Deck")).toBe(
      "11 / Longest Turn"
    );
  });
});

describe("getNextAward", () => {
  const sampleAwards = [
    { id: "a1", title: "The Saltmine Deck", sortOrder: 1 },
    { id: "a2", title: 'The "Wait, That\'s Legal?" Deck', sortOrder: 2 },
    { id: "a3", title: 'The "Oops, All Removal" Deck', sortOrder: 3 },
    { id: "a4", title: 'The "I Swear It\'s Bracket 2" Deck', sortOrder: 4 },
    { id: "a5", title: 'The "21 Damage From Nowhere" Deck', sortOrder: 5 },
  ];

  it("returns the second award when currently on the first award", () => {
    const result = getNextAward(sampleAwards, "a1");
    expect(result).toEqual({
      award: sampleAwards[1],
      index: 2,
      total: 5,
    });
  });

  it("returns the following award for a middle award", () => {
    const result = getNextAward(sampleAwards, "a3");
    expect(result).toEqual({
      award: sampleAwards[3],
      index: 4,
      total: 5,
    });
  });

  it("returns null on the last award instead of wrapping to the first", () => {
    expect(getNextAward(sampleAwards, "a5")).toBeNull();
  });

  it("returns null for an unknown award ID or empty award list", () => {
    expect(getNextAward(sampleAwards, "missing-id")).toBeNull();
    expect(getNextAward(sampleAwards, "")).toBeNull();
    expect(getNextAward([], "a1")).toBeNull();
  });

  it("sorts unsorted input by sortOrder ascending without mutating the input array", () => {
    const unsorted = [
      sampleAwards[4],
      sampleAwards[1],
      sampleAwards[3],
      sampleAwards[0],
      sampleAwards[2],
    ];
    const snapshot = [...unsorted];

    const fromFourth = getNextAward(unsorted, "a4");
    expect(fromFourth).toEqual({
      award: sampleAwards[4],
      index: 5,
      total: 5,
    });
    expect(getNextAward(unsorted, "a5")).toBeNull();
    expect(unsorted).toEqual(snapshot);
  });
});
