import React from "react";
import { HostBoardDetailClient } from "@/components/HostBoardDetailClient";

export default async function HostBoardDetailPage({
  params,
}: {
  params: Promise<{ boardId: string }>;
}) {
  const { boardId } = await params;
  return <HostBoardDetailClient boardId={boardId} />;
}
