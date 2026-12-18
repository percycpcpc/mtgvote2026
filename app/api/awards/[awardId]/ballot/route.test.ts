import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { computeAwardStandings, partitionAwardStandings } from "@/lib/scoring";
import { AWARD_REVEAL_THRESHOLD } from "@/lib/constants";
import type { AwardResultsResponse, BallotRanks, EntryDTO } from "@/lib/types";

interface MockAward {
  id: string;
  title: string;
  citation: string;
  sortOrder: number;
  createdAt: Date;
}

interface MockMember {
  id: string;
  name: string;
  color: string;
  createdAt: Date;
}

interface MockEntry {
  id: string;
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  setCode: string;
  colors: string[];
  deckName: string;
  tagline: string;
  ownerId: string;
  submittedById: string;
  isDemo: boolean;
  createdAt: Date;
}

interface MockBallot {
  awardId: string;
  entryId: string;
  memberId: string;
  rank: number;
}

interface MockUpvote {
  awardId: string;
  entryId: string;
  memberId: string;
}

interface MockVoteEvent {
  memberId: string | null;
  memberName: string;
  memberColor: string;
  awardTitle: string;
  commanderName: string;
  action: string;
}

const AWARD_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const AWARD_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VOTER_1 = "11111111-1111-4111-8111-111111111111";
const VOTER_2 = "22222222-2222-4222-8222-222222222222";
const VOTER_3 = "33333333-3333-4333-8333-333333333333";
const ENTRY_1 = "e1111111-1111-4111-8111-111111111111";
const ENTRY_2 = "e2222222-2222-4222-8222-222222222222";
const ENTRY_3 = "e3333333-3333-4333-8333-333333333333";

const state = {
  awards: [] as MockAward[],
  members: [] as MockMember[],
  entries: [] as MockEntry[],
  ballots: [] as MockBallot[],
  upvotes: [] as MockUpvote[],
  events: [] as MockVoteEvent[],
};

function resetState() {
  state.awards = [
    {
      id: AWARD_1,
      title: "Saltmine Employee of the Month",
      citation: "The deck nobody wants to sit next to ever again.",
      sortOrder: 1,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    },
    {
      id: AWARD_2,
      title: "The Christmas Tree",
      citation: "Blingiest deck.",
      sortOrder: 2,
      createdAt: new Date("2026-12-01T00:01:00.000Z"),
    },
  ];
  state.members = [
    { id: VOTER_1, name: "Percy", color: "#f2d675", createdAt: new Date("2026-12-01T00:00:00.000Z") },
    { id: VOTER_2, name: "Dave", color: "#e11d48", createdAt: new Date("2026-12-01T00:01:00.000Z") },
    { id: VOTER_3, name: "Sarah", color: "#34d399", createdAt: new Date("2026-12-01T00:02:00.000Z") },
  ];
  state.entries = [
    {
      id: ENTRY_1,
      scryfallId: "scry-1",
      commanderName: "Tergrid, God of Fright",
      imageUrl: "https://example.com/1.jpg",
      artCropUrl: "https://example.com/1-art.jpg",
      setCode: "khm",
      colors: ["B"],
      deckName: "Discard Nightmares",
      tagline: "No hand for you.",
      ownerId: VOTER_2,
      submittedById: VOTER_2,
      isDemo: false,
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
    },
    {
      id: ENTRY_2,
      scryfallId: "scry-2",
      commanderName: "Grand Arbiter Augustin IV",
      imageUrl: "https://example.com/2.jpg",
      artCropUrl: "https://example.com/2-art.jpg",
      setCode: "dis",
      colors: ["W", "U"],
      deckName: "IRS Tax Audit",
      tagline: "Pay the one.",
      ownerId: VOTER_3,
      submittedById: VOTER_3,
      isDemo: false,
      createdAt: new Date("2026-12-01T11:00:00.000Z"),
    },
    {
      id: ENTRY_3,
      scryfallId: "scry-3",
      commanderName: "Urza, Lord High Artificer",
      imageUrl: "https://example.com/3.jpg",
      artCropUrl: "https://example.com/3-art.jpg",
      setCode: "mh1",
      colors: ["U"],
      deckName: "",
      tagline: "Winter Orb at home.",
      ownerId: VOTER_1,
      submittedById: VOTER_1,
      isDemo: false,
      createdAt: new Date("2026-12-01T12:00:00.000Z"),
    },
  ];
  state.ballots = [
    // 3 distinct voters support ENTRY_1 in AWARD_1 -> revealed!
    { awardId: AWARD_1, entryId: ENTRY_1, memberId: VOTER_1, rank: 1 },
    { awardId: AWARD_1, entryId: ENTRY_2, memberId: VOTER_1, rank: 2 },
    { awardId: AWARD_1, entryId: ENTRY_1, memberId: VOTER_2, rank: 1 },
    { awardId: AWARD_1, entryId: ENTRY_1, memberId: VOTER_3, rank: 2 },
    // VOTER_1 also has a ballot in AWARD_2 which must stay untouched
    { awardId: AWARD_2, entryId: ENTRY_2, memberId: VOTER_1, rank: 1 },
  ];
  state.upvotes = [
    // VOTER_1 has a standalone Table Salt upvote on ENTRY_3 in AWARD_1
    { awardId: AWARD_1, entryId: ENTRY_3, memberId: VOTER_1 },
    // VOTER_2 also upvoted ENTRY_3 in AWARD_1 (must never be touched when VOTER_1 withdraws)
    { awardId: AWARD_1, entryId: ENTRY_3, memberId: VOTER_2 },
  ];
  state.events = [];
}

