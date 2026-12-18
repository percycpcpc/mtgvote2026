import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError, getBoardSeason, getBoardWriteAccess } from "@/lib/board-context";
import { extractClientIp, getHostSession, hashToken } from "@/lib/host-auth";
import {
  PLAYER_COOKIE_NAME,
  buildPlayerCookieOptions,
  createPlayerSession,
  getClaimedMemberIds,
  getPlayerSession,
  isMemberClaimed,
} from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import { enforceBoardWriteAccess } from "@/lib/request-scope";
import { pickNextPaletteColor } from "@/lib/scoring";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const MAX_ACTIVE_MEMBERS = 100;

const joinSchema = z
  .object({
    inviteToken: z.string().trim().min(1).max(256).optional(),
    memberId: z.string().uuid("Invalid player slot ID.").optional(),
    name: z
      .string()
      .trim()
      .min(1, "Enter your player name.")
      .max(40, "Player name must be 40 characters or fewer.")
      .optional(),
  })
  .refine((data) => Boolean(data.memberId || data.name || data.inviteToken), {
    message: "Choose a player slot or enter a new name.",
  });

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const now = new Date();
    const inviteToken = (request.nextUrl.searchParams.get("inviteToken") ?? "").trim();

    let inviteInfo: {
      valid: boolean;
      reason?: string;
      reservedMemberId?: string | null;
      remainingUses?: number;
      expiresAt?: string | null;
    } | null = null;

    if (inviteToken) {
      const tokenHash = hashToken(inviteToken);
      const invite = await prisma.invite.findUnique({
        where: { tokenHash },
      });

      if (!invite || invite.boardId !== ctx.board.id) {
        inviteInfo = { valid: false, reason: "This invite link is invalid." };
      } else if (invite.revokedAt !== null) {
        inviteInfo = { valid: false, reason: "This invite link has been revoked by the host." };
      } else if (invite.expiresAt && invite.expiresAt.getTime() <= now.getTime()) {
        inviteInfo = { valid: false, reason: "This invite link has expired." };
      } else if (invite.usedCount >= invite.maxUses) {
        inviteInfo = { valid: false, reason: "This invite link has already reached its use limit." };
      } else {
        inviteInfo = {
          valid: true,
          reservedMemberId: invite.reservedMemberId,
          remainingUses: Math.max(0, invite.maxUses - invite.usedCount),
          expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
        };
      }
    }

    const [membersRaw, claimedIds, currentMemberId, hostSession] = await Promise.all([
      prisma.member.findMany({
        where: { boardId: ctx.board.id, retiredAt: null },
        orderBy: { createdAt: "asc" },
      }),
      getClaimedMemberIds(ctx.board.id, now),
      getPlayerSession(ctx.board.id, request, now),
      getHostSession(request, now),
    ]);

    const currentUserId = hostSession?.user.id ?? null;
    const claimedSet = new Set(claimedIds);
    const writeAccess = getBoardWriteAccess(ctx.board, ctx.season, now);

    return NextResponse.json(
      {
        board: {
          id: ctx.board.id,
          slug: ctx.board.slug,
          name: ctx.board.name,
          joinMode: ctx.board.joinMode,
          requireVerifiedPlayers: Boolean(ctx.board.requireVerifiedPlayers),
        },
        season: {
          id: ctx.season.id,
          number: ctx.season.number,
          title: ctx.season.title,
          status: ctx.season.status,
        },
        writeAccess,
        invite: inviteInfo,
        currentMemberId,
        boundMemberId: currentUserId
          ? (membersRaw.find(
              (m) =>
                ((m as { claimedByUserId?: string | null }).claimedByUserId ?? null) ===
                currentUserId
            )?.id ?? null)
          : null,
        members: membersRaw.map((m) => {
          const claimedByUserId =
            (m as { claimedByUserId?: string | null }).claimedByUserId ?? null;
          const isOwnedByCurrentUser = Boolean(
            currentUserId && claimedByUserId === currentUserId
          );
          const isClaimedByOtherUser = Boolean(
            claimedByUserId && claimedByUserId !== currentUserId
          );
          const hasActiveSession = claimedSet.has(m.id);
          return {
            ...serializeMember(m),
            isClaimed: isOwnedByCurrentUser
              ? false
              : isClaimedByOtherUser || hasActiveSession,
            isOwnedByCurrentUser,
            isVerifiedBound: Boolean(claimedByUserId),
            hasActiveSession,
          };
        }),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/b/[slug]/join failed:", err);
    return NextResponse.json({ error: "Unable to load invite details." }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const now = new Date();

    const writeError = enforceBoardWriteAccess(ctx, now);
    if (writeError) return writeError;

    const ip = extractClientIp(request);
    const joinLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.joinBoard.prefix,
      subject: `${ctx.board.id}:${ip}`,
      limit: RATE_LIMITS.joinBoard.limit,
      windowMs: RATE_LIMITS.joinBoard.windowMs,
      now,
    });
    if (!joinLimit.allowed) {
      return buildRateLimitResponse(
        joinLimit.retryAfterSeconds,
        RATE_LIMITS.joinBoard.message
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = joinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid join request." },
        { status: 400 }
      );
    }

    const { inviteToken, memberId: requestedMemberId, name: requestedName } = parsed.data;
    const [existingSessionMemberId, verifiedUserSession] = await Promise.all([
      getPlayerSession(ctx.board.id, request, now),
      getHostSession(request, now),
    ]);
    const verifiedUserId = verifiedUserSession?.user.id ?? null;
    const requireVerifiedPlayers = Boolean(ctx.board.requireVerifiedPlayers);

    if (requireVerifiedPlayers && !verifiedUserId) {
      return NextResponse.json(
        {
          error: "PLAYER_VERIFICATION_REQUIRED",
          message: "Sign in with Discord or email to claim a seat.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (!inviteToken && ctx.board.joinMode === "verified") {
      return NextResponse.json(
        {
          error: "INVITE_REQUIRED",
          message: "A valid invite link is required to join this board.",
        },
        { status: 403 }
      );
    }

    const txResult = await prisma.$transaction(async (tx) => {
      let inviteToConsume: {
        id: string;
        maxUses: number;
        reservedMemberId: string | null;
      } | null = null;
      let reservedMemberId: string | null = null;
      let usedInvite = false;

      if (inviteToken) {
        const tokenHash = hashToken(inviteToken);
        const invite = await tx.invite.findUnique({
          where: { tokenHash },
        });

        if (!invite || invite.boardId !== ctx.board.id) {
          return {
            error: "INVALID_INVITE",
            message: "This invite link is invalid.",
            status: 404 as const,
          };
        }
        if (invite.revokedAt !== null) {
          return {
            error: "INVITE_REVOKED",
            message: "This invite link has been revoked by the host.",
            status: 410 as const,
          };
        }
        if (invite.expiresAt && invite.expiresAt.getTime() <= now.getTime()) {
          return {
            error: "INVITE_EXPIRED",
            message: "This invite link has expired.",
            status: 410 as const,
          };
        }
        if (invite.usedCount >= invite.maxUses) {
          return {
            error: "INVITE_EXHAUSTED",
            message: "This invite link has already reached its maximum uses.",
            status: 410 as const,
          };
        }

        inviteToConsume = {
          id: invite.id,
          maxUses: invite.maxUses,
          reservedMemberId: invite.reservedMemberId,
        };
        reservedMemberId = invite.reservedMemberId;
      }

      const targetMemberId = reservedMemberId ?? requestedMemberId ?? null;
      if (
        reservedMemberId &&
        requestedMemberId &&
        requestedMemberId !== reservedMemberId
      ) {
        return {
          error: "INVITE_RESERVED_MISMATCH",
          message: "This personal invite link is reserved for a specific player seat.",
          status: 403 as const,
        };
      }

      const boundSeat =
        requireVerifiedPlayers && verifiedUserId
          ? await tx.member.findFirst({
              where: {
                boardId: ctx.board.id,
                claimedByUserId: verifiedUserId,
                retiredAt: null,
              },
              orderBy: { createdAt: "asc" },
            })
          : null;

      const buildAccountAlreadyBoundError = (seat: NonNullable<typeof boundSeat>) => ({
        error: "ACCOUNT_ALREADY_BOUND" as const,
        message: `Your verified account is already bound to ${seat.name} on this board. Choose ${seat.name} to return to your seat, or sign out to use a different account.`,
        boundMember: serializeMember(seat),
        status: 409 as const,
      });

      const consumeInviteAtomically = async (): Promise<
        | { ok: true }
        | { error: "INVITE_EXHAUSTED"; message: string; status: 410 }
      > => {
        if (!inviteToConsume) return { ok: true };
        // Atomic single-statement consumption (prevents TOCTOU race on maxUses)
        if (typeof tx.$executeRaw === "function") {
          const affected = await tx.$executeRaw`
            UPDATE "Invite"
            SET "usedCount" = "usedCount" + 1
            WHERE "id" = ${inviteToConsume.id}
              AND "boardId" = ${ctx.board.id}
              AND "revokedAt" IS NULL
              AND ("expiresAt" IS NULL OR "expiresAt" > ${now})
              AND "usedCount" < "maxUses"
          `;
          if (Number(affected) !== 1) {
            return {
              error: "INVITE_EXHAUSTED",
              message: "This invite link is no longer available.",
              status: 410 as const,
            };
          }
        } else {
          const updated = await tx.invite.updateMany({
            where: {
              id: inviteToConsume.id,
              boardId: ctx.board.id,
              revokedAt: null,
              usedCount: { lt: inviteToConsume.maxUses },
            },
            data: { usedCount: { increment: 1 } },
          });
          if (updated.count !== 1) {
            return {
              error: "INVITE_EXHAUSTED",
              message: "This invite link is no longer available.",
              status: 410 as const,
            };
          }
        }
        usedInvite = true;
        return { ok: true };
      };

      let resolvedMember: {
        id: string;
        boardId: string | null;
        name: string;
        color: string;
        claimedByUserId?: string | null;
        createdAt: Date;
      };

      if (targetMemberId) {
        const existingMember = await tx.member.findUnique({
          where: { id: targetMemberId },
        });

        if (
          !existingMember ||
          existingMember.boardId !== ctx.board.id ||
          existingMember.retiredAt !== null
        ) {
          return {
            error: "MEMBER_NOT_FOUND",
            message: "That player seat was not found on this board.",
            status: 404 as const,
          };
        }

        const existingClaimedByUserId =
          (existingMember as { claimedByUserId?: string | null }).claimedByUserId ?? null;
        let shouldRevokeExistingSessions = false;
        let nextClaimedByUserId: string | null | undefined = undefined;

        if (
          requireVerifiedPlayers &&
          verifiedUserId &&
          boundSeat &&
          existingMember.id !== boundSeat.id &&
          existingClaimedByUserId !== verifiedUserId
        ) {
          return buildAccountAlreadyBoundError(boundSeat);
        }

        if (reservedMemberId) {
          // Personal reserved invite recovers/rebinds the seat and revokes older sessions
          shouldRevokeExistingSessions = true;
          if (verifiedUserId && (requireVerifiedPlayers || existingClaimedByUserId !== null)) {
            nextClaimedByUserId = verifiedUserId;
          } else if (!verifiedUserId && existingClaimedByUserId !== null) {
            nextClaimedByUserId = null;
          }
        } else if (existingClaimedByUserId !== null) {
          // Verified account-bound seats stay protected even if requireVerifiedPlayers is later turned OFF
          if (verifiedUserId && existingClaimedByUserId === verifiedUserId) {
            // Same verified user reclaiming their own seat from a new device
            shouldRevokeExistingSessions = true;
          } else {
            return {
              error: "MEMBER_ALREADY_CLAIMED",
              message:
                "That player seat is already claimed by another verified account. Ask your host for a personal recovery link.",
              status: 409 as const,
            };
          }
        } else if (requireVerifiedPlayers) {
          // Unbound seat on a verified-players board: check legacy session claim, then bind to verified user
          if (existingSessionMemberId !== existingMember.id) {
            const claimed = await isMemberClaimed(
              ctx.board.id,
              existingMember.id,
              tx,
              now
            );
            if (claimed) {
              return {
                error: "MEMBER_ALREADY_CLAIMED",
                message:
                  "That player seat is already claimed on another device. Ask your host for a personal recovery link.",
                status: 409 as const,
              };
            }
          }
          nextClaimedByUserId = verifiedUserId;
        } else if (existingSessionMemberId !== existingMember.id) {
          if (ctx.board.joinMode === "open_claim") {
            // Open-claim friend pods (requireVerifiedPlayers === false) allow free seat switching/recovery.
            shouldRevokeExistingSessions = true;
          } else {
            const claimed = await isMemberClaimed(
              ctx.board.id,
              existingMember.id,
              tx,
              now
            );
            if (claimed) {
              return {
                error: "MEMBER_ALREADY_CLAIMED",
                message:
                  "That player seat is already claimed on another device. Ask your host for a personal recovery link.",
                status: 409 as const,
              };
            }
          }
        }

        const consumeResult = await consumeInviteAtomically();
        if ("error" in consumeResult) {
          return consumeResult;
        }

        if (shouldRevokeExistingSessions) {
          await tx.playerSession.updateMany({
            where: {
              boardId: ctx.board.id,
              memberId: existingMember.id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
        }

        if (
          nextClaimedByUserId !== undefined &&
          nextClaimedByUserId !== existingClaimedByUserId
        ) {
          resolvedMember = await tx.member.update({
            where: { id: existingMember.id },
            data: { claimedByUserId: nextClaimedByUserId },
          });
        } else {
          resolvedMember = existingMember;
        }

        if (typeof tx.seasonMember?.upsert === "function") {
          await tx.seasonMember.upsert({
            where: {
              boardId_seasonId_memberId: {
                boardId: ctx.board.id,
                seasonId: ctx.season.id,
                memberId: resolvedMember.id,
              },
            },
            update: {
              displayName: resolvedMember.name,
              color: resolvedMember.color,
              status: "active",
            },
            create: {
              boardId: ctx.board.id,
              seasonId: ctx.season.id,
              memberId: resolvedMember.id,
              displayName: resolvedMember.name,
              color: resolvedMember.color,
              status: "active",
            },
          });
        }
      } else if (requestedName) {
        if (requireVerifiedPlayers && verifiedUserId && boundSeat) {
          return buildAccountAlreadyBoundError(boundSeat);
        }

        const cleanedName = requestedName.trim();
        const duplicateBoardMember = await tx.member.findFirst({
          where: {
            boardId: ctx.board.id,
            name: { equals: cleanedName, mode: "insensitive" },
          },
        });
        if (duplicateBoardMember) {
          return {
            error: "NAME_TAKEN",
            message: `"${duplicateBoardMember.name}" is already on this board's roster.`,
            existingMember: serializeMember(duplicateBoardMember),
            status: 409 as const,
          };
        }

        if (typeof tx.seasonMember?.findFirst === "function") {
          const duplicateSeasonMember = await tx.seasonMember.findFirst({
            where: {
              boardId: ctx.board.id,
              seasonId: ctx.season.id,
              displayName: { equals: cleanedName, mode: "insensitive" },
            },
          });
          if (duplicateSeasonMember) {
            return {
              error: "NAME_TAKEN",
              message: `"${duplicateSeasonMember.displayName}" is already in this season's roster.`,
              status: 409 as const,
            };
          }
        }

        const boardMembers = await tx.member.findMany({
          where: { boardId: ctx.board.id },
          select: { color: true, retiredAt: true },
        });
        const activeCount = boardMembers.filter((m) => !m.retiredAt).length;
        if (activeCount >= MAX_ACTIVE_MEMBERS) {
          return {
            error: "ROSTER_LIMIT_REACHED",
            message: `This board has reached the ${MAX_ACTIVE_MEMBERS} active player limit.`,
            status: 409 as const,
          };
        }

        const consumeResult = await consumeInviteAtomically();
        if ("error" in consumeResult) {
          return consumeResult;
        }

        const color = pickNextPaletteColor(boardMembers.map((m) => m.color));
        const created = await tx.member.create({
          data: {
            boardId: ctx.board.id,
            name: cleanedName,
            color,
            ...(requireVerifiedPlayers && verifiedUserId
              ? { claimedByUserId: verifiedUserId }
              : {}),
          },
        });

        if (typeof tx.seasonMember?.create === "function") {
          await tx.seasonMember.create({
            data: {
              boardId: ctx.board.id,
              seasonId: ctx.season.id,
              memberId: created.id,
              displayName: created.name,
              color: created.color,
              status: "active",
            },
          });
        }

        resolvedMember = created;
      } else {
        return {
          error: "INVALID_JOIN",
          message: "Select a player seat or enter a new name to join.",
          status: 400 as const,
        };
      }

      const resolvedClaimedByUserId =
        (resolvedMember as { claimedByUserId?: string | null }).claimedByUserId ?? null;
      const sessionUserId =
        verifiedUserId && (requireVerifiedPlayers || resolvedClaimedByUserId === verifiedUserId)
          ? verifiedUserId
          : null;

      const session = await createPlayerSession({
        boardId: ctx.board.id,
        memberId: resolvedMember.id,
        userId: sessionUserId,
        tx,
        now,
      });

      return {
        ok: true as const,
        member: resolvedMember,
        session,
        usedInvite,
      };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        {
          error: txResult.error,
          message: txResult.message,
          ...("existingMember" in txResult && txResult.existingMember
            ? { existingMember: txResult.existingMember }
            : {}),
          ...("boundMember" in txResult && txResult.boundMember
            ? { boundMember: txResult.boundMember }
            : {}),
        },
        { status: txResult.status }
      );
    }

    const res = NextResponse.json(
      {
        ok: true,
        member: serializeMember(txResult.member),
        boardSlug: ctx.board.slug,
        seasonNumber: ctx.season.number,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );

    res.cookies.set(
      PLAYER_COOKIE_NAME,
      txResult.session.rawToken,
      buildPlayerCookieOptions(txResult.session.expiresAt)
    );
    return res;
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/b/[slug]/join failed:", err);
    return NextResponse.json({ error: "Unable to join board." }, { status: 500 });
  }
}
