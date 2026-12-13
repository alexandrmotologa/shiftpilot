"use client";

import { ShieldCheck, UserCheck } from "lucide-react";

export function HitlBadge({
  mode,
}: {
  mode: "autopilot" | "human_gate";
}) {
  if (mode === "autopilot") {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        Compliance Autopilot
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">
      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
      Manager Sign-Off Gate
    </span>
  );
}