function buildAwardResults(awardId: string, viewerId?: string | null): AwardResultsResponse | null {
  const award = state.awards.find((a) => a.id === awardId);
  if (!award) return null;

  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const entries: EntryDTO[] = state.entries.map((e) => {
    const owner = memberMap.get(e.ownerId)!;
    const sub = memberMap.get(e.submittedById)!;
    return {
      ...e,
      createdAt: e.createdAt.toISOString(),
      owner: { ...owner, createdAt: owner.createdAt.toISOString() },
      submittedBy: { ...sub, createdAt: sub.createdAt.toISOString() },
      commentCount: 0,
    };
  });

  const awardBallots = state.ballots.filter((b) => b.awardId === awardId);
  const awardUpvotes = state.upvotes.filter((u) => u.awardId === awardId);
  const allStandings = computeAwardStandings(
    entries,
    awardBallots,
    awardUpvotes,
    awardId,
    viewerId
  );
  const { revealed, sealedCount } = partitionAwardStandings(allStandings);

  const viewerBallot: BallotRanks = { "1": null, "2": null, "3": null };
  const viewerUpvotedEntryIds: string[] = [];
  if (viewerId) {
    for (const b of awardBallots) {
      if (b.memberId === viewerId && (b.rank === 1 || b.rank === 2 || b.rank === 3)) {
        viewerBallot[String(b.rank) as "1" | "2" | "3"] = b.entryId;
      }
    }
    for (const u of awardUpvotes) {
      if (u.memberId === viewerId) viewerUpvotedEntryIds.push(u.entryId);
    }
  }

  return {
    award: { ...award, createdAt: award.createdAt.toISOString() },
    awardIndex: 1,
    totalAwards: state.awards.length,
    prevAwardId: AWARD_2,
    nextAwardId: AWARD_2,
    entries,
    standings: revealed,
    sealedCount,
    revealThreshold: AWARD_REVEAL_THRESHOLD,
    recentEvents: [],
    viewerBallot,
    viewerUpvotedEntryIds,
  };
}

