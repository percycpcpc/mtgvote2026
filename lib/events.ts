import type { VoteEventDTO } from "./types";

export function describeVoteEvent(ev: Pick<VoteEventDTO, "action">): string {
  switch (ev.action) {
    case "rank_1":
      return "sealed a ballot";
    case "rank_2":
    case "rank_3":
    case "unrank":
      return "amended a Top 3";
    case "unseal":
    case "withdraw":
      return "🔓 withdrew a ballot";
    case "upvote":
      return "dropped Table Salt ♥ into the vault";
    case "remove_upvote":
      return "retracted a ♥ vote";
    default:
      return "updated their ballot";
  }
}

export function dedupeDispatchEvents(events: VoteEventDTO[]): VoteEventDTO[] {
  const seen = new Set<string>();
  const out: VoteEventDTO[] = [];
  for (const ev of events) {
    const isBallotAction =
      ev.action === "rank_1" ||
      ev.action === "rank_2" ||
      ev.action === "rank_3" ||
      ev.action === "unrank";
    const isUnsealAction = ev.action === "unseal" || ev.action === "withdraw";
    const parsedTime = Date.parse(ev.createdAt);
    const bucket = Number.isNaN(parsedTime) ? 0 : Math.floor(parsedTime / 5000);
    const key = isBallotAction
      ? `ballot::${ev.memberName}::${ev.awardTitle}::${bucket}`
      : isUnsealAction
        ? `unseal::${ev.memberName}::${ev.awardTitle}::${bucket}`
        : `${ev.action}::${ev.memberName}::${ev.awardTitle}::${ev.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
    if (out.length >= 12) break;
  }
  return out;
}
