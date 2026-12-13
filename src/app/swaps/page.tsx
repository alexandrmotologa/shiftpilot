"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  PhoneForwarded,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Split,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ActionLoader } from "@/components/shared/ActionLoader";
import { HitlBadge } from "@/components/shared/HitlBadge";
import { rankReplacementsForShift } from "@/lib/domain/ranker";
import { buildShiftIcs } from "@/lib/domain/roster-ics";
import { useShiftStore } from "@/lib/storage/store";
import { ParsedCallOut } from "@/lib/storage/types";
import { formatUtcRange, triggerTextDownload } from "@/lib/utils/download";

const QUICK_SCENARIOS = [
  {
    label: "RO Sick Call: Andrei 08:00-16:00",
    text: "Andrei nu poate veni maine pe tura 08:00-16:00, are febra",
  },
  {
    label: "EN Swap: Maria Friday Night",
    text: "Maria Popa requests a swap for Friday night shift 00:00-08:00 due to family commitment",
  },
  {
    label: "RO Delay: Ioana Morning",
    text: "Ioana nu poate ajunge miercuri pe tura de dimineata, intarziere transport",
  },
];

function SwapsWorkspaceContent() {
  const searchParams = useSearchParams();
  const queryShiftId = searchParams.get("shiftId");
  const {
    state,
    byok,
    reportCallout,
    assignReplacement,
    splitShift,
    escalateShift,
    restoreShiftCoverage,
  } = useShiftStore();

  const defaultShiftId = useMemo(() => {
    if (queryShiftId && state.shifts.some((s) => s.id === queryShiftId)) {
      return queryShiftId;
    }
    const open = state.shifts.find(
      (s) => s.status === "uncovered" || s.status === "swap_requested"
    );
    return open?.id ?? state.shifts[0]?.id ?? "";
  }, [queryShiftId, state.shifts]);

  const [manualShiftId, setManualShiftId] = useState<string | null>(null);
  const selectedShiftId = useMemo(() => {
    if (manualShiftId && state.shifts.some((s) => s.id === manualShiftId)) {
      return manualShiftId;
    }
    return defaultShiftId;
  }, [manualShiftId, state.shifts, defaultShiftId]);

  const [intakeText, setIntakeText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParsedCallOut | null>(null);
  const [showExcluded, setShowExcluded] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const targetShift = useMemo(
    () => state.shifts.find((s) => s.id === selectedShiftId) ?? null,
    [state.shifts, selectedShiftId]
  );

  const ranking = useMemo(() => {
    if (!targetShift) return null;
    return rankReplacementsForShift(
      targetShift,
      state.operators,
      state.shifts,
      state.policy
    );
  }, [targetShift, state.operators, state.shifts, state.policy]);

  const handleParseAndLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = intakeText.trim();
    if (trimmed.length < 3) {
      setFeedback({
        type: "err",
        text: "Enter at least 3 characters describing the shift call-out or swap.",
      });
      return;
    }

    setParsing(true);
    setFeedback(null);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (byok.provider !== "auto") {
        headers["x-ai-provider"] = byok.provider;
      }
      if (byok.apiKey.trim()) {
        headers["x-ai-key"] = byok.apiKey.trim();
      }

      const res = await fetch("/api/ai/parse-callout", {
        method: "POST",
        headers,
        body: JSON.stringify({
          text: trimmed,
          operators: state.operators,
          shifts: state.shifts,
          weekStartIso: state.weekStartIso,
          referenceDateIso: new Date().toISOString(),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        parsed?: ParsedCallOut;
        error?: string;
      };
      if (!res.ok || !data.parsed) {
        throw new Error(data.error || "Unable to parse call-out text.");
      }

      setParsedResult(data.parsed);

      if (data.parsed.shiftId) {
        setManualShiftId(data.parsed.shiftId);
        const matched = state.shifts.find((s) => s.id === data.parsed?.shiftId);
        if (matched && matched.status === "covered") {
          await reportCallout({
            shiftId: matched.id,
            reason: data.parsed.reason,
            intent: data.parsed.intent,
            actor: data.parsed.operatorNameGuess ?? "Operations Intake",
          });
          setFeedback({
            type: "ok",
            text: `Parsed (${data.parsed.source}) and flagged ${matched.shiftLabel} as ${
              data.parsed.intent === "swap" ? "Swap Requested" : "Uncovered"
            }. Select a compliant replacement below.`,
          });
        } else {
          setFeedback({
            type: "ok",
            text: `Parsed (${data.parsed.source}) and matched ${matched?.shiftLabel ?? "shift"}. Review compliant candidates below.`,
          });
        }
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Call-out parsing failed.",
      });
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmReplacement = async (operatorId: string, operatorName: string) => {
    if (!targetShift) return;
    setMutating(true);
    setFeedback(null);
    try {
      await assignReplacement({
        shiftId: targetShift.id,
        replacementOperatorId: operatorId,
        managerName: "Operations Manager",
      });
      setFeedback({
        type: "ok",
        text: `Confirmed ${operatorName} on ${targetShift.shiftLabel}. Audit log and outbox updated.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Assignment failed compliance check.",
      });
    } finally {
      setMutating(false);
    }
  };

  const handleSplitShift = async () => {
    if (!targetShift) return;
    setMutating(true);
    setFeedback(null);
    try {
      await splitShift({
        shiftId: targetShift.id,
        managerName: "Operations Manager",
      });
      setManualShiftId(`${targetShift.id}-a`);
      setFeedback({
        type: "ok",
        text: `Split ${targetShift.shiftLabel} into Part A and Part B for separate compliant coverage.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Unable to split shift.",
      });
    } finally {
      setMutating(false);
    }
  };

  const handleEscalate = async () => {
    if (!targetShift) return;
    setMutating(true);
    setFeedback(null);
    try {
      await escalateShift({
        shiftId: targetShift.id,
        managerName: "Operations Manager",
        note: "Escalated from Replacement Optimizer",
      });
      setFeedback({
        type: "ok",
        text: `Escalated ${targetShift.shiftLabel} to On-Call Duty Lead and queued SMS alert.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Unable to escalate shift.",
      });
    } finally {
      setMutating(false);
    }
  };

  const handleRestoreCoverage = async () => {
    if (!targetShift) return;
    setMutating(true);
    setFeedback(null);
    try {
      await restoreShiftCoverage({
        shiftId: targetShift.id,
        managerName: "Operations Manager",
      });
      setFeedback({
        type: "ok",
        text: `Restored original operator assignment on ${targetShift.shiftLabel}.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Unable to restore original coverage.",
      });
    } finally {
      setMutating(false);
    }
  };

  const handleDownloadShiftIcs = () => {
    if (!targetShift) return;
    const ics = buildShiftIcs([targetShift], state.operators, `ShiftPilot - ${targetShift.shiftLabel}`);
    triggerTextDownload(`${targetShift.id}.ics`, ics, "text/calendar;charset=utf-8");
  };

  const assignedOperator = targetShift?.assignedOperatorId
    ? state.operators.find((op) => op.id === targetShift.assignedOperatorId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Call-Out Intake &amp; Replacement Optimizer
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Parse Romanian or English disruption messages, verify {state.policy.minRestHours}h rest and{" "}
            {state.policy.hardMaxWeeklyHours}h weekly caps, and approve cost-ranked replacements.
          </p>
        </div>
        <HitlBadge mode="human_gate" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Intake Form & Slot Picker (5 cols) */}
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] space-y-4">
          <div className="border-b border-slate-800/80 pb-3">
            <h2 className="text-base font-semibold text-white">Natural-Language Intake (RO / EN)</h2>
            <p className="text-xs text-slate-400">
              Start with a fresh call-out message or load a sample scenario
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_SCENARIOS.map((scenario) => (
              <button
                key={scenario.label}
                type="button"
                onClick={() => setIntakeText(scenario.text)}
                className="min-h-[38px] whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#090d1a] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-emerald-500/50 hover:text-white active:scale-[0.98] transition cursor-pointer"
              >
                {scenario.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleParseAndLog} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="callout-textarea" className="text-xs font-medium text-slate-300">
                  Operator Call-Out or Swap Message
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {intakeText.length} / 1000
                </span>
              </div>
              <textarea
                id="callout-textarea"
                rows={4}
                maxLength={1000}
                value={intakeText}
                onChange={(e) => setIntakeText(e.target.value)}
                placeholder='Example: "Andrei nu poate veni maine pe tura 08:00-16:00, are febra"'
                className="w-full rounded-xl border border-slate-700 bg-[#090d1a] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              />
            </div>

            <button
              type="submit"
              disabled={parsing}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 whitespace-nowrap flex-shrink-0 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {parsing ? (
                <ActionLoader label="Parsing RO/EN message..." />
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Parse Call-Out &amp; Rank Replacements
                </>
              )}
            </button>
          </form>

          {parsedResult && (
            <div className="rounded-xl border border-slate-800 bg-[#090d1a] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300">Extracted Intake Fields</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {parsedResult.source} | {parsedResult.detectedLanguage.toUpperCase()} |{" "}
                  {Math.round(parsedResult.confidence * 100)}%
                </span>
              </div>
              <p className="text-slate-300">
                Operator: <span className="text-white font-medium">{parsedResult.operatorNameGuess ?? "Unspecified"}</span>
              </p>
              <p className="text-slate-300">
                Intent:{" "}
                <span className="text-white font-medium">
                  {parsedResult.intent === "swap" ? "Shift Swap Request" : "Unplanned Call-Out"}
                </span>{" "}
                | Reason: <span className="text-slate-200">{parsedResult.reason}</span>
              </p>
              {parsedResult.fallbackReason && (
                <p className="text-amber-300 pt-1">
                  {parsedResult.fallbackReason}
                </p>
              )}
            </div>
          )}

          <div className="border-t border-slate-800/80 pt-3">
            <label htmlFor="manual-shift-select" className="block text-xs font-medium text-slate-300 mb-1.5">
              Or Inspect Any Shift Slot Directly
            </label>
            <select
              id="manual-shift-select"
              value={selectedShiftId}
              onChange={(e) => setManualShiftId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090d1a] px-3 text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {state.shifts.map((shift) => {
                const op = state.operators.find((o) => o.id === shift.assignedOperatorId);
                const statusTag =
                  shift.status === "uncovered"
                    ? "UNCOVERED"
                    : shift.status === "swap_requested"
                    ? "SWAP"
                    : shift.status === "escalated"
                    ? "ESCALATED"
                    : op?.fullName ?? "Covered";
                return (
                  <option key={shift.id} value={shift.id}>
                    [{statusTag}] {shift.team} - {shift.shiftLabel} ({formatUtcRange(shift.startIso, shift.endIso)})
                  </option>
                );
              })}
            </select>
          </div>
        </section>

        {/* Right: Target Shift + Compliant Ranking + Exclusion Audit (7 cols) */}
        <section className="lg:col-span-7 space-y-5">
          {feedback && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
                feedback.type === "ok"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-red-500/30 bg-red-500/10 text-red-200"
              }`}
            >
              {feedback.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {targetShift && ranking && (
            <>
              {/* Target Shift Summary & Contingency Actions */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`whitespace-nowrap flex-shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          targetShift.status === "covered"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : targetShift.status === "swap_requested"
                            ? "bg-amber-500/20 text-amber-300"
                            : targetShift.status === "escalated"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-red-500/20 text-red-300"
                        }`}
                      >
                        {targetShift.status === "covered"
                          ? "Covered"
                          : targetShift.status === "swap_requested"
                          ? "Swap Requested"
                          : targetShift.status === "escalated"
                          ? "Escalated"
                          : "Uncovered"}
                      </span>
                      <h2 className="text-lg font-semibold text-white">
                        {targetShift.shiftLabel}
                      </h2>
                      <span className="text-xs text-slate-400">({targetShift.team})</span>
                    </div>

                    <p className="font-mono text-xs text-slate-300 tabular-nums">
                      {formatUtcRange(targetShift.startIso, targetShift.endIso)} |{" "}
                      {targetShift.durationHours}h | Required:{" "}
                      <span className="text-emerald-300">
                        {targetShift.requiredCertifications.join(", ")}
                      </span>
                    </p>

                    {assignedOperator && (
                      <p className="text-xs text-slate-300">
                        Currently Assigned:{" "}
                        <span className="font-medium text-white">
                          {assignedOperator.fullName}
                        </span>
                      </p>
                    )}
                    {targetShift.calloutReason && (
                      <p className="text-xs text-amber-200/90">
                        Disruption Note: {targetShift.calloutReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 flex-shrink-0">
                    {targetShift.status !== "covered" && targetShift.previousOperatorId && (
                      <button
                        type="button"
                        disabled={mutating}
                        onClick={handleRestoreCoverage}
                        className="min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Restore Original
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadShiftIcs}
                      className="min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-xs font-medium text-slate-200 hover:border-slate-500 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      .ICS
                    </button>
                    {state.policy.allowSplitShifts &&
                      targetShift.durationHours >= 4 &&
                      targetShift.shiftType !== "split" && (
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={handleSplitShift}
                          className="min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-xs font-medium text-slate-200 hover:border-amber-500/50 cursor-pointer disabled:opacity-50"
                        >
                          <Split className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                          Split 4h+4h
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={mutating}
                      onClick={handleEscalate}
                      className="min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-red-500/30 bg-red-500/10 px-3 text-xs font-medium text-red-200 hover:bg-red-500/20 cursor-pointer disabled:opacity-50"
                    >
                      <PhoneForwarded className="h-3.5 w-3.5" aria-hidden="true" />
                      Escalate
                    </button>
                  </div>
                </div>
              </div>

              {/* Ranked Compliant Replacements */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-white">
                      Compliant Replacements ({ranking.compliant.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-400">
                    Sorted by 0h OT preference, EUR cost, and rest margin
                  </span>
                </div>

                {ranking.compliant.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                    No single operator satisfies all certification, 11h rest, and 48h weekly cap rules for this slot. Use <strong>Split 4h+4h</strong> or <strong>Escalate</strong> above.
                  </div>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {ranking.compliant.map((candidate, index) => (
                      <li
                        key={candidate.operator.id}
                        className={`rounded-xl border p-4 transition ${
                          index === 0
                            ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                            : "border-slate-800 bg-[#090d1a]"
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="whitespace-nowrap flex-shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                                #{index + 1} {index === 0 ? "Best Fit" : "Compliant"}
                              </span>
                              <span className="text-sm font-semibold text-white">
                                {candidate.operator.fullName}
                              </span>
                              <span className="text-xs text-slate-400">
                                ({candidate.operator.team} - {candidate.operator.roleTitle})
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-slate-300">
                              <span>
                                Hours: {candidate.weeklyHoursBefore.toFixed(1)}h -&gt;{" "}
                                <strong className="text-white">
                                  {candidate.weeklyHoursAfter.toFixed(1)}h
                                </strong>
                              </span>
                              <span>Rest: {candidate.adjacentShiftSummary}</span>
                              <span>
                                Shift Cost:{" "}
                                <strong className="text-white">
                                  {candidate.totalShiftCostEur.toFixed(2)} EUR
                                </strong>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`whitespace-nowrap flex-shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                                  candidate.overtimeCostDeltaEur === 0
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-amber-500/15 text-amber-300"
                                }`}
                              >
                                {candidate.overtimeCostDeltaEur === 0
                                  ? "+0.00 EUR Overtime Delta"
                                  : `+${candidate.overtimeCostDeltaEur.toFixed(2)} EUR Overtime (${candidate.overtimeHoursAdded.toFixed(1)}h @ ${state.policy.overtimeMultiplier}x)`}
                              </span>
                              {candidate.operator.certifications.map((cert) => (
                                <span
                                  key={cert}
                                  className="whitespace-nowrap flex-shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300"
                                >
                                  {cert}
                                </span>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() =>
                              handleConfirmReplacement(
                                candidate.operator.id,
                                candidate.operator.fullName
                              )
                            }
                            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                          >
                            Confirm Assignment &amp; Dispatch
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Transparent Disqualification Breakdown */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
                <button
                  type="button"
                  onClick={() => setShowExcluded((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-red-400" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-white">
                      Excluded by Policy ({ranking.excluded.length})
                    </h3>
                  </div>
                  {showExcluded ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showExcluded && (
                  <ul className="mt-4 space-y-2.5">
                    {ranking.excluded.map((item) => (
                      <li
                        key={item.operator.id}
                        className="rounded-xl border border-slate-800/80 bg-[#090d1a] px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-200">
                            {item.operator.fullName}{" "}
                            <span className="text-xs text-slate-400">({item.operator.team})</span>
                          </span>
                          <span className="font-mono text-xs tabular-nums text-slate-400">
                            {item.weeklyHoursBefore.toFixed(1)}h this week
                          </span>
                        </div>
                        <ul className="mt-1.5 space-y-1">
                          {item.rejectionReasons.map((reason, idx) => (
                            <li key={`${reason.code}-${idx}`} className="text-xs text-red-300">
                              - {reason.message}
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function SwapsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-6">
          <ActionLoader label="Loading replacement optimizer..." />
        </div>
      }
    >
      <SwapsWorkspaceContent />
    </Suspense>
  );
}
