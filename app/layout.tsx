import type { Metadata, Viewport } from "next";
import React from "react";
import "./globals.css";
import { RootShell } from "@/components/RootShell";

export const metadata: Metadata = {
  title: "THE 2026 JANKIES — Bracket Battle Commander Awards",
  description:
    "13 friends. Zero chill. Vote for the funniest, saltiest, most unhinged MTG Commander decks of 2026.",
  icons: {
    icon: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#10192e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bb-stage-bg">
        <RootShell>{children}</RootShell>
      </body>
    </html>
  );
}
