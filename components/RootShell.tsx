"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { GalaProvider } from "./GalaContext";
import { GalaHeader } from "./GalaHeader";
import { GalaFooter } from "./GalaFooter";
import { BoardStatusBanner } from "./BoardStatusBanner";

export function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (
    pathname.startsWith("/b/") ||
    pathname.startsWith("/host") ||
    pathname.startsWith("/super")
  ) {
    return <>{children}</>;
  }

  return (
    <GalaProvider>
      <GalaHeader />
      <BoardStatusBanner />
      <main className="bb-main">{children}</main>
      <GalaFooter />
    </GalaProvider>
  );
}
