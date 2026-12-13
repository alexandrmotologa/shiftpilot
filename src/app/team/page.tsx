"use client";

import {
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Scale,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { buildPayrollCsv, buildPayrollSummaries } from "@/lib/domain/payroll-csv";
import { useShiftStore } from "@/lib/storage/store";
import {
  CERTIFICATIONS,
  Certification,
  Operator,
  OPERATOR_STATUSES,
  OperatorStatus,
  TEAM_NAMES,
  TeamName,
} from "@/lib/storage/types";
import { triggerTextDownload } from "@/lib/utils/download";

export default function TeamAndRulesPage() {
  const { state, createOperator, updateOperator, updatePolicy } = useShiftStore();
  const summaries = useMemo(
    () => buildPayrollSummaries(state.operators, state.shifts, state.policy),
    [state.operators, state.shifts, state.policy]
  );

  // Policy form state
  const [minRestHours, setMinRestHours] = useState(state.policy.minRestHours);
  const [standardWeeklyHours, setStandardWeeklyHours] = useState(
    state.policy.standardWeeklyHours
  );
  const [hardMaxWeeklyHours, setHardMaxWeeklyHours] = useState(
    state.policy.hardMaxWeeklyHours
  );
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(
    state.policy.overtimeMultiplier
  );
  const [allowSplitShifts, setAllowSplitShifts] = useState(state.policy.allowSplitShifts);

  // New operator form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [team, setTeam] = useState<TeamName>("Support Desk");
  const [roleTitle, setRoleTitle] = useState("Operations Specialist");
  const [hourlyRateEur, setHourlyRateEur] = useState("24");
  const [selectedCerts, setSelectedCerts] = useState<Certification[]>(["L1 Support"]);

  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const toggleCert = (cert: Certification) => {
    setSelectedCerts((prev) =>
      prev.includes(cert) ? prev.filter((c) => c !== cert) : [...prev, cert]
    );
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await updatePolicy({
        minRestHours: Number(minRestHours),
        standardWeeklyHours: Number(standardWeeklyHours),
        hardMaxWeeklyHours: Number(hardMaxWeeklyHours),
        overtimeMultiplier: Number(overtimeMultiplier),
        allowSplitShifts,
      });
      setFeedback({
        type: "ok",
        text: "Labor compliance thresholds saved. Replacement ranker updated.",
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save labor policy.",
      });
    }
  };

  const handleAddOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (selectedCerts.length === 0) {
      setFeedback({
        type: "err",
        text: "Select at least one certification for the new operator.",
      });
      return;
    }

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const rate = Number(hourlyRateEur);
    if (cleanName.length < 2 || !cleanEmail.includes("@") || !Number.isFinite(rate) || rate < 5) {
      setFeedback({
        type: "err",
        text: "Provide valid full name, email address, and hourly rate (>= 5 EUR).",
      });
      return;
    }

    const newOp: Operator = {
      id: `op-${Date.now().toString(36)}`,
      fullName: cleanName,
      email: cleanEmail,
      team,
      roleTitle: roleTitle.trim() || "Shift Operator",
      hourlyRateEur: rate,
      certifications: selectedCerts,
      status: "active",
    };

    try {
      await createOperator(newOp);
      setFullName("");
      setEmail("");
      setFeedback({
        type: "ok",
        text: `Added ${newOp.fullName} to ${newOp.team}.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to add operator.",
      });
    }
  };

  const handleStatusChange = async (op: Operator, nextStatus: OperatorStatus) => {
    setFeedback(null);
    try {
      await updateOperator({ ...op, status: nextStatus });
      setFeedback({
        type: "ok",
        text: `Updated ${op.fullName} status to ${
          nextStatus === "active"
            ? "Active"
            : nextStatus === "on_leave"
            ? "On Leave"
            : "Unavailable"
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update operator status.",
      });
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildPayrollCsv(state.operators, state.shifts, state.policy);
    triggerTextDownload("shiftpilot-payroll-hours.csv", csv, "text/csv;charset=utf-8");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Operators, Certifications &amp; Labor Rules
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Configure weekly hour ceilings, rest-gap minimums, operator certifications, and export payroll CSV summaries.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="min-h-[44px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition cursor-pointer"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          Download Payroll Hours CSV
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-red-500/30 bg-red-500/10 text-red-200"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Operators Table (8 cols) */}
        <section className="lg:col-span-8 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                Active Operator Roster ({state.operators.length})
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              Cap: {state.policy.hardMaxWeeklyHours}h/wk
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Operator</th>
                  <th className="py-2.5 px-3 font-medium">Certifications</th>
                  <th className="py-2.5 px-3 font-medium">Weekly Load</th>
                  <th className="py-2.5 px-3 font-medium">Rate / Gross</th>
                  <th className="py-2.5 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {summaries.map((item) => (
                  <tr key={item.operator.id}>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-white">{item.operator.fullName}</div>
                      <div className="text-[11px] text-slate-400">
                        {item.operator.team} | {item.operator.roleTitle}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {item.operator.certifications.map((cert) => (
                          <span
                            key={cert}
                            className="whitespace-nowrap rounded border border-slate-700 bg-[#090d1a] px-1.5 py-0.5 text-[11px] text-slate-300"
                          >
                            {cert}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div className="text-slate-100">
                        {item.totalHours.toFixed(1)}h{" "}
                        {item.overtimeHours > 0 && (
                          <span className="text-amber-300">
                            (+{item.overtimeHours.toFixed(1)}h OT)
                          </span>
                        )}
                      </div>
                      <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${
                            item.totalHours > state.policy.hardMaxWeeklyHours
                              ? "bg-red-500"
                              : item.overtimeHours > 0
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              (item.totalHours / state.policy.hardMaxWeeklyHours) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div className="text-slate-200">{item.operator.hourlyRateEur} EUR/h</div>
                      <div className="text-[11px] text-slate-400">
                        Gross: {item.totalGrossPayEur.toFixed(2)} EUR
                      </div>
                    </td>
                    <td className="py-3 pl-3">
                      <select
                        aria-label={`Status for ${item.operator.fullName}`}
                        value={item.operator.status}
                        onChange={(e) =>
                          handleStatusChange(item.operator, e.target.value as OperatorStatus)
                        }
                        className="min-h-[38px] rounded-lg border border-slate-700 bg-[#090d1a] px-2 text-xs text-slate-200"
                      >
                        {OPERATOR_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status === "active"
                              ? "Active"
                              : status === "on_leave"
                              ? "On Leave"
                              : "Unavailable"}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Column: Policy Form & Add Operator Form (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Scale className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">Labor Compliance Policy</h2>
            </div>

            <form onSubmit={handleSavePolicy} className="mt-4 space-y-3 text-xs">
              <div>
                <label htmlFor="policy-min-rest" className="block text-slate-300 mb-1">
                  Minimum Daily Rest Gap (hours)
                </label>
                <input
                  id="policy-min-rest"
                  type="number"
                  min={8}
                  max={24}
                  step={0.5}
                  value={minRestHours}
                  onChange={(e) => setMinRestHours(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 font-mono text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="policy-std-week" className="block text-slate-300 mb-1">
                    Standard Weekly (h)
                  </label>
                  <input
                    id="policy-std-week"
                    type="number"
                    min={20}
                    max={48}
                    value={standardWeeklyHours}
                    onChange={(e) => setStandardWeeklyHours(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="policy-hard-cap" className="block text-slate-300 mb-1">
                    Hard Legal Cap (h)
                  </label>
                  <input
                    id="policy-hard-cap"
                    type="number"
                    min={36}
                    max={72}
                    value={hardMaxWeeklyHours}
                    onChange={(e) => setHardMaxWeeklyHours(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 font-mono text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="policy-ot-mult" className="block text-slate-300 mb-1">
                  Overtime Rate Multiplier
                </label>
                <input
                  id="policy-ot-mult"
                  type="number"
                  min={1}
                  max={3}
                  step={0.1}
                  value={overtimeMultiplier}
                  onChange={(e) => setOvertimeMultiplier(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 font-mono text-slate-100"
                />
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowSplitShifts}
                  onChange={(e) => setAllowSplitShifts(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span className="text-slate-300">Allow 4h + 4h emergency shift splitting</span>
              </label>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition cursor-pointer"
              >
                Update Compliance Rules
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Plus className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">Add Operator</h2>
            </div>

            <form onSubmit={handleAddOperator} className="mt-4 space-y-3 text-xs">
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-slate-100 placeholder:text-slate-500"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Work email"
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-slate-100 placeholder:text-slate-500"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  aria-label="Team"
                  value={team}
                  onChange={(e) => setTeam(e.target.value as TeamName)}
                  className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-2.5 text-slate-100"
                >
                  {TEAM_NAMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={hourlyRateEur}
                  onChange={(e) => setHourlyRateEur(e.target.value)}
                  placeholder="EUR/h"
                  className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 font-mono text-slate-100"
                />
              </div>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Role title"
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-slate-100 placeholder:text-slate-500"
              />

              <div>
                <span className="block text-slate-300 mb-1.5">Certifications</span>
                <div className="flex flex-wrap gap-1.5">
                  {CERTIFICATIONS.map((cert) => {
                    const active = selectedCerts.includes(cert);
                    return (
                      <button
                        key={cert}
                        type="button"
                        onClick={() => toggleCert(cert)}
                        className={`min-h-[34px] rounded-md border px-2 text-[11px] font-medium cursor-pointer transition ${
                          active
                            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-700 bg-[#090d1a] text-slate-400"
                        }`}
                      >
                        {cert}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-600 hover:text-white active:scale-[0.98] transition cursor-pointer"
              >
                Add to Roster
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
