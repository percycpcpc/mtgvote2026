import React from "react";
import { HostShell } from "@/components/HostShell";

export default function HostLayout({ children }: { children: React.ReactNode }) {
  return <HostShell>{children}</HostShell>;
}
