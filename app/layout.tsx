import type { Metadata, Viewport } from "next";
import React from "react";
import "./globals.css";
import { GalaProvider } from "@/components/GalaContext";
import { GalaHeader } from "@/components/GalaHeader";
import { GalaFooter } from "@/components/GalaFooter";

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
        <GalaProvider>
          <GalaHeader />
          <main className="bb-main">{children}</main>
          <GalaFooter />
        </GalaProvider>
      </body>
    </html>
  );
}
