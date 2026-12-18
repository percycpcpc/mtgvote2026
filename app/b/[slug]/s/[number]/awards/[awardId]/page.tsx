import React from "react";
import { AwardStageClient } from "@/components/AwardStageClient";

export default async function BoardAwardStagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; number: string; awardId: string }>;
  searchParams: Promise<{ unseal?: string }>;
}) {
  const { awardId } = await params;
  const sp = await searchParams;
  const initialUnseal = sp.unseal === "1" || sp.unseal === "true";
  return <AwardStageClient awardId={awardId} initialUnseal={initialUnseal} />;
}
