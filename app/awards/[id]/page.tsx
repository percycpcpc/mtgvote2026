import React from "react";
import { AwardStageClient } from "@/components/AwardStageClient";

export default async function AwardStagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AwardStageClient awardId={id} />;
}
