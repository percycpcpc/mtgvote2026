import type { Metadata, Viewport } from "next";
import React from "react";
import "./globals.css";
import { GalaProvider } from "@/components/GalaContext";
import { GalaHeader } from "@/components/GalaHeader";
import { GalaFooter } from "@/components/GalaFooter";
import { SharedSvgDefs } from "@/components/Ornaments";

export const metadata: Metadata = {
  title: "THE 2026 JANKIES — An Unreasonably Prestigious Commander Gala",
  description:
    "The 2026 end-of-year Commander Awards Gala. Nominate your playgroup's greatest menaces, rank your Top 3, and watch the live ceremony standings shift.",
  icons: {
    icon: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#14090b",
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@700;900&family=Cinzel:wght@600;700;800&family=DM+Sans:wght@400;500;700&family=Great+Vibes&family=Playfair+Display:ital,wght@0,600;1,500;1,600&display=swap"
        />
      </head>
      <body className="gala-stage-bg">
        <SharedSvgDefs />
        <GalaProvider>
          <GalaHeader />
          <main className="gala-main">{children}</main>
          <GalaFooter />
        </GalaProvider>
      </body>
    </html>
  );
}
