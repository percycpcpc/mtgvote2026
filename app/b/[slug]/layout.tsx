import React from "react";
import { BoardProvider } from "@/components/BoardProvider";

export default async function BoardSlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <BoardProvider slug={slug}>{children}</BoardProvider>;
}
