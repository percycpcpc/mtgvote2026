import React from "react";
import { AwardStageClient } from "@/components/AwardStageClient";

export default async function AwardStagePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unseal?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const initialUnseal = sp.unseal === "1" || sp.unseal === "true";
  return <AwardStageClient awardId={id} initialUnseal={initialUnseal} />;
}
