import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  isValidBoardSlug,
  resolveSeasonPresetAwards,
  slugifyBoardSlug,
} from "@/lib/award-templates";
import { getBoardWriteAccess } from "@/lib/board-context";
import { getHostSession } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";
import { pickNextPaletteColor } from "@/lib/scoring";
import { isSuperAdminEmail } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

const createBoardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Board name must be at least 2 characters.")
    .max(80, "Board name must be 80 characters or fewer."),
  slug: z.string().trim().min(3).max(48).optional(),
  preset: z
    .enum(["full_season", "monthly_meme", "lightning_roast", "starter3", "all11"])
    .default("lightning_roast"),
  monthlyTemplateKey: z.string().trim().max(64).optional(),
  seasonTitle: z
    .string()
    .trim()
    .min(1, "Season title cannot be empty.")
    .max(80, "Season title must be 80 characters or fewer.")
    .optional(),
  rosterNames: z.array(z.string().trim().min(1).max(40)).max(100).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const boards = await prisma.board.findMany({
      where: {
        ownerUserId: session.user.id,
        disabledAt: null,
      },
      include: {
        billing: true,
        seasons: {
          orderBy: { number: "desc" },
        },
        _count: {
          select: {
            members: { where: { retiredAt: null } },
            entries: true,
            ballots: true,
          },
        },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    const now = new Date();
    return NextResponse.json(
      {
        isSuperAdmin: isSuperAdminEmail(session.user.email),
        user: {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          trialUsedAt: session.user.trialUsedAt
            ? session.user.trialUsedAt.toISOString()
            : null,
        },
        boards: boards.map((b) => {
          const activeSeason =
            b.seasons.find((s) => s.status === "OPEN") ?? b.seasons[0] ?? null;
          const writeAccess = activeSeason
            ? getBoardWriteAccess(b, activeSeason, now)
            : null;
          return {
            id: b.id,
            slug: b.slug,
            name: b.name,
            visibility: b.visibility,
            joinMode: b.joinMode,
            requireVerifiedPlayers: Boolean(b.requireVerifiedPlayers),
            isDefault: b.isDefault,
            createdAt: b.createdAt.toISOString(),
            billing: b.billing
              ? {
                  source: b.billing.source,
                  effectiveStatus: b.billing.effectiveStatus,
                  trialEndsAt: b.billing.trialEndsAt
                    ? b.billing.trialEndsAt.toISOString()
                    : null,
                  paidThrough: b.billing.paidThrough
                    ? b.billing.paidThrough.toISOString()
                    : null,
                  cancelAtPeriodEnd: b.billing.cancelAtPeriodEnd,
                }
              : null,
            writeAccess,
            activeSeason: activeSeason
              ? {
                  id: activeSeason.id,
                  number: activeSeason.number,
                  title: activeSeason.title,
                  status: activeSeason.status,
                  openedAt: activeSeason.openedAt
                    ? activeSeason.openedAt.toISOString()
                    : null,
                  closedAt: activeSeason.closedAt
                    ? activeSeason.closedAt.toISOString()
                    : null,
                }
              : null,
            seasonCount: b.seasons.length,
            memberCount: b._count.members,
            entryCount: b._count.entries,
            ballotCount: b._count.ballots,
          };
        }),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/host/boards failed:", err);
    return NextResponse.json(
      { error: "Unable to load your boards." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = createBoardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid board payload." },
        { status: 400 }
      );
    }

    const { name, preset, monthlyTemplateKey, seasonTitle, rosterNames } = parsed.data;
    const rawSlug = parsed.data.slug
      ? parsed.data.slug.trim().toLowerCase()
      : slugifyBoardSlug(name);

    const slugCheck = isValidBoardSlug(rawSlug);
    if (!slugCheck.ok) {
      return NextResponse.json({ error: slugCheck.error }, { status: 400 });
    }

    const resolvedPreset = resolveSeasonPresetAwards({
      preset,
      monthlyTemplateKey,
    });
    if (!resolvedPreset.ok) {
      return NextResponse.json({ error: resolvedPreset.error }, { status: 400 });
    }

    const existingSlug = await prisma.board.findUnique({
      where: { slug: rawSlug },
      select: { id: true },
    });
    if (existingSlug) {
      return NextResponse.json(
        { error: `The slug "${rawSlug}" is already taken. Try another one.` },
        { status: 409 }
      );
    }

    const templates = resolvedPreset.awards;
    const initialSeasonTitle = seasonTitle?.trim() || "Season 1";

    const created = await prisma.$transaction(async (tx) => {
      const board = await tx.board.create({
        data: {
          slug: rawSlug,
          name,
          ownerUserId: session.user.id,
          visibility: "unlisted",
          joinMode: "open_claim",
          isDefault: false,
        },
      });

      // Trial clock does NOT start until host opens Season 1
      const billing = await tx.boardBilling.create({
        data: {
          boardId: board.id,
          source: "trial",
          effectiveStatus: "pending",
          trialEndsAt: null,
        },
      });

      const season = await tx.season.create({
        data: {
          boardId: board.id,
          number: 1,
          title: initialSeasonTitle,
          status: "DRAFT",
          rulesVersion: 1,
          revision: 1,
        },
      });

      await tx.award.createMany({
        data: templates.map((t, idx) => ({
          boardId: board.id,
          seasonId: season.id,
          title: t.title,
          citation: t.citation,
          sortOrder: idx + 1,
          templateKey: t.templateKey,
          artKey: t.artKey,
        })),
      });

      const seenNames = new Set<string>();
      const usedColors: string[] = [];
      for (const rawName of rosterNames ?? []) {
        const cleaned = rawName.trim();
        if (!cleaned) continue;
        const lower = cleaned.toLowerCase();
        if (seenNames.has(lower)) continue;
        seenNames.add(lower);
        const color = pickNextPaletteColor(usedColors);
        usedColors.push(color);
        const member = await tx.member.create({
          data: {
            boardId: board.id,
            name: cleaned,
            color,
          },
        });
        await tx.seasonMember.create({
          data: {
            boardId: board.id,
            seasonId: season.id,
            memberId: member.id,
            displayName: member.name,
            color: member.color,
            status: "active",
          },
        });
      }

      return { board, billing, season };
    });

    return NextResponse.json(
      {
        board: {
          id: created.board.id,
          slug: created.board.slug,
          name: created.board.name,
          visibility: created.board.visibility,
          joinMode: created.board.joinMode,
          requireVerifiedPlayers: Boolean(created.board.requireVerifiedPlayers),
        },
        billing: {
          source: created.billing.source,
          effectiveStatus: created.billing.effectiveStatus,
          trialEndsAt: null,
        },
        season: {
          id: created.season.id,
          number: created.season.number,
          title: created.season.title,
          status: created.season.status,
        },
      },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("POST /api/host/boards failed:", err);
    return NextResponse.json(
      { error: "Unable to create board." },
      { status: 500 }
    );
  }
}
