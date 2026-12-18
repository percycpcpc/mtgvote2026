import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getDefaultScope } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";
import { serializeAward } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const updateAwardsSchema = z.object({
  awards: z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(120),
        citation: z.string().trim().min(1).max(240),
        sortOrder: z.number().int().min(1).max(100),
      })
    )
    .min(1),
});

const createAwardSchema = z.object({
  title: z.string().trim().min(1, "Category title is required.").max(120),
  citation: z.string().trim().min(1, "One-line citation is required.").max(240),
});

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = createAwardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid category payload." },
        { status: 400 }
      );
    }

    const { title, citation } = parsed.data;
    const scope = await getDefaultScope();
    const seasonalWhere = scope
      ? { boardId: scope.boardId, seasonId: scope.seasonId }
      : undefined;

    const result = await prisma.$transaction(async (tx) => {
      const agg = await tx.award.aggregate({
        where: seasonalWhere,
        _max: { sortOrder: true },
      });
      const nextSortOrder = (agg._max.sortOrder ?? 0) + 1;

      const created = await tx.award.create({
        data: {
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
          title,
          citation,
          sortOrder: nextSortOrder,
          artKey: nextSortOrder,
        },
      });

      const allAwards = await tx.award.findMany({
        where: seasonalWhere,
        orderBy: { sortOrder: "asc" },
      });

      return { created, allAwards };
    });

    return NextResponse.json(
      {
        award: serializeAward(result.created),
        awards: result.allAwards.map(serializeAward),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/awards failed:", err);
    return NextResponse.json(
      { error: "Unable to create award category." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = updateAwardsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid awards payload." },
        { status: 400 }
      );
    }

    const { awards } = parsed.data;
    const orderSet = new Set(awards.map((a) => a.sortOrder));
    if (orderSet.size !== awards.length) {
      return NextResponse.json(
        { error: "Each award must have a unique sort order." },
        { status: 400 }
      );
    }

    const scope = await getDefaultScope();
    const seasonalWhere = scope
      ? { boardId: scope.boardId, seasonId: scope.seasonId }
      : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      // Shift to temporary negative sort orders first to avoid unique collisions while swapping
      for (let i = 0; i < awards.length; i++) {
        await tx.award.update({
          where: { id: awards[i].id },
          data: { sortOrder: -(i + 1000) },
        });
      }
      for (const item of awards) {
        await tx.award.update({
          where: { id: item.id },
          data: {
            title: item.title,
            citation: item.citation,
            sortOrder: item.sortOrder,
          },
        });
      }
      return tx.award.findMany({
        where: seasonalWhere,
        orderBy: { sortOrder: "asc" },
      });
    });

    return NextResponse.json({ awards: updated.map(serializeAward) });
  } catch (err) {
    console.error("PUT /api/admin/awards failed:", err);
    return NextResponse.json({ error: "Unable to save award changes." }, { status: 500 });
  }
}
