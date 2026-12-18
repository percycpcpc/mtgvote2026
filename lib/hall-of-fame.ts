import type { AwardStandingDTO, SeasonSnapshotDTO } from "./types";

export interface HallPilotWinDTO {
  seasonNumber: number;
  seasonTitle: string;
  awardId: string | null;
  awardTitle: string;
  commanderName: string;
  deckName: string;
  totalScore: number;
  templateKey: string | null;
}

export interface HallCrownLeaderDTO {
  rank: number;
  memberId: string;
  name: string;
  color: string;
  crowns: number;
  runnerUps: number;
  thirdPlaces: number;
  podiums: number;
  seasonsPlayed: number;
  wins: HallPilotWinDTO[];
}

export interface HallSeasonWinnerDTO {
  id: string;
  awardId: string | null;
  sortOrder: number;
  artKey: number | null;
  awardTitle: string;
  commanderName: string;
  deckName: string;
  artCropUrl: string | null;
  totalScore: number;
  upvoteCount: number | null;
  templateKey: string | null;
  ownerMemberId: string | null;
  ownerName: string;
  ownerColor: string;
}

export interface HallNoWinnerAwardDTO {
  awardId: string | null;
  sortOrder: number;
  artKey: number | null;
  awardTitle: string;
  templateKey: string | null;
  voterCount: number;
  sealedCount: number;
}

export interface HallSeasonTimelineItemDTO {
  id: string;
  number: number;
  title: string;
  closedAt: string | null;
  totalAwards: number;
  winnerCount: number;
  noWinnerCount: number;
  activeVoters: number | null;
  totalEntries: number | null;
  winners: HallSeasonWinnerDTO[];
  noWinnerAwards: HallNoWinnerAwardDTO[];
}

export interface HallRepeatTemplateWinDTO {
  templateKey: string;
  awardTitle: string;
  count: number;
  seasonNumbers: number[];
}

export interface HallRepeatOffenderAppearanceDTO {
  seasonNumber: number;
  seasonTitle: string;
  awardId: string | null;
  awardTitle: string;
  templateKey: string | null;
  place: 1 | 2 | 3;
  totalScore: number;
}

export interface HallRepeatOffenderDTO {
  key: string;
  commanderName: string;
  deckName: string;
  artCropUrl: string | null;
  ownerMemberId: string | null;
  ownerName: string;
  ownerColor: string;
  seasonsCount: number;
  crownCount: number;
  podiumCount: number;
  reason: "same_template_wins" | "multi_season_podium";
  repeatTemplateWins: HallRepeatTemplateWinDTO[];
  appearances: HallRepeatOffenderAppearanceDTO[];
}

export interface HallAggregationInput {
  seasons: Array<{
    id: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    closedAt: Date | null;
  }>;
  members: Array<{
    id: string;
    name: string;
    color: string;
    retiredAt?: Date | null;
  }>;
  seasonMembers: Array<{
    seasonId: string;
    memberId: string;
    displayName: string;
    color: string;
  }>;
  awardWinners: Array<{
    id: string;
    seasonId: string;
    awardId: string | null;
    entryId: string | null;
    ownerMemberId: string | null;
    awardTitle: string;
    entryCommanderName: string;
    deckName: string;
    totalScore: number;
    templateKey: string | null;
  }>;
  seasonResults: Array<{
    seasonId: string;
    snapshotJson: unknown;
  }>;
}

export interface HallAggregationResult {
  crownLeaderboard: HallCrownLeaderDTO[];
  seasonTimeline: HallSeasonTimelineItemDTO[];
  closedSeasons: HallSeasonTimelineItemDTO[];
  repeatOffenders: HallRepeatOffenderDTO[];
}

function normalizeTextKey(value: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function parseSnapshot(raw: unknown): SeasonSnapshotDTO | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<SeasonSnapshotDTO>;
  if (!Array.isArray(candidate.awards)) return null;
  return candidate as SeasonSnapshotDTO;
}

function awardDedupKey(awardId: string | null | undefined, awardTitle: string): string {
  return awardId ? `id:${awardId}` : `title:${normalizeTextKey(awardTitle)}`;
}

interface PilotAccumulator {
  memberId: string;
  name: string;
  color: string;
  crowns: number;
  runnerUps: number;
  thirdPlaces: number;
  podiumSeasons: Set<string>;
  wins: HallPilotWinDTO[];
}

