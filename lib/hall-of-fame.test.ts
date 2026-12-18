import { describe, expect, it } from "vitest";
import { aggregateBoardHallOfFame } from "./hall-of-fame";
import type { AwardStandingDTO, EntryDTO, MemberDTO, SeasonSnapshotDTO } from "./types";

function makeMember(id: string, name: string, color: string): MemberDTO {
  return {
    id,
    name,
    color,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeEntry(
  id: string,
  commanderName: string,
  deckName: string,
  owner: MemberDTO
): EntryDTO {
  return {
    id,
    scryfallId: `scry-${commanderName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
    commanderName,
    imageUrl: "https://cards.scryfall.io/grid/front/1/4/sample.webp",
    artCropUrl: "https://cards.scryfall.io/art/front/1/4/sample.webp",
    displayImageUrl: "https://cards.scryfall.io/display/front/1/4/sample.webp",
    setCode: "cmm",
    colors: ["U"],
    deckName,
    tagline: "Totally casual.",
    ownerId: owner.id,
    submittedById: owner.id,
    isDemo: false,
    createdAt: "2026-01-02T00:00:00.000Z",
    owner,
    submittedBy: owner,
    commentCount: 0,
  };
}

function makeStanding(entry: EntryDTO, totalScore: number, upvoteCount = 1): AwardStandingDTO {
  return {
    entry,
    owner: entry.owner,
    rank1Count: 2,
    rank2Count: 1,
    rank3Count: 0,
    podiumPoints: totalScore - upvoteCount,
    upvoteCount,
    voteCount: 3,
    isRevealed: true,
    totalScore,
    viewerRank: null,
    viewerUpvoted: false,
  };
}

function makeSnapshot(params: {
  seasonId: string;
  seasonNumber: number;
  seasonTitle: string;
  closedAt: string;
  awards: SeasonSnapshotDTO["awards"];
}): SeasonSnapshotDTO {
  return {
    version: 1,
    rulesVersion: 1,
    boardId: "board-1",
    boardSlug: "salt-pod",
    boardName: "Friday Night Salt Pod",
    seasonId: params.seasonId,
    seasonNumber: params.seasonNumber,
    seasonTitle: params.seasonTitle,
    closedAt: params.closedAt,
    revealThreshold: 3,
    totalMembers: 4,
    activeVoters: 4,
    totalEntries: 4,
    totalEnvelopesSealed: 8,
    overallStandings: [],
    overallSealedCount: 0,
    awards: params.awards,
  };
}

describe("aggregateBoardHallOfFame", () => {
  it("aggregates crowns, runner-ups, top-3 podiums, timeline no-winner honors, and repeat offenders strictly from CLOSED seasons", () => {
    const alex = makeMember("m-alex", "Alex", "#39ecff");
    const maya = makeMember("m-maya", "Maya", "#c0fc49");
    const kenji = makeMember("m-kenji", "Kenji", "#ff64ac");
    const sam = makeMember("m-sam", "Sam", "#fbbf24");

    // Season 1 entries
    const s1Urza = makeEntry("e-s1-urza", "Urza, Lord High Artificer", "Winter Orb Express", alex);
    const s1Tergrid = makeEntry("e-s1-tergrid", "Tergrid, God of Fright", "Our Deck, Comrade", maya);
    const s1Kinnan = makeEntry("e-s1-kinnan", "Kinnan, Bonder Prodigy", "Bracket 2 Promise", kenji);
    const s1Gishath = makeEntry("e-s1-gishath", "Gishath, Sun's Avatar", "Dino Stampede", sam);

    // Season 2 entries (same commanders, new seasonal Entry UUIDs)
    const s2Urza = makeEntry("e-s2-urza", "Urza, Lord High Artificer", "Winter Orb Express Mk II", alex);
    const s2Tergrid = makeEntry("e-s2-tergrid", "Tergrid, God of Fright", "Still Our Deck", maya);
    const s2Kinnan = makeEntry("e-s2-kinnan", "Kinnan, Bonder Prodigy", "Still Bracket 2", kenji);

    // Season 3 (OPEN — must NEVER be counted even if stray result/winner rows exist!)
    const s3Urza = makeEntry("e-s3-urza", "Urza, Lord High Artificer", "Live Unsealed Urza", alex);

    const s1Snapshot = makeSnapshot({
      seasonId: "s-1",
      seasonNumber: 1,
      seasonTitle: "Winter 2026",
      closedAt: "2026-02-01T12:00:00.000Z",
      awards: [
        {
          award: {
            id: "a-s1-1",
            title: "Saltmine Employee of the Month",
            citation: "Peak salt.",
            sortOrder: 1,
            templateKey: "saltmine",
            artKey: 1,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
          standings: [makeStanding(s1Urza, 12, 3), makeStanding(s1Tergrid, 9, 2), makeStanding(s1Gishath, 6, 1)],
          podium: [makeStanding(s1Urza, 12, 3), makeStanding(s1Tergrid, 9, 2), makeStanding(s1Gishath, 6, 1)],
          winner: makeStanding(s1Urza, 12, 3),
          sealedCount: 0,
          voterCount: 4,
          totalPoints: 27,
        },
        {
          award: {
            id: "a-s1-2",
            title: "The \"I Swear It's Bracket 2\" Deck",
            citation: "Power-level liar.",
            sortOrder: 2,
            templateKey: "bracket-2",
            artKey: 4,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
          standings: [makeStanding(s1Kinnan, 11, 2), makeStanding(s1Gishath, 7, 1)],
          podium: [makeStanding(s1Kinnan, 11, 2), makeStanding(s1Gishath, 7, 1)],
          winner: makeStanding(s1Kinnan, 11, 2),
          sealedCount: 0,
          voterCount: 4,
          totalPoints: 18,
        },
        {
          award: {
            id: "a-s1-3",
            title: "The Longest Turn Deck",
            citation: "Hold on one more trigger.",
            sortOrder: 3,
            templateKey: "longest-turn",
            artKey: 11,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
          standings: [],
          podium: [],
          winner: null,
          sealedCount: 2,
          voterCount: 2,
          totalPoints: 0,
        },
      ],
    });

    const s2Snapshot = makeSnapshot({
      seasonId: "s-2",
      seasonNumber: 2,
      seasonTitle: "March Mini-Season",
      closedAt: "2026-03-15T12:00:00.000Z",
      awards: [
        {
          award: {
            id: "a-s2-1",
            title: "Saltmine Employee of the Month",
            citation: "Peak salt again.",
            sortOrder: 1,
            templateKey: "saltmine",
            artKey: 1,
            createdAt: "2026-03-01T00:00:00.000Z",
          },
          standings: [makeStanding(s2Urza, 14, 4), makeStanding(s2Kinnan, 8, 1), makeStanding(s2Tergrid, 5, 1)],
          podium: [makeStanding(s2Urza, 14, 4), makeStanding(s2Kinnan, 8, 1), makeStanding(s2Tergrid, 5, 1)],
          winner: makeStanding(s2Urza, 14, 4),
          sealedCount: 0,
          voterCount: 4,
          totalPoints: 27,
        },
      ],
    });

    const s3OpenLeakedSnapshot = makeSnapshot({
      seasonId: "s-3",
      seasonNumber: 3,
      seasonTitle: "April Live Season",
      closedAt: "2026-04-01T00:00:00.000Z",
      awards: [
        {
          award: {
            id: "a-s3-1",
            title: "Saltmine Employee of the Month",
            citation: "Live",
            sortOrder: 1,
            templateKey: "saltmine",
            artKey: 1,
            createdAt: "2026-04-01T00:00:00.000Z",
          },
          standings: [makeStanding(s3Urza, 99, 10)],
          podium: [makeStanding(s3Urza, 99, 10)],
          winner: makeStanding(s3Urza, 99, 10),
          sealedCount: 0,
          voterCount: 4,
          totalPoints: 99,
        },
      ],
    });

    const result = aggregateBoardHallOfFame({
      seasons: [
        {
          id: "s-3",
          number: 3,
          title: "April Live Season",
          status: "OPEN",
          openedAt: new Date("2026-04-01T00:00:00Z"),
          closedAt: null,
        },
        {
          id: "s-2",
          number: 2,
          title: "March Mini-Season",
          status: "CLOSED",
          openedAt: new Date("2026-03-01T00:00:00Z"),
          closedAt: new Date("2026-03-15T12:00:00Z"),
        },
        {
          id: "s-1",
          number: 1,
          title: "Winter 2026",
          status: "CLOSED",
          openedAt: new Date("2026-01-01T00:00:00Z"),
          closedAt: new Date("2026-02-01T12:00:00Z"),
        },
      ],
      members: [alex, maya, kenji, sam],
      seasonMembers: [
        { seasonId: "s-1", memberId: alex.id, displayName: alex.name, color: alex.color },
        { seasonId: "s-1", memberId: maya.id, displayName: maya.name, color: maya.color },
        { seasonId: "s-1", memberId: kenji.id, displayName: kenji.name, color: kenji.color },
        { seasonId: "s-1", memberId: sam.id, displayName: sam.name, color: sam.color },
        { seasonId: "s-2", memberId: alex.id, displayName: alex.name, color: alex.color },
        { seasonId: "s-2", memberId: maya.id, displayName: maya.name, color: maya.color },
        { seasonId: "s-2", memberId: kenji.id, displayName: kenji.name, color: kenji.color },
        // OPEN season membership must NOT inflate seasonsPlayed
        { seasonId: "s-3", memberId: alex.id, displayName: alex.name, color: alex.color },
      ],
      awardWinners: [
        {
          id: "aw-1",
          seasonId: "s-1",
          awardId: "a-s1-1",
          entryId: s1Urza.id,
          ownerMemberId: alex.id,
          awardTitle: "Saltmine Employee of the Month",
          entryCommanderName: s1Urza.commanderName,
          deckName: s1Urza.deckName,
          totalScore: 12,
          templateKey: "saltmine",
        },
        {
          id: "aw-2",
          seasonId: "s-1",
          awardId: "a-s1-2",
          entryId: s1Kinnan.id,
          ownerMemberId: kenji.id,
          awardTitle: "The \"I Swear It's Bracket 2\" Deck",
          entryCommanderName: s1Kinnan.commanderName,
          deckName: s1Kinnan.deckName,
          totalScore: 11,
          templateKey: "bracket-2",
        },
        {
          id: "aw-3",
          seasonId: "s-2",
          awardId: "a-s2-1",
          entryId: s2Urza.id,
          ownerMemberId: alex.id,
          awardTitle: "Saltmine Employee of the Month",
          entryCommanderName: s2Urza.commanderName,
          deckName: s2Urza.deckName,
          totalScore: 14,
          templateKey: "saltmine",
        },
        // Stray OPEN-season winner row must be ignored completely!
        {
          id: "aw-open-leak",
          seasonId: "s-3",
          awardId: "a-s3-1",
          entryId: s3Urza.id,
          ownerMemberId: alex.id,
          awardTitle: "Saltmine Employee of the Month",
          entryCommanderName: s3Urza.commanderName,
          deckName: s3Urza.deckName,
          totalScore: 99,
          templateKey: "saltmine",
        },
      ],
      seasonResults: [
        { seasonId: "s-1", snapshotJson: s1Snapshot },
        { seasonId: "s-2", snapshotJson: s2Snapshot },
        { seasonId: "s-3", snapshotJson: s3OpenLeakedSnapshot },
      ],
    });

    // 1. Season Timeline: strictly closed seasons in chronological Season 1 -> Season 2 order
    expect(result.seasonTimeline.map((s) => s.number)).toEqual([1, 2]);
    expect(result.seasonTimeline[0].winnerCount).toBe(2);
    expect(result.seasonTimeline[0].noWinnerCount).toBe(1);
    expect(result.seasonTimeline[0].noWinnerAwards).toEqual([
      expect.objectContaining({
        awardId: "a-s1-3",
        awardTitle: "The Longest Turn Deck",
        templateKey: "longest-turn",
      }),
    ]);
    expect(result.seasonTimeline[1].winnerCount).toBe(1);
    expect(result.seasonTimeline[1].noWinnerCount).toBe(0);

    // 2. Most Crowned Pilots: Alex (2 crowns, 0 runner-ups, 2 seasons — NOT 3!),
    //    Kenji (1 crown, 1 runner-up, 2 podiums), Maya (0 crowns, 1 runner-up, 1 third, 2 podiums),
    //    Sam (0 crowns, 1 runner-up, 1 third, 2 podiums — shares rank #3 with Maya!)
    expect(result.crownLeaderboard).toEqual([
      expect.objectContaining({
        rank: 1,
        memberId: alex.id,
        crowns: 2,
        runnerUps: 0,
        thirdPlaces: 0,
        podiums: 2,
        seasonsPlayed: 2,
      }),
      expect.objectContaining({
        rank: 2,
        memberId: kenji.id,
        crowns: 1,
        runnerUps: 1,
        thirdPlaces: 0,
        podiums: 2,
        seasonsPlayed: 2,
      }),
      expect.objectContaining({
        rank: 3,
        memberId: maya.id,
        crowns: 0,
        runnerUps: 1,
        thirdPlaces: 1,
        podiums: 2,
        seasonsPlayed: 2,
      }),
      expect.objectContaining({
        rank: 3, // Tied with Maya on (0 crowns, 2 podiums, 1 runner-up)
        memberId: sam.id,
        crowns: 0,
        runnerUps: 1,
        thirdPlaces: 1,
        podiums: 2,
        seasonsPlayed: 1,
      }),
    ]);

    // 3. Repeat Offenders:
    //    - Urza (Alex): won `saltmine` in S1 & S2 -> same_template_wins!
    //    - Kinnan (Kenji): 1st in S1 & 2nd in S2 -> multi_season_podium!
    //    - Tergrid (Maya): 2nd in S1 & 3rd in S2 -> multi_season_podium!
    //    - Gishath (Sam): podiumed twice in S1 only -> NOT a multi-season repeat offender!
    expect(result.repeatOffenders.map((r) => r.commanderName)).toEqual([
      "Urza, Lord High Artificer",
      "Kinnan, Bonder Prodigy",
      "Tergrid, God of Fright",
    ]);

    const urzaOffender = result.repeatOffenders[0];
    expect(urzaOffender.reason).toBe("same_template_wins");
    expect(urzaOffender.crownCount).toBe(2);
    expect(urzaOffender.seasonsCount).toBe(2);
    expect(urzaOffender.repeatTemplateWins).toEqual([
      {
        templateKey: "saltmine",
        awardTitle: "Saltmine Employee of the Month",
        count: 2,
        seasonNumbers: [1, 2],
      },
    ]);

    const kinnanOffender = result.repeatOffenders[1];
    expect(kinnanOffender.reason).toBe("multi_season_podium");
    expect(kinnanOffender.seasonsCount).toBe(2);
    expect(kinnanOffender.podiumCount).toBe(2);
    expect(kinnanOffender.repeatTemplateWins).toEqual([]);
  });
});
