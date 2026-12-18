import React from "react";
import { JoinInviteClient } from "@/components/JoinInviteClient";

export default async function BoardJoinInvitePage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await params;
  return <JoinInviteClient slug={slug} token={token} />;
}
