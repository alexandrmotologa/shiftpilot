"use client";

import { Calendar, Download, FileSpreadsheet, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { buildPayrollCsv, buildPayrollSummaries } from "@/lib/domain/payroll-csv";
import { buildShiftIcs } from "@/lib/domain/roster-ics";
import { useShiftStore } from "@/lib/storage/store";
import { ShiftSlot, TEAM_NAMES } from "@/lib/storage/types";
import { formatUtcClock, formatUtcDateShort, triggerTextDownload } from "@/lib/utils/download";

export default function RosterPage() {
  const { state } = useShiftStore();
  const [teamFilter, setTeamFilter] = useState<string>("All");

  const operatorsById = useMemo(
    () => new Map(state.operators.map((op) => [op.id, op])),
    [state.operators]
  );

  const overtimeByOperatorId = useMemo(() => {
    const summaries = buildPayrollSummaries(state.operators, state.shifts, state.policy);
    return new Map(summaries.map((s) => [s.operator.id, s.overtimeHours]));
  }, [state.operators, state.shifts, state.policy]);

  const weekDays = useMemo(() => {
    const startMs = Date.parse(state.weekStartIso);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(startMs + index * 24 * 3600 * 1000);
      return {
        offset: index,
        isoDate: date.toISOString().slice(0, 10),
        label: date.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "2-digit",
          month: "short",
          timeZone: "UTC",
        }),
      };
    });
  }, [state.weekStartIso]);

  const filteredShifts = useMemo(() => {
    if (teamFilter === "All") return state.shifts;
    return state.shifts.filter((s) => s.team === teamFilter);
  }, [state.shifts, teamFilter]);

  const shiftsByDay = useMemo(() => {
    const weekStartMs = Date.parse(state.weekStartIso);
    const map = new Map<number, ShiftSlot[]>();
    for (let i = 0; i < 7; i++) map.set(i, []);

    for (const shift of filteredShifts) {
      const dayIdx = Math.min(
        6,
        Math.max(0, Math.floor((Date.parse(shift.startIso) - weekStartMs) / (24 * 3600 * 1000)))
      );
      map.get(dayIdx)?.push(shift);
    }
    return map;
  }, [filteredShifts, state.weekStartIso]);

  const handleExportWeeklyIcs = () => {
    const ics = buildShiftIcs(filteredShifts, state.operators, `ShiftPilot Roster (${teamFilter})`);
    triggerTextDownload("shiftpilot-weekly-roster.ics", ics, "text/calendar;charset=utf-8");
  };

  const handleExportSingleIcs = (shift: ShiftSlot) => {
    const ics = buildShiftIcs([shift], state.operators, `ShiftPilot - ${shift.shiftLabel}`);
    triggerTextDownload(`${shift.id}.ics`, ics, "text/calendar;charset=utf-8");
  };

  const handleExportPayrollCsv = () => {
    const csv = buildPayrollCsv(state.operators, state.shifts, state.policy);
    triggerTextDownload("shiftpilot-payroll-hours.csv", csv, "text/csv;charset=utf-8");
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            7-Day Visual Shift Roster
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Weekly 24/7 coverage timeline with uncovered alerts, RFC 5545 .ICS downloads, A4 printable layout, and payroll hours CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter roster by team"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-700 bg-[#0e1223] px-3 text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <option value="All">All Teams ({state.shifts.length})</option>
            {TEAM_NAMES.map((team) => (
              <option key={team} value={team}>
                {team}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportWeeklyIcs}
            className="min-h-[44px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#0e1223] px-3.5 text-xs font-medium text-slate-200 hover:border-emerald-500/50 hover:text-white active:scale-[0.98] transition cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Export .ICS
          </button>

          <button
            type="button"
            onClick={handleExportPayrollCsv}
            className="min-h-[44px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#0e1223] px-3.5 text-xs font-medium text-slate-200 hover:border-emerald-500/50 hover:text-white active:scale-[0.98] transition cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-[0.98] transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print A4 Sheet
          </button>
        </div>
      </div>

      {/* Print-Only Header */}
      <div className="print-only mb-4 border-b border-slate-300 pb-3">
        <h1 className="text-xl font-bold text-slate-900">
          ShiftPilot Weekly Operations Roster ({teamFilter})
        </h1>
        <p className="text-xs text-slate-600">
          Rest rule: minimum {state.policy.minRestHours}h between shifts | Weekly cap:{" "}
          {state.policy.standardWeeklyHours}h standard / {state.policy.hardMaxWeeklyHours}h hard max
        </p>
      </div>

      {/* Desktop 7-Day Timeline Table */}
      <div className="hidden md:block rounded-2xl border border-white/[0.08] bg-[#0e1223] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] print-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-300">
                {weekDays.map((day) => (
                  <th key={day.isoDate} className="w-[14.285%] px-2.5 py-3 align-top">
                    <div className="text-white print:text-slate-900">{day.label}</div>
                    <div className="font-mono text-[11px] font-normal text-slate-400">
                      {day.isoDate}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {weekDays.map((day) => {
                  const dayShifts = shiftsByDay.get(day.offset) ?? [];
                  return (
                    <td key={day.isoDate} className="align-top p-2 border-r border-slate-800/50 last:border-r-0">
                      <div className="space-y-2.5">
                        {dayShifts.map((shift) => {
                          const op = shift.assignedOperatorId
                            ? operatorsById.get(shift.assignedOperatorId)
                            : null;
                          const opOvertimeHours = op
                            ? overtimeByOperatorId.get(op.id) ?? 0
                            : 0;
                          const isOpen =
                            shift.status === "uncovered" ||
                            shift.status === "swap_requested" ||
                            shift.status === "escalated";

                          return (
                            <div
                              key={shift.id}
                              className={`rounded-xl border p-2.5 text-xs space-y-1.5 print-surface ${
                                shift.status === "uncovered"
                                  ? "border-red-500/40 bg-red-500/10"
                                  : shift.status === "swap_requested"
                                  ? "border-amber-500/40 bg-amber-500/10"
                                  : shift.status === "escalated"
                                  ? "border-sky-500/40 bg-sky-500/10"
                                  : "border-slate-800 bg-[#090d1a]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-[11px] font-semibold text-slate-300 tabular-nums print:text-slate-800">
                                  {formatUtcClock(shift.startIso)}-{formatUtcClock(shift.endIso)}
                                </span>
                                {op && opOvertimeHours > 0 && (
                                  <span
                                    title={`Operator has ${opOvertimeHours.toFixed(1)}h weekly overtime`}
                                    className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[10px] text-amber-300 whitespace-nowrap flex-shrink-0"
                                  >
                                    OT {opOvertimeHours.toFixed(0)}h
                                  </span>
                                )}
                              </div>

                              <div className="font-medium text-white truncate print:text-slate-900" title={shift.shiftLabel}>
                                {shift.shiftLabel}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {shift.team}
                              </div>

                              <div className="pt-1 border-t border-slate-800/70">
                                {op ? (
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-medium text-emerald-300 truncate print:text-slate-900">
                                      {op.fullName}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleExportSingleIcs(shift)}
                                      title="Download .ICS for this shift"
                                      aria-label={`Download ICS for ${shift.shiftLabel} (${formatUtcDateShort(shift.startIso)} ${formatUtcClock(shift.startIso)})`}
                                      className="no-print rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer flex-shrink-0"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <Link
                                    href={`/swaps?shiftId=${encodeURIComponent(shift.id)}`}
                                    className="no-print inline-block font-semibold text-red-300 hover:underline"
                                  >
                                    {shift.status === "swap_requested"
                                      ? "Review Swap"
                                      : shift.status === "escalated"
                                      ? "Escalated"
                                      : isOpen
                                      ? "Fill Slot"
                                      : "Unassigned"}
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Day-by-Day Cards */}
      <div className="md:hidden space-y-4">
        {weekDays.map((day) => {
          const dayShifts = shiftsByDay.get(day.offset) ?? [];
          return (
            <section
              key={day.isoDate}
              className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h2 className="text-sm font-semibold text-white">{day.label}</h2>
                <span className="font-mono text-xs text-slate-400">{day.isoDate}</span>
              </div>
              <div className="space-y-2.5">
                {dayShifts.map((shift) => {
                  const op = shift.assignedOperatorId
                    ? operatorsById.get(shift.assignedOperatorId)
                    : null;
                  const opOvertimeHours = op ? overtimeByOperatorId.get(op.id) ?? 0 : 0;
                  return (
                    <div
                      key={shift.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        shift.status === "uncovered"
                          ? "border-red-500/40 bg-red-500/10"
                          : shift.status === "swap_requested"
                          ? "border-amber-500/40 bg-amber-500/10"
                          : shift.status === "escalated"
                          ? "border-sky-500/40 bg-sky-500/10"
                          : "border-slate-800 bg-[#090d1a]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`whitespace-nowrap flex-shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              shift.status === "covered"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : shift.status === "swap_requested"
                                ? "bg-amber-500/20 text-amber-300"
                                : shift.status === "escalated"
                                ? "bg-sky-500/20 text-sky-300"
                                : "bg-red-500/20 text-red-300"
                            }`}
                          >
                            {shift.status === "covered"
                              ? "Covered"
                              : shift.status === "swap_requested"
                              ? "Swap"
                              : shift.status === "escalated"
                              ? "Escalated"
                              : "Uncovered"}
                          </span>
                          <span className="text-sm font-medium text-white truncate">
                            {shift.shiftLabel}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-slate-300 tabular-nums flex-shrink-0">
                          {formatUtcClock(shift.startIso)}-{formatUtcClock(shift.endIso)}
                        </span>
                      </div>

                      {shift.calloutReason && (
                        <p className="text-xs text-slate-300">{shift.calloutReason}</p>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-400">{shift.team}</span>
                        {op ? (
                          <div className="flex items-center gap-2">
                            {opOvertimeHours > 0 && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                OT {opOvertimeHours.toFixed(0)}h
                              </span>
                            )}
                            <span className="text-xs font-medium text-emerald-300">
                              {op.fullName}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleExportSingleIcs(shift)}
                              aria-label={`Download ICS for ${shift.shiftLabel} mobile (${formatUtcDateShort(shift.startIso)} ${formatUtcClock(shift.startIso)})`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-700 bg-[#0e1223] text-slate-300 hover:text-white cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <Link
                            href={`/swaps?shiftId=${encodeURIComponent(shift.id)}`}
                            className="min-h-[44px] inline-flex items-center whitespace-nowrap flex-shrink-0 rounded-lg bg-red-500/20 px-3 text-xs font-semibold text-red-200"
                          >
                            Assign Replacement
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
