import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultScope } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";
import { pickNextPaletteColor } from "@/lib/scoring";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createMemberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Please enter your name for the VIP guest list.")
    .max(40, "Guest names must be 40 characters or fewer."),
});

export async function GET() {
  try {
    const scope = await getDefaultScope();
    const members = await prisma.member.findMany({
      where: scope ? { boardId: scope.boardId } : undefined,
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ members: members.map(serializeMember) });
  } catch (err) {
    console.error("GET /api/members failed:", err);
    return NextResponse.json({ error: "Could not load guest list." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid member name." },
        { status: 400 }
      );
    }

    const { name } = parsed.data;

    const existing = await prisma.member.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: `"${existing.name}" is already on the guest list. Pick their badge instead!`,
          existingMember: serializeMember(existing),
        },
        { status: 409 }
      );
    }

    const scope = await getDefaultScope();
    const allMembers = await prisma.member.findMany({
      where: scope ? { boardId: scope.boardId } : undefined,
      select: { color: true },
    });
    const color = pickNextPaletteColor(allMembers.map((m) => m.color));

    const created = await prisma.$transaction(async (tx) => {
      const member = await tx.member.create({
        data: {
          ...(scope ? { boardId: scope.boardId } : {}),
          name,
          color,
        },
      });

      if (scope && typeof tx.seasonMember?.upsert === "function") {
        await tx.seasonMember.upsert({
          where: {
            boardId_seasonId_memberId: {
              boardId: scope.boardId,
              seasonId: scope.seasonId,
              memberId: member.id,
            },
          },
          update: {
            displayName: member.name,
            color: member.color,
            status: "active",
          },
          create: {
            boardId: scope.boardId,
            seasonId: scope.seasonId,
            memberId: member.id,
            displayName: member.name,
            color: member.color,
            status: "active",
          },
        });
      }

      return member;
    });

    return NextResponse.json({ member: serializeMember(created) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/members failed:", err);
    return NextResponse.json(
      { error: "Unable to add guest to the velvet rope list." },
      { status: 500 }
    );
  }
}