const txMock = {
  award: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      state.awards.find((a) => a.id === where.id) ?? null
    ),
  },
  member: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      state.members.find((m) => m.id === where.id) ?? null
    ),
  },
  entry: {
    findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
      state.entries.filter((e) => where.id.in.includes(e.id))
    ),
  },
  ballot: {
    findMany: vi.fn(async ({ where }: { where: { awardId: string; memberId: string } }) =>
      state.ballots.filter(
        (b) => b.awardId === where.awardId && b.memberId === where.memberId
      )
    ),
    deleteMany: vi.fn(async ({ where }: { where: { awardId: string; memberId: string } }) => {
      const before = state.ballots.length;
      state.ballots = state.ballots.filter(
        (b) => !(b.awardId === where.awardId && b.memberId === where.memberId)
      );
      return { count: before - state.ballots.length };
    }),
    createMany: vi.fn(async ({ data }: { data: MockBallot[] }) => {
      state.ballots.push(...data);
      return { count: data.length };
    }),
  },
  upvote: {
    findMany: vi.fn(async ({ where }: { where: { awardId: string; memberId: string } }) =>
      state.upvotes.filter(
        (u) => u.awardId === where.awardId && u.memberId === where.memberId
      )
    ),
    deleteMany: vi.fn(
      async ({
        where,
      }: {
        where: { awardId: string; memberId: string; entryId?: { in: string[] } };
      }) => {
        const before = state.upvotes.length;
        state.upvotes = state.upvotes.filter((u) => {
          const matchesActorAward =
            u.awardId === where.awardId && u.memberId === where.memberId;
          if (!matchesActorAward) return true;
          if (where.entryId?.in) {
            return !where.entryId.in.includes(u.entryId);
          }
          return false;
        });
        return { count: before - state.upvotes.length };
      }
    ),
  },
  voteEvent: {
    createMany: vi.fn(async ({ data }: { data: MockVoteEvent[] }) => {
      state.events.push(...data);
      return { count: data.length };
    }),
  },
};

const sessionState = {
  memberId: VOTER_1 as string | null,
};

vi.mock("@/lib/player-auth", () => ({
  getPlayerSession: vi.fn(async () => sessionState.memberId),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
  },
}));

vi.mock("@/lib/queries", () => ({
  getAwardResultsData: vi.fn(async (awardId: string, viewerId?: string | null) =>
    buildAwardResults(awardId, viewerId)
  ),
}));

import { DELETE, PUT } from "./route";

