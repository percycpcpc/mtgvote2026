import React from "react";
import { BoardHallClient } from "@/components/BoardHallClient";

export default async function BoardHallPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <BoardHallClient slug={slug} />;
}
