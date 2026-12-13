import {
  CandidateEvaluation,
  ExclusionReason,
  LaborPolicy,
  Operator,
  ShiftSlot,
} from "../storage/types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatShiftWindowShort(shift: ShiftSlot): string {
  const start = new Date(shift.startIso);
  const end = new Date(shift.endIso);
  const day = start.toLocaleDateString("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
  const startClock = `${String(start.getUTCHours()).padStart(2, "0")}:${String(
    start.getUTCMinutes()
  ).padStart(2, "0")}`;
  const endClock = `${String(end.getUTCHours()).padStart(2, "0")}:${String(
    end.getUTCMinutes()
  ).padStart(2, "0")}`;
  return `${day} ${shift.shiftLabel} (${startClock}-${endClock})`;
}

export function getShiftDurationHours(shift: Pick<ShiftSlot, "startIso" | "endIso" | "durationHours">): number {
  const startMs = Date.parse(shift.startIso);
  const endMs = Date.parse(shift.endIso);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return round2((endMs - startMs) / 3600000);
  }
  return round2(shift.durationHours);
}

export function getOperatorShifts(
  operatorId: string,
  shifts: ShiftSlot[],
  excludeShiftId?: string
): ShiftSlot[] {
  return shifts
    .filter(
      (shift) =>
        shift.id !== excludeShiftId &&
        shift.assignedOperatorId === operatorId &&
        shift.status !== "uncovered"
    )
    .sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));
}

export function computeWeeklyHours(
  operatorId: string,
  shifts: ShiftSlot[],
  excludeShiftId?: string
): number {
  const assigned = getOperatorShifts(operatorId, shifts, excludeShiftId);
  const total = assigned.reduce((acc, shift) => acc + getShiftDurationHours(shift), 0);
  return round2(total);
}

export function evaluateOperatorForShift(
  operator: Operator,
  targetShift: ShiftSlot,
  allShifts: ShiftSlot[],
  policy: LaborPolicy
): CandidateEvaluation {
  const rejectionReasons: ExclusionReason[] = [];

  if (operator.status === "on_leave") {
    rejectionReasons.push({
      code: "on_leave",
      message: "Operator is currently on leave.",
    });
  } else if (operator.status === "unavailable") {
    rejectionReasons.push({
      code: "unavailable",
      message: "Operator is marked unavailable for replacement duty.",
    });
  }

  if (
    targetShift.previousOperatorId === operator.id ||
    targetShift.assignedOperatorId === operator.id
  ) {
    rejectionReasons.push({
      code: "callout_origin",
      message: "Operator reported unavailability for this shift.",
    });
  }

  const missingCerts = targetShift.requiredCertifications.filter(
    (cert) => !operator.certifications.includes(cert)
  );
  if (missingCerts.length > 0) {
    rejectionReasons.push({
      code: "missing_certification",
      message: `Missing required certification: ${missingCerts.join(", ")}.`,
    });
  }

  const targetStartMs = Date.parse(targetShift.startIso);
  const targetEndMs = Date.parse(targetShift.endIso);
  const targetDuration = getShiftDurationHours(targetShift);

  const existingShifts = getOperatorShifts(operator.id, allShifts, targetShift.id);

  let minGapHours: number | null = null;
  let closestSummary = "No adjacent shifts in active week";

  for (const existing of existingShifts) {
    const existingStartMs = Date.parse(existing.startIso);
    const existingEndMs = Date.parse(existing.endIso);

    if (existingStartMs < targetEndMs && targetStartMs < existingEndMs) {
      rejectionReasons.push({
        code: "shift_overlap",
        message: `Overlaps existing shift ${formatShiftWindowShort(existing)}.`,
      });
      minGapHours = 0;
      closestSummary = `Overlaps ${formatShiftWindowShort(existing)}`;
      continue;
    }

    if (existingEndMs <= targetStartMs) {
      const gapBefore = round2((targetStartMs - existingEndMs) / 3600000);
      if (minGapHours === null || gapBefore < minGapHours) {
        minGapHours = gapBefore;
        closestSummary = `${gapBefore.toFixed(1)}h rest after ${formatShiftWindowShort(existing)}`;
      }
      if (gapBefore < policy.minRestHours) {
        rejectionReasons.push({
          code: "insufficient_rest_before",
          message: `Only ${gapBefore.toFixed(1)}h rest after ${formatShiftWindowShort(existing)} (minimum ${policy.minRestHours}h required).`,
        });
      }
    } else if (targetEndMs <= existingStartMs) {
      const gapAfter = round2((existingStartMs - targetEndMs) / 3600000);
      if (minGapHours === null || gapAfter < minGapHours) {
        minGapHours = gapAfter;
        closestSummary = `${gapAfter.toFixed(1)}h rest before ${formatShiftWindowShort(existing)}`;
      }
      if (gapAfter < policy.minRestHours) {
        rejectionReasons.push({
          code: "insufficient_rest_after",
          message: `Only ${gapAfter.toFixed(1)}h rest before ${formatShiftWindowShort(existing)} (minimum ${policy.minRestHours}h required).`,
        });
      }
    }
  }

  const weeklyHoursBefore = computeWeeklyHours(operator.id, allShifts, targetShift.id);
  const weeklyHoursAfter = round2(weeklyHoursBefore + targetDuration);

  if (weeklyHoursAfter > policy.hardMaxWeeklyHours) {
    rejectionReasons.push({
      code: "weekly_cap_exceeded",
      message: `Exceeds ${policy.hardMaxWeeklyHours}h weekly legal cap (would reach ${weeklyHoursAfter.toFixed(1)}h).`,
    });
  }

  const otBefore = Math.max(0, weeklyHoursBefore - policy.standardWeeklyHours);
  const otAfter = Math.max(0, weeklyHoursAfter - policy.standardWeeklyHours);
  const overtimeHoursAdded = round2(otAfter - otBefore);
  const regularHoursAdded = round2(targetDuration - overtimeHoursAdded);

  const regularPay = regularHoursAdded * operator.hourlyRateEur;
  const overtimePay =
    overtimeHoursAdded * operator.hourlyRateEur * policy.overtimeMultiplier;
  const totalShiftCostEur = round2(regularPay + overtimePay);
  const overtimeCostDeltaEur = round2(
    overtimeHoursAdded * operator.hourlyRateEur * (policy.overtimeMultiplier - 1)
  );

  const restMarginHours =
    minGapHours === null ? 168 : round2(minGapHours - policy.minRestHours);

  return {
    operator,
    eligible: rejectionReasons.length === 0,
    rejectionReasons,
    weeklyHoursBefore,
    weeklyHoursAfter,
    overtimeHoursAdded,
    regularHoursAdded,
    totalShiftCostEur,
    overtimeCostDeltaEur,
    minRestGapHours: minGapHours,
    restMarginHours,
    adjacentShiftSummary: closestSummary,
  };
}
