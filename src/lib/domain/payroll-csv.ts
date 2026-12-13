import { LaborPolicy, Operator, ShiftSlot } from "../storage/types";
import { sanitizeCsvCell } from "../utils/csv";
import { getOperatorShifts, getShiftDurationHours } from "./compliance";

export interface OperatorPayrollSummary {
  operator: Operator;
  shiftCount: number;
  totalHours: number;
  regularHours: number;
  overtimeHours: number;
  regularPayEur: number;
  overtimePayEur: number;
  totalGrossPayEur: number;
  complianceStatus: "Compliant" | "Overtime Active" | "Over Legal Cap" | "On Leave";
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildPayrollSummaries(
  operators: Operator[],
  shifts: ShiftSlot[],
  policy: LaborPolicy
): OperatorPayrollSummary[] {
  return operators.map((operator) => {
    const assigned = getOperatorShifts(operator.id, shifts);
    const totalHours = round2(
      assigned.reduce((sum, shift) => sum + getShiftDurationHours(shift), 0)
    );
    const regularHours = round2(Math.min(totalHours, policy.standardWeeklyHours));
    const overtimeHours = round2(Math.max(0, totalHours - policy.standardWeeklyHours));
    const regularPayEur = round2(regularHours * operator.hourlyRateEur);
    const overtimePayEur = round2(
      overtimeHours * operator.hourlyRateEur * policy.overtimeMultiplier
    );
    const totalGrossPayEur = round2(regularPayEur + overtimePayEur);

    let complianceStatus: OperatorPayrollSummary["complianceStatus"] = "Compliant";
    if (operator.status === "on_leave") {
      complianceStatus = "On Leave";
    } else if (totalHours > policy.hardMaxWeeklyHours) {
      complianceStatus = "Over Legal Cap";
    } else if (overtimeHours > 0) {
      complianceStatus = "Overtime Active";
    }

    return {
      operator,
      shiftCount: assigned.length,
      totalHours,
      regularHours,
      overtimeHours,
      regularPayEur,
      overtimePayEur,
      totalGrossPayEur,
      complianceStatus,
    };
  });
}

export function buildPayrollCsv(
  operators: Operator[],
  shifts: ShiftSlot[],
  policy: LaborPolicy
): string {
  const headers = [
    "Operator ID",
    "Full Name",
    "Team",
    "Role",
    "Certifications",
    "Scheduled Shifts",
    "Regular Hours",
    `Overtime Hours (${policy.overtimeMultiplier}x)`,
    "Total Hours",
    "Hourly Rate (EUR)",
    "Regular Pay (EUR)",
    "Overtime Pay (EUR)",
    "Total Gross Pay (EUR)",
    "Compliance Status",
  ];

  const rows = buildPayrollSummaries(operators, shifts, policy).map((summary) => [
    summary.operator.id,
    summary.operator.fullName,
    summary.operator.team,
    summary.operator.roleTitle,
    summary.operator.certifications.join(" | "),
    summary.shiftCount,
    summary.regularHours.toFixed(2),
    summary.overtimeHours.toFixed(2),
    summary.totalHours.toFixed(2),
    summary.operator.hourlyRateEur.toFixed(2),
    summary.regularPayEur.toFixed(2),
    summary.overtimePayEur.toFixed(2),
    summary.totalGrossPayEur.toFixed(2),
    summary.complianceStatus,
  ]);

  const csvLines = [headers, ...rows].map((row) =>
    row.map((cell) => sanitizeCsvCell(cell)).join(",")
  );
  return `${csvLines.join("\r\n")}\r\n`;
}
