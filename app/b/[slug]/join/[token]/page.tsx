import type { Metadata } from "next";
import React from "react";
import { JoinInviteClient } from "@/components/JoinInviteClient";
import { findBoardSeason } from "@/lib/board-context";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let boardName: string | null = null;
  try {
    const ctx = await findBoardSeason(slug);
    boardName = ctx?.board.name ?? null;
  } catch {
    boardName = null;
  }
  const label = boardName || slug;
  return {
    title: `Join ${label} — Jankies`,
    description: `Sign in and claim your player seat on ${label} to vote, nominate decks, and talk Table Salt.`,
  };
}

export default async function BoardJoinInvitePage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await params;
  return <JoinInviteClient slug={slug} token={token} />;
}
