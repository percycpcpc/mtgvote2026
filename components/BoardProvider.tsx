"use client";

import React, { useMemo } from "react";
import { usePathname } from "next/navigation";
import { GalaProvider } from "./GalaContext";
import { GalaHeader } from "./GalaHeader";
import { GalaFooter } from "./GalaFooter";
import { BoardStatusBanner } from "./BoardStatusBanner";

export function BoardProvider({
  slug,
  children,
}: {
  slug: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const seasonNumber = useMemo(() => {
    const match = pathname.match(/^\/b\/[^/]+\/s\/(\d+)(?:\/|$)/);
    if (!match) return null;
    const parsed = Number(match[1]);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
  }, [pathname]);

  return (
    <GalaProvider boardSlug={slug} seasonNumber={seasonNumber}>
      <GalaHeader />
      <BoardStatusBanner />
      <main className="bb-main">{children}</main>
      <GalaFooter />
    </GalaProvider>
  );
}
