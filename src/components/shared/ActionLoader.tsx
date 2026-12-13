"use client";

import { Loader2 } from "lucide-react";

export function ActionLoader({ label = "Processing..." }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 whitespace-nowrap flex-shrink-0">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
      {label}
    </span>
  );
}
