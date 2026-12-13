"use client";

import {
  Activity,
  CalendarDays,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useState } from "react";
import { useShiftStore } from "@/lib/storage/store";
import { SettingsModal } from "./SettingsModal";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: Activity },
  { href: "/swaps", label: "Call-Outs & Swaps", icon: RefreshCw },
  { href: "/roster", label: "7-Day Roster", icon: CalendarDays },
  { href: "/team", label: "Operators & Rules", icon: Users },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { state, storageMode } = useShiftStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const uncoveredCount = state.shifts.filter(
    (s) => s.status === "uncovered" || s.status === "swap_requested"
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#020617] text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
      >
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-white/[0.08] bg-[#060a17]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 whitespace-nowrap flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-base font-bold tracking-tight text-white">
                ShiftPilot
              </span>
            </Link>
            <span className="hidden xl:inline-block truncate text-xs text-slate-400 border-l border-slate-800 pl-3">
              24/7 Shift Coverage &amp; Rest-Law Compliance
            </span>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`min-h-[40px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    active
                      ? "bg-slate-800 text-white border border-white/10"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.href === "/swaps" && uncoveredCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-red-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-300 tabular-nums">
                      {uncoveredCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-md border border-slate-800 bg-[#0e1223] px-2.5 py-1.5 font-mono text-[11px] text-slate-300">
              <span
                className={`h-2 w-2 rounded-full ${
                  storageMode === "supabase" ? "bg-emerald-400" : "bg-sky-400"
                }`}
                aria-hidden="true"
              />
              {storageMode === "supabase" ? "Postgres Sync" : "Session Store"}
            </span>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#0e1223] text-slate-300 hover:border-slate-600 hover:text-white active:scale-[0.98] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#0e1223] text-slate-200 hover:border-slate-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            className="lg:hidden border-t border-slate-800 bg-[#090d1a] px-4 py-3 space-y-1.5"
            aria-label="Mobile navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`min-h-[44px] flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-slate-800 text-white border border-white/10"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    {item.label}
                  </span>
                  {item.href === "/swaps" && uncoveredCount > 0 && (
                    <span className="rounded-full bg-red-500/20 px-2 py-0.5 font-mono text-xs text-red-300 tabular-nums">
                      {uncoveredCount} open
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