interface DeckOffenderAccumulator {
  key: string;
  commanderName: string;
  deckName: string;
  artCropUrl: string | null;
  ownerMemberId: string | null;
  ownerName: string;
  ownerColor: string;
  distinctSeasons: Set<number>;
  crownCount: number;
  podiumCount: number;
  templateWins: Map<
    string,
    { templateKey: string; awardTitle: string; seasonNumbers: Set<number> }
  >;
  appearances: HallRepeatOffenderAppearanceDTO[];
}

/**
 * Pure cross-season Hall of Fame aggregator.
 * Strictly reads ONLY `CLOSED` seasons (from `SeasonResult.snapshotJson` + `AwardWinner`)
 * so live/unsealed votes from `OPEN` or `DRAFT` seasons can never leak into archive stats.
 */
export function aggregateBoardHallOfFame(
  input: HallAggregationInput
): HallAggregationResult {
  const closedSeasonList = input.seasons
    .filter((s) => s.status === "CLOSED")
    .sort((a, b) => a.number - b.number);

  const closedSeasonIds = new Set(closedSeasonList.map((s) => s.id));
  const memberById = new Map(input.members.map((m) => [m.id, m]));

  // Map (seasonId, memberId) -> frozen displayName/color from SeasonMember
  const seasonMemberLookup = new Map<string, { displayName: string; color: string }>();
  const closedSeasonsPlayedByMember = new Map<string, Set<string>>();

  for (const sm of input.seasonMembers) {
    if (!closedSeasonIds.has(sm.seasonId)) continue;
    seasonMemberLookup.set(`${sm.seasonId}:${sm.memberId}`, {
      displayName: sm.displayName,
      color: sm.color,
    });
    const set = closedSeasonsPlayedByMember.get(sm.memberId) ?? new Set<string>();
    set.add(sm.seasonId);
    closedSeasonsPlayedByMember.set(sm.memberId, set);
  }

  const snapshotBySeasonId = new Map<string, SeasonSnapshotDTO>();
  for (const sr of input.seasonResults) {
    if (!closedSeasonIds.has(sr.seasonId)) continue;
    const parsed = parseSnapshot(sr.snapshotJson);
    if (parsed) {
      snapshotBySeasonId.set(sr.seasonId, parsed);
    }
  }

  const winnersBySeasonId = new Map<string, HallAggregationInput["awardWinners"]>();
  for (const w of input.awardWinners) {
    if (!closedSeasonIds.has(w.seasonId)) continue;
    const list = winnersBySeasonId.get(w.seasonId) ?? [];
    list.push(w);
    winnersBySeasonId.set(w.seasonId, list);
  }

  const pilotAcc = new Map<string, PilotAccumulator>();
  const offenderAcc = new Map<string, DeckOffenderAccumulator>();

  function resolveMemberLabel(
    seasonId: string,
    memberId: string | null | undefined,
    fallbackName?: string,
    fallbackColor?: string
  ): { name: string; color: string } {
    if (memberId) {
      const m = memberById.get(memberId);
      if (m) return { name: m.name, color: m.color };
      const sm = seasonMemberLookup.get(`${seasonId}:${memberId}`);
      if (sm) return { name: sm.displayName, color: sm.color };
    }
    return {
      name: fallbackName || "Former Player",
      color: fallbackColor || "#39ecff",
    };
  }

  function getOrCreatePilot(
    seasonId: string,
    memberId: string,
    fallbackName?: string,
    fallbackColor?: string
  ): PilotAccumulator {
    const existing = pilotAcc.get(memberId);
    if (existing) return existing;
    const resolved = resolveMemberLabel(seasonId, memberId, fallbackName, fallbackColor);
    const created: PilotAccumulator = {
      memberId,
      name: resolved.name,
      color: resolved.color,
      crowns: 0,
      runnerUps: 0,
      thirdPlaces: 0,
      podiumSeasons: new Set<string>(),
      wins: [],
    };
    pilotAcc.set(memberId, created);
    return created;
  }

  function recordDeckPodium(params: {
    seasonNumber: number;
    seasonTitle: string;
    awardId: string | null;
    awardTitle: string;
    templateKey: string | null;
    place: 1 | 2 | 3;
    commanderName: string;
    deckName: string;
    artCropUrl: string | null;
    totalScore: number;
    ownerMemberId: string | null;
    ownerName: string;
    ownerColor: string;
  }) {
    const normCommander = normalizeTextKey(params.commanderName);
    if (!normCommander) return;
    const deckKey = `${params.ownerMemberId ?? "unknown"}::${normCommander}`;

    let acc = offenderAcc.get(deckKey);
    if (!acc) {
      acc = {
        key: deckKey,
        commanderName: params.commanderName,
        deckName: params.deckName,
        artCropUrl: params.artCropUrl,
        ownerMemberId: params.ownerMemberId,
        ownerName: params.ownerName,
        ownerColor: params.ownerColor,
        distinctSeasons: new Set<number>(),
        crownCount: 0,
        podiumCount: 0,
        templateWins: new Map(),
        appearances: [],
      };
      offenderAcc.set(deckKey, acc);
    } else {
      if (params.deckName) acc.deckName = params.deckName;
      if (params.artCropUrl) acc.artCropUrl = params.artCropUrl;
    }

    acc.distinctSeasons.add(params.seasonNumber);
    acc.podiumCount += 1;
    if (params.place === 1) {
      acc.crownCount += 1;
      const cleanTemplateKey = params.templateKey?.trim().toLowerCase() || null;
      if (cleanTemplateKey) {
        const existingTpl = acc.templateWins.get(cleanTemplateKey) ?? {
          templateKey: cleanTemplateKey,
          awardTitle: params.awardTitle,
          seasonNumbers: new Set<number>(),
        };
        existingTpl.awardTitle = params.awardTitle;
        existingTpl.seasonNumbers.add(params.seasonNumber);
        acc.templateWins.set(cleanTemplateKey, existingTpl);
      }
    }

    acc.appearances.push({
      seasonNumber: params.seasonNumber,
      seasonTitle: params.seasonTitle,
      awardId: params.awardId,
      awardTitle: params.awardTitle,
      templateKey: params.templateKey,
      place: params.place,
      totalScore: params.totalScore,
    });
  }

  const seasonTimeline: HallSeasonTimelineItemDTO[] = [];

  for (const season of closedSeasonList) {
    const snapshot = snapshotBySeasonId.get(season.id) ?? null;
    const dbWinners = winnersBySeasonId.get(season.id) ?? [];

    const dbWinnerByKey = new Map<string, HallAggregationInput["awardWinners"][number]>();
    for (const w of dbWinners) {
      dbWinnerByKey.set(awardDedupKey(w.awardId, w.awardTitle), w);
    }

    const handledAwardKeys = new Set<string>();
    const timelineWinners: HallSeasonWinnerDTO[] = [];
    const noWinnerAwards: HallNoWinnerAwardDTO[] = [];

    if (snapshot) {
      const sortedAwards = [...snapshot.awards].sort(
        (a, b) => (a.award?.sortOrder ?? 0) - (b.award?.sortOrder ?? 0)
      );

      for (const item of sortedAwards) {
        const awardId = item.award?.id ?? null;
        const awardTitle = item.award?.title ?? "Award";
        const templateKey = item.award?.templateKey ?? null;
        const sortOrder = item.award?.sortOrder ?? timelineWinners.length + noWinnerAwards.length + 1;
        const artKey = item.award?.artKey ?? sortOrder;
        const key = awardDedupKey(awardId, awardTitle);
        handledAwardKeys.add(key);

        const matchedDbWinner = dbWinnerByKey.get(key) ?? null;
        const rawPodium: AwardStandingDTO[] =
          Array.isArray(item.podium) && item.podium.length > 0
            ? item.podium.slice(0, 3)
            : Array.isArray(item.standings)
              ? item.standings.slice(0, 3)
              : item.winner
                ? [item.winner]
                : [];

        const topWinner = item.winner ?? rawPodium[0] ?? null;

        if (!topWinner) {
          noWinnerAwards.push({
            awardId,
            sortOrder,
            artKey,
            awardTitle,
            templateKey,
            voterCount: item.voterCount ?? 0,
            sealedCount: item.sealedCount ?? 0,
          });
          continue;
        }

        const effectiveTemplateKey = matchedDbWinner?.templateKey ?? templateKey;

        // Record 1st, 2nd, 3rd finishes from frozen snapshot podium
        const podiumPlaces: Array<{ place: 1 | 2 | 3; standing: AwardStandingDTO }> = [];
        for (let idx = 0; idx < Math.min(3, rawPodium.length); idx++) {
          const standing = rawPodium[idx];
          if (standing?.entry) {
            podiumPlaces.push({ place: (idx + 1) as 1 | 2 | 3, standing });
          }
        }
        if (podiumPlaces.length === 0 && topWinner?.entry) {
          podiumPlaces.push({ place: 1, standing: topWinner });
        }

        for (const { place, standing } of podiumPlaces) {
          const ownerId =
            place === 1
              ? (matchedDbWinner?.ownerMemberId ?? standing.entry.ownerId ?? standing.owner?.id ?? null)
              : (standing.entry.ownerId ?? standing.owner?.id ?? null);
          const ownerResolved = resolveMemberLabel(
            season.id,
            ownerId,
            standing.owner?.name ?? standing.entry.owner?.name,
            standing.owner?.color ?? standing.entry.owner?.color
          );

          if (ownerId) {
            const pilot = getOrCreatePilot(
              season.id,
              ownerId,
              ownerResolved.name,
              ownerResolved.color
            );
            pilot.podiumSeasons.add(season.id);
            if (place === 1) {
              pilot.crowns += 1;
              pilot.wins.push({
                seasonNumber: season.number,
                seasonTitle: season.title,
                awardId,
                awardTitle,
                commanderName: standing.entry.commanderName,
                deckName: standing.entry.deckName,
                totalScore: standing.totalScore,
                templateKey: effectiveTemplateKey,
              });
            } else if (place === 2) {
              pilot.runnerUps += 1;
            } else {
              pilot.thirdPlaces += 1;
            }
          }

          recordDeckPodium({
            seasonNumber: season.number,
            seasonTitle: season.title,
            awardId,
            awardTitle,
            templateKey: effectiveTemplateKey,
            place,
            commanderName: standing.entry.commanderName,
            deckName: standing.entry.deckName,
            artCropUrl: standing.entry.artCropUrl ?? null,
            totalScore: standing.totalScore,
            ownerMemberId: ownerId,
            ownerName: ownerResolved.name,
            ownerColor: ownerResolved.color,
          });
        }

        const winnerOwnerId =
          matchedDbWinner?.ownerMemberId ?? topWinner.entry.ownerId ?? topWinner.owner?.id ?? null;
        const winnerOwner = resolveMemberLabel(
          season.id,
          winnerOwnerId,
          topWinner.owner?.name ?? topWinner.entry.owner?.name,
          topWinner.owner?.color ?? topWinner.entry.owner?.color
        );

        timelineWinners.push({
          id: matchedDbWinner?.id ?? `${season.id}:${awardId ?? sortOrder}`,
          awardId,
          sortOrder,
          artKey,
          awardTitle,
          commanderName: topWinner.entry.commanderName,
          deckName: topWinner.entry.deckName,
          artCropUrl: topWinner.entry.artCropUrl ?? null,
          totalScore: topWinner.totalScore,
          upvoteCount: typeof topWinner.upvoteCount === "number" ? topWinner.upvoteCount : null,
          templateKey: effectiveTemplateKey,
          ownerMemberId: winnerOwnerId,
          ownerName: winnerOwner.name,
          ownerColor: winnerOwner.color,
        });
      }
    }

    // Reconcile any AwardWinner rows whose award was not already in SeasonResult.snapshotJson
    for (const w of dbWinners) {
      const key = awardDedupKey(w.awardId, w.awardTitle);
      if (handledAwardKeys.has(key)) continue;
      handledAwardKeys.add(key);

      const ownerResolved = resolveMemberLabel(season.id, w.ownerMemberId);
      if (w.ownerMemberId) {
        const pilot = getOrCreatePilot(
          season.id,
          w.ownerMemberId,
          ownerResolved.name,
          ownerResolved.color
        );
        pilot.podiumSeasons.add(season.id);
        pilot.crowns += 1;
        pilot.wins.push({
          seasonNumber: season.number,
          seasonTitle: season.title,
          awardId: w.awardId,
          awardTitle: w.awardTitle,
          commanderName: w.entryCommanderName,
          deckName: w.deckName,
          totalScore: w.totalScore,
          templateKey: w.templateKey,
        });
      }

      recordDeckPodium({
        seasonNumber: season.number,
        seasonTitle: season.title,
        awardId: w.awardId,
        awardTitle: w.awardTitle,
        templateKey: w.templateKey,
        place: 1,
        commanderName: w.entryCommanderName,
        deckName: w.deckName,
        artCropUrl: null,
        totalScore: w.totalScore,
        ownerMemberId: w.ownerMemberId,
        ownerName: ownerResolved.name,
        ownerColor: ownerResolved.color,
      });

      const sortOrder = timelineWinners.length + noWinnerAwards.length + 1;
      timelineWinners.push({
        id: w.id,
        awardId: w.awardId,
        sortOrder,
        artKey: sortOrder,
        awardTitle: w.awardTitle,
        commanderName: w.entryCommanderName,
        deckName: w.deckName,
        artCropUrl: null,
        totalScore: w.totalScore,
        upvoteCount: null,
        templateKey: w.templateKey,
        ownerMemberId: w.ownerMemberId,
        ownerName: ownerResolved.name,
        ownerColor: ownerResolved.color,
      });
    }

    const totalAwards = snapshot
      ? snapshot.awards.length
      : timelineWinners.length + noWinnerAwards.length;

    seasonTimeline.push({
      id: season.id,
      number: season.number,
      title: season.title,
      closedAt: season.closedAt ? season.closedAt.toISOString() : null,
      totalAwards,
      winnerCount: timelineWinners.length,
      noWinnerCount: noWinnerAwards.length,
      activeVoters: snapshot ? snapshot.activeVoters : null,
      totalEntries: snapshot ? snapshot.totalEntries : null,
      winners: timelineWinners,
      noWinnerAwards,
    });
  }

  // Sort Most Crowned Pilots: crowns DESC, total top-3 podiums DESC, runner-ups DESC, name ASC
  const sortedPilots = Array.from(pilotAcc.values())
    .map((p) => {
      const podiums = p.crowns + p.runnerUps + p.thirdPlaces;
      const seasonsSet = new Set<string>([
        ...(closedSeasonsPlayedByMember.get(p.memberId) ?? []),
        ...p.podiumSeasons,
      ]);
      return {
        ...p,
        podiums,
        seasonsPlayed: Math.max(1, seasonsSet.size),
      };
    })
    .filter((p) => p.podiums > 0)
    .sort(
      (a, b) =>
        b.crowns - a.crowns ||
        b.podiums - a.podiums ||
        b.runnerUps - a.runnerUps ||
        a.name.localeCompare(b.name)
    );

  // Shared rank on identical (crowns, podiums, runnerUps) record
  const crownLeaderboard: HallCrownLeaderDTO[] = [];
  for (let i = 0; i < sortedPilots.length; i++) {
    const row = sortedPilots[i];
    const prev = i > 0 ? crownLeaderboard[i - 1] : null;
    const isTie =
      prev !== null &&
      prev.crowns === row.crowns &&
      prev.podiums === row.podiums &&
      prev.runnerUps === row.runnerUps;
    const rank = isTie ? prev.rank : i + 1;

    crownLeaderboard.push({
      rank,
      memberId: row.memberId,
      name: row.name,
      color: row.color,
      crowns: row.crowns,
      runnerUps: row.runnerUps,
      thirdPlaces: row.thirdPlaces,
      podiums: row.podiums,
      seasonsPlayed: row.seasonsPlayed,
      wins: [...row.wins].sort(
        (a, b) => b.seasonNumber - a.seasonNumber || a.awardTitle.localeCompare(b.awardTitle)
      ),
    });
  }

  // Build Repeat Offenders: same templateKey won across 2+ closed seasons OR podiumed in 2+ closed seasons
  const repeatOffenders: HallRepeatOffenderDTO[] = [];
  for (const acc of offenderAcc.values()) {
    const repeatTemplateWins: HallRepeatTemplateWinDTO[] = [];
    for (const tpl of acc.templateWins.values()) {
      if (tpl.seasonNumbers.size >= 2) {
        repeatTemplateWins.push({
          templateKey: tpl.templateKey,
          awardTitle: tpl.awardTitle,
          count: tpl.seasonNumbers.size,
          seasonNumbers: Array.from(tpl.seasonNumbers).sort((a, b) => a - b),
        });
      }
    }
    repeatTemplateWins.sort((a, b) => b.count - a.count || a.awardTitle.localeCompare(b.awardTitle));

    const qualifies = repeatTemplateWins.length > 0 || acc.distinctSeasons.size >= 2;
    if (!qualifies) continue;

    repeatOffenders.push({
      key: acc.key,
      commanderName: acc.commanderName,
      deckName: acc.deckName,
      artCropUrl: acc.artCropUrl,
      ownerMemberId: acc.ownerMemberId,
      ownerName: acc.ownerName,
      ownerColor: acc.ownerColor,
      seasonsCount: acc.distinctSeasons.size,
      crownCount: acc.crownCount,
      podiumCount: acc.podiumCount,
      reason: repeatTemplateWins.length > 0 ? "same_template_wins" : "multi_season_podium",
      repeatTemplateWins,
      appearances: [...acc.appearances].sort(
        (a, b) => a.seasonNumber - b.seasonNumber || a.place - b.place
      ),
    });
  }

  repeatOffenders.sort(
    (a, b) =>
      Number(b.repeatTemplateWins.length > 0) - Number(a.repeatTemplateWins.length > 0) ||
      b.crownCount - a.crownCount ||
      b.seasonsCount - a.seasonsCount ||
      b.podiumCount - a.podiumCount ||
      a.commanderName.localeCompare(b.commanderName)
  );

  return {
    crownLeaderboard,
    seasonTimeline,
    closedSeasons: [...seasonTimeline].reverse(),
    repeatOffenders,
  };
}