describe("DELETE & PUT /api/awards/[awardId]/ballot", () => {
  beforeEach(() => {
    resetState();
    sessionState.memberId = VOTER_1;
    vi.clearAllMocks();
  });

  it("withdraws voter's Top 3, re-seals podium when dropping from 3 to 2 supporters, preserves standalone upvotes when includeUpvotes is false, and logs real commander names", async () => {
    const req = new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: VOTER_1, includeUpvotes: false }),
    });

    const res = await DELETE(req, { params: Promise.resolve({ awardId: AWARD_1 }) });
    expect(res.status).toBe(200);

    const json = (await res.json()) as AwardResultsResponse & {
      unsealed: boolean;
      removedBallots: number;
      removedUpvotes: number;
    };

    expect(json.unsealed).toBe(true);
    expect(json.removedBallots).toBe(2);
    expect(json.removedUpvotes).toBe(0);
    expect(json.viewerBallot).toEqual({ "1": null, "2": null, "3": null });
    // Standalone upvote preserved
    expect(json.viewerUpvotedEntryIds).toEqual([ENTRY_3]);

    // ENTRY_1 dropped from 3 supporters to 2 -> podium re-sealed!
    expect(json.standings).toEqual([]);
    expect(json.sealedCount).toBeGreaterThanOrEqual(1);

    // Other voters' ballots and VOTER_1's AWARD_2 ballot remain untouched
    expect(state.ballots).toEqual([
      { awardId: AWARD_1, entryId: ENTRY_1, memberId: VOTER_2, rank: 1 },
      { awardId: AWARD_1, entryId: ENTRY_1, memberId: VOTER_3, rank: 2 },
      { awardId: AWARD_2, entryId: ENTRY_2, memberId: VOTER_1, rank: 1 },
    ]);

    // VoteEvents logged with real deck/commander names
    expect(state.events).toEqual([
      expect.objectContaining({
        memberId: VOTER_1,
        awardTitle: "Saltmine Employee of the Month",
        commanderName: "Discard Nightmares",
        action: "unseal",
      }),
      expect.objectContaining({
        memberId: VOTER_1,
        awardTitle: "Saltmine Employee of the Month",
        commanderName: "IRS Tax Audit",
        action: "unseal",
      }),
    ]);
  });

  it("also removes standalone Table Salt upvotes when includeUpvotes is true without touching other voters", async () => {
    const req = new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: VOTER_1, includeUpvotes: true }),
    });

    const res = await DELETE(req, { params: Promise.resolve({ awardId: AWARD_1 }) });
    expect(res.status).toBe(200);

    const json = (await res.json()) as AwardResultsResponse & {
      unsealed: boolean;
      removedBallots: number;
      removedUpvotes: number;
    };

    expect(json.unsealed).toBe(true);
    expect(json.removedBallots).toBe(2);
    expect(json.removedUpvotes).toBe(1);
    expect(json.viewerUpvotedEntryIds).toEqual([]);

    // VOTER_2's upvote must remain untouched
    expect(state.upvotes).toEqual([
      { awardId: AWARD_1, entryId: ENTRY_3, memberId: VOTER_2 },
    ]);

    expect(state.events).toContainEqual(
      expect.objectContaining({
        memberId: VOTER_1,
        commanderName: "Urza, Lord High Artificer",
        action: "remove_upvote",
      })
    );
  });

  it("is idempotent when withdrawing with no saved ballots or upvotes", async () => {
    // First withdrawal clears VOTER_1's ballots + upvote
    await DELETE(
      new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: VOTER_1, includeUpvotes: true }),
      }),
      { params: Promise.resolve({ awardId: AWARD_1 }) }
    );
    state.events = [];

    // Second withdrawal succeeds with zeros and logs zero events
    const res = await DELETE(
      new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: VOTER_1, includeUpvotes: true }),
      }),
      { params: Promise.resolve({ awardId: AWARD_1 }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.unsealed).toBe(true);
    expect(json.removedBallots).toBe(0);
    expect(json.removedUpvotes).toBe(0);
    expect(state.events).toEqual([]);
  });

  it("counts re-sealing after withdrawal as a fresh ballot and restores revealed standings", async () => {
    // Withdraw VOTER_1
    await DELETE(
      new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: VOTER_1 }),
      }),
      { params: Promise.resolve({ awardId: AWARD_1 }) }
    );

    // Re-seal VOTER_1 via PUT
    const putReq = new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: VOTER_1,
        ranks: { "1": ENTRY_1, "2": null, "3": null },
      }),
    });

    const putRes = await PUT(putReq, { params: Promise.resolve({ awardId: AWARD_1 }) });
    expect(putRes.status).toBe(200);
    const json = (await putRes.json()) as AwardResultsResponse & {
      isAmendment: boolean;
      isClear: boolean;
    };

    expect(json.isAmendment).toBe(false);
    expect(json.isClear).toBe(false);
    expect(json.viewerBallot).toEqual({ "1": ENTRY_1, "2": null, "3": null });
    expect(json.standings.map((s) => s.entry.id)).toEqual([ENTRY_1]);
    expect(json.standings[0].isRevealed).toBe(true);
  });

  it("validates request body and returns 400 / 404 appropriately", async () => {
    const badReq = new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: "not-a-uuid" }),
    });
    const badRes = await DELETE(badReq, { params: Promise.resolve({ awardId: AWARD_1 }) });
    expect(badRes.status).toBe(400);

    const missingAwardRes = await DELETE(
      new NextRequest("http://localhost/api/awards/missing/ballot", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: VOTER_1 }),
      }),
      { params: Promise.resolve({ awardId: "missing" }) }
    );
    expect(missingAwardRes.status).toBe(404);
  });

  it("rejects unauthenticated requests with 401 and spoofed actorId mismatches with 403", async () => {
    // Missing player session cookie -> 401
    sessionState.memberId = null;
    const unauthRes = await PUT(
      new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorId: VOTER_1,
          ranks: { "1": ENTRY_1, "2": null, "3": null },
        }),
      }),
      { params: Promise.resolve({ awardId: AWARD_1 }) }
    );
    expect(unauthRes.status).toBe(401);

    // Session belongs to VOTER_1, but client spoofs actorId = VOTER_2 -> 403
    sessionState.memberId = VOTER_1;
    const spoofRes = await PUT(
      new NextRequest(`http://localhost/api/awards/${AWARD_1}/ballot`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorId: VOTER_2,
          ranks: { "1": ENTRY_1, "2": null, "3": null },
        }),
      }),
      { params: Promise.resolve({ awardId: AWARD_1 }) }
    );
    expect(spoofRes.status).toBe(403);
    const spoofJson = await spoofRes.json();
    expect(spoofJson.error).toBe("FORBIDDEN_ACTOR_MISMATCH");
  });
});
