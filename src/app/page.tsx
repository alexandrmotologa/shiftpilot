"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AuditOutbox } from "@/components/shared/AuditOutbox";
import { HitlBadge } from "@/components/shared/HitlBadge";
import { computeWeeklyHours } from "@/lib/domain/compliance";
import { useShiftStore } from "@/lib/storage/store";
import { formatUtcRange } from "@/lib/utils/download";

export default function CommandCenterPage() {
  const { state } = useShiftStore();

  const openShifts = state.shifts.filter(
    (s) => s.status === "uncovered" || s.status === "swap_requested" || s.status === "escalated"
  );
  const activeOperators = state.operators.filter((op) => op.status === "active");

  const totalOvertimeHours = state.operators.reduce((acc, op) => {
    const hrs = computeWeeklyHours(op.id, state.shifts);
    return acc + Math.max(0, hrs - state.policy.standardWeeklyHours);
  }, 0);

  const kpis = [
    {
      label: "Open Coverage Slots",
      value: String(openShifts.length),
      detail:
        openShifts.length === 0
          ? "All shifts covered for this week"
          : "Requires manager replacement sign-off",
      href: "/swaps",
      tone: openShifts.length > 0 ? "text-red-300 border-red-500/30" : "text-emerald-300 border-emerald-500/30",
      icon: AlertTriangle,
    },
    {
      label: "Active Operators",
      value: `${activeOperators.length}/${state.operators.length}`,
      detail: "Across Support, Clinic Triage & Logistics",
      href: "/team",
      tone: "text-sky-300 border-slate-700/80",
      icon: Users,
    },
    {
      label: "Weekly Overtime",
      value: `${totalOvertimeHours.toFixed(1)}h`,
      detail: `Over ${state.policy.standardWeeklyHours}h threshold (${state.policy.overtimeMultiplier}x rate)`,
      href: "/roster",
      tone:
        totalOvertimeHours > 0
          ? "text-amber-300 border-amber-500/30"
          : "text-emerald-300 border-slate-700/80",
      icon: Clock,
    },
    {
      label: "Compliance Checks",
      value: String(state.metrics.complianceChecksRun),
      detail: `${state.metrics.replacementsConfirmed} replacements confirmed`,
      href: "#audit-section",
      tone: "text-emerald-300 border-slate-700/80",
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Shift Operations Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-300 max-w-2xl">
            Monitor 24/7 coverage gaps, enforce {state.policy.minRestHours}h mandatory daily rest and{" "}
            {state.policy.hardMaxWeeklyHours}h weekly caps, and approve cost-ranked replacements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/swaps"
            className="min-h-[44px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-[0.98] transition"
          >
            Handle Call-Out / Swap
          </Link>
          <Link
            href="/roster"
            className="min-h-[44px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#0e1223] px-4 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white active:scale-[0.98] transition"
          >
            Open 7-Day Grid
          </Link>
        </div>
      </div>

      {/* Clickable KPI Strip */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Operational metrics">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              href={kpi.href}
              className={`group rounded-2xl border bg-[#0e1223] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] hover:border-slate-500 active:scale-[0.99] transition ${kpi.tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">{kpi.label}</span>
                <Icon className="h-4 w-4 opacity-80" aria-hidden="true" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
                {kpi.value}
              </div>
              <p className="mt-1 text-xs text-slate-400 group-hover:text-slate-300 transition">
                {kpi.detail}
              </p>
            </Link>
          );
        })}
      </section>

      {/* Asymmetrical 7/5 Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">Active Disruption Queue</h2>
              <p className="text-xs text-slate-400">
                Uncovered slots, swap requests, and escalated shifts awaiting action
              </p>
            </div>
            <HitlBadge mode="human_gate" />
          </div>

          {openShifts.length === 0 ? (
            <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 flex-shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-emerald-200">
                  All scheduled shifts are currently covered
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Log a new RO/EN call-out in Call-Outs &amp; Swaps to run the compliance ranker.
                </p>
              </div>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {openShifts.map((shift) => (
                <li
                  key={shift.id}
                  className="rounded-xl border border-slate-800 bg-[#090d1a] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`whitespace-nowrap flex-shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          shift.status === "uncovered"
                            ? "bg-red-500/20 text-red-300"
                            : shift.status === "swap_requested"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-sky-500/20 text-sky-300"
                        }`}
                      >
                        {shift.status === "uncovered"
                          ? "Uncovered"
                          : shift.status === "swap_requested"
                          ? "Swap Requested"
                          : "Escalated"}
                      </span>
                      <span className="text-sm font-semibold text-white truncate">
                        {shift.shiftLabel}
                      </span>
                      <span className="text-xs text-slate-400">({shift.team})</span>
                    </div>

                    <p className="font-mono text-xs text-slate-300 tabular-nums">
                      {formatUtcRange(shift.startIso, shift.endIso)} | Requires:{" "}
                      {shift.requiredCertifications.join(", ")}
                    </p>
                    {shift.calloutReason && (
                      <p className="text-xs text-slate-400">{shift.calloutReason}</p>
                    )}
                  </div>

                  <Link
                    href={`/swaps?shiftId=${encodeURIComponent(shift.id)}`}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-700/25 px-3.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-700 hover:text-white active:scale-[0.98] transition"
                  >
                    Rank Replacements
                    <span className="sr-only">
                      {" "}for {shift.shiftLabel} ({formatUtcRange(shift.startIso, shift.endIso)})
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Autopilot vs. Human Gate Matrix
              </h2>
              <p className="text-xs text-slate-400">
                Strict separation of automated compliance checks and manager authority
              </p>
            </div>
            <HitlBadge mode="autopilot" />
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
              <p className="font-semibold text-emerald-300">
                Automated by ShiftPilot Engine
              </p>
              <ul className="mt-2 space-y-1.5 text-slate-300 list-disc pl-4">
                <li>RO/EN natural-language call-out and swap intake parsing</li>
                <li>
                  Bidirectional {state.policy.minRestHours}h rest-gap check across midnight boundaries
                </li>
                <li>
                  Weekly {state.policy.standardWeeklyHours}h standard /{" "}
                  {state.policy.hardMaxWeeklyHours}h legal cap validation
                </li>
                <li>
                  Deterministic ranking by 0h overtime preference and EUR cost delta
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5">
              <p className="font-semibold text-amber-300">
                Gated by Operations Manager
              </p>
              <ul className="mt-2 space-y-1.5 text-slate-300 list-disc pl-4">
                <li>Final replacement assignment confirmation and dispatch</li>
                <li>Splitting an 8h shift into two 4h sub-shifts when full coverage is blocked</li>
                <li>Escalating uncovered slots to On-Call Standby Lead</li>
                <li>Adjusting labor policy ceilings and exporting payroll CSV</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <div id="audit-section">
        <AuditOutbox />
      </div>
    </div>
  );
}
