import {
  CandidateEvaluation,
  LaborPolicy,
  Operator,
  RankedReplacementResult,
  ShiftSlot,
} from "../storage/types";
import { evaluateOperatorForShift } from "./compliance";

function compareCompliant(a: CandidateEvaluation, b: CandidateEvaluation): number {
  if (a.overtimeHoursAdded !== b.overtimeHoursAdded) {
    return a.overtimeHoursAdded - b.overtimeHoursAdded;
  }
  if (a.totalShiftCostEur !== b.totalShiftCostEur) {
    return a.totalShiftCostEur - b.totalShiftCostEur;
  }
  if (a.restMarginHours !== b.restMarginHours) {
    return b.restMarginHours - a.restMarginHours;
  }
  if (a.weeklyHoursBefore !== b.weeklyHoursBefore) {
    return a.weeklyHoursBefore - b.weeklyHoursBefore;
  }
  return a.operator.fullName.localeCompare(b.operator.fullName);
}

function compareExcluded(a: CandidateEvaluation, b: CandidateEvaluation): number {
  const aIsCalloutOrigin = a.rejectionReasons.some((r) => r.code === "callout_origin");
  const bIsCalloutOrigin = b.rejectionReasons.some((r) => r.code === "callout_origin");
  if (aIsCalloutOrigin !== bIsCalloutOrigin) {
    return aIsCalloutOrigin ? 1 : -1;
  }
  if (a.rejectionReasons.length !== b.rejectionReasons.length) {
    return a.rejectionReasons.length - b.rejectionReasons.length;
  }
  return a.operator.fullName.localeCompare(b.operator.fullName);
}

export function rankReplacementsForShift(
  targetShift: ShiftSlot,
  operators: Operator[],
  allShifts: ShiftSlot[],
  policy: LaborPolicy,
  nowIso: string = new Date().toISOString()
): RankedReplacementResult {
  const evaluations = operators.map((op) =>
    evaluateOperatorForShift(op, targetShift, allShifts, policy)
  );

  const compliant = evaluations.filter((item) => item.eligible).sort(compareCompliant);
  const excluded = evaluations.filter((item) => !item.eligible).sort(compareExcluded);

  return {
    targetShift,
    compliant,
    excluded,
    evaluatedAt: nowIso,
  };
}
