import React from "react";
import type { Metadata } from "next";
import { SuperAdminClient } from "@/components/SuperAdminClient";

export const metadata: Metadata = {
  title: "Super Admin Console — Jankies",
  description:
    "Platform-wide client, board usage, billing, and ownership transfer operations console.",
};

export default function SuperAdminPage() {
  return <SuperAdminClient />;
}
