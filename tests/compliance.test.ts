import { describe, expect, it } from "vitest";
import { createSeedOperators, createSeedShifts, DEFAULT_LABOR_POLICY } from "@/lib/data/seed";
import { computeWeeklyHours, evaluateOperatorForShift } from "@/lib/domain/compliance";
import { rankReplacementsForShift } from "@/lib/domain/ranker";
import { Operator, ShiftSlot } from "@/lib/storage/types";

describe("ShiftPilot labor compliance engine", () => {
  const weekStart = new Date("2026-12-14T00:00:00.000Z");

  it("blocks candidates who violate the 11h minimum rest gap before or after a shift", () => {
    const operators = createSeedOperators();
    const shifts = createSeedShifts(weekStart);

    // Day 1 Morning (Tue 08:00-16:00) currently held by Andrei
    const targetShift = shifts.find((s) => s.id === "sd-d1-morning")!;
    // Simulate Andrei calling out so we evaluate replacements
    const modifiedShifts = shifts.map((s) =>
      s.id === targetShift.id
        ? {
            ...s,
            assignedOperatorId: null,
            previousOperatorId: "op-andrei",
            status: "uncovered" as const,
          }
        : s
    );
    const updatedTarget = modifiedShifts.find((s) => s.id === "sd-d1-morning")!;

    const result = rankReplacementsForShift(
      updatedTarget,
      operators,
      modifiedShifts,
      DEFAULT_LABOR_POLICY
    );

    // Vlad worked Day 1 Night (00:00-08:00) -> 0h rest before 08:00-16:00 -> excluded
    const vladEval = result.excluded.find((e) => e.operator.id === "op-vlad");
    expect(vladEval).toBeDefined();
    expect(
      vladEval?.rejectionReasons.some((r) => r.code === "insufficient_rest_before")
    ).toBe(true);

    // Elena works Day 1 Evening (16:00-00:00) -> 0h rest after 08:00-16:00 -> excluded
    const elenaEval = result.excluded.find((e) => e.operator.id === "op-elena");
    expect(elenaEval).toBeDefined();
    expect(
      elenaEval?.rejectionReasons.some((r) => r.code === "insufficient_rest_after")
    ).toBe(true);

    // Cristian lacks L2 Senior certification -> excluded
    const cristianEval = result.excluded.find((e) => e.operator.id === "op-cristian");
    expect(cristianEval).toBeDefined();
    expect(
      cristianEval?.rejectionReasons.some((r) => r.code === "missing_certification")
    ).toBe(true);

    // Dan Petrescu has L2 Senior, only 16h in the week, and full rest -> top compliant at 0 EUR OT
    expect(result.compliant.length).toBeGreaterThan(0);
    expect(result.compliant[0]?.operator.id).toBe("op-dan");
    expect(result.compliant[0]?.overtimeHoursAdded).toBe(0);
    expect(result.compliant[0]?.overtimeCostDeltaEur).toBe(0);
  });

  it("blocks candidates who exceed the 48h weekly legal cap and prices 1.5x overtime accurately", () => {
    const opOverworked: Operator = {
      id: "op-full",
      fullName: "Full Operator",
      email: "full@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Senior L2",
      hourlyRateEur: 20,
      certifications: ["L2 Senior"],
      status: "active",
    };
    const opAt36: Operator = {
      id: "op-36",
      fullName: "Partial Overtime Operator",
      email: "ot@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Senior L2",
      hourlyRateEur: 20,
      certifications: ["L2 Senior"],
      status: "active",
    };

    const existingShifts: ShiftSlot[] = [
      // opOverworked has 44h already -> +8h = 52h > 48h blocked
      ...([0, 1, 2, 3, 4].map((d) => ({
        id: `full-${d}`,
        team: "Support Desk" as const,
        shiftLabel: "Morning Desk",
        shiftType: "morning" as const,
        startIso: new Date(weekStart.getTime() + d * 86400000 + 8 * 3600000).toISOString(),
        endIso: new Date(weekStart.getTime() + d * 86400000 + (d === 4 ? 20 : 16) * 3600000).toISOString(),
        durationHours: d === 4 ? 12 : 8,
        requiredCertifications: ["L2 Senior" as const],
        assignedOperatorId: "op-full",
        previousOperatorId: null,
        status: "covered" as const,
        calloutReason: null,
        calloutIntent: null,
        overtimeCostDeltaEur: 0,
      }))),
      // opAt36 has 36h (4x9h on days 0..3) -> +8h on day 6 = 44h (4h regular + 4h at 1.5x)
      ...([0, 1, 2, 3].map((d) => ({
        id: `ot-${d}`,
        team: "Support Desk" as const,
        shiftLabel: "Morning Desk",
        shiftType: "morning" as const,
        startIso: new Date(weekStart.getTime() + d * 86400000 + 8 * 3600000).toISOString(),
        endIso: new Date(weekStart.getTime() + d * 86400000 + 17 * 3600000).toISOString(),
        durationHours: 9,
        requiredCertifications: ["L2 Senior" as const],
        assignedOperatorId: "op-36",
        previousOperatorId: null,
        status: "covered" as const,
        calloutReason: null,
        calloutIntent: null,
        overtimeCostDeltaEur: 0,
      }))),
    ];

    const targetShift: ShiftSlot = {
      id: "target-sun",
      team: "Support Desk",
      shiftLabel: "Sunday Morning",
      shiftType: "morning",
      startIso: new Date(weekStart.getTime() + 6 * 86400000 + 8 * 3600000).toISOString(),
      endIso: new Date(weekStart.getTime() + 6 * 86400000 + 16 * 3600000).toISOString(),
      durationHours: 8,
      requiredCertifications: ["L2 Senior"],
      assignedOperatorId: null,
      previousOperatorId: null,
      status: "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    };

    expect(computeWeeklyHours("op-full", existingShifts)).toBe(44);
    const fullEval = evaluateOperatorForShift(
      opOverworked,
      targetShift,
      existingShifts,
      DEFAULT_LABOR_POLICY
    );
    expect(fullEval.eligible).toBe(false);
    expect(
      fullEval.rejectionReasons.some((r) => r.code === "weekly_cap_exceeded")
    ).toBe(true);

    const otEval = evaluateOperatorForShift(
      opAt36,
      targetShift,
      existingShifts,
      DEFAULT_LABOR_POLICY
    );
    expect(otEval.eligible).toBe(true);
    expect(otEval.weeklyHoursBefore).toBe(36);
    expect(otEval.weeklyHoursAfter).toBe(44);
    expect(otEval.regularHoursAdded).toBe(4);
    expect(otEval.overtimeHoursAdded).toBe(4);
    // 4h * 20 EUR + 4h * 20 EUR * 1.5 = 80 + 120 = 200 EUR; overtime premium delta = 40 EUR
    expect(otEval.totalShiftCostEur).toBe(200);
    expect(otEval.overtimeCostDeltaEur).toBe(40);
  });

  it("blocks overlapping shifts explicitly", () => {
    const operators = createSeedOperators();
    const shifts = createSeedShifts(weekStart);
    const ioana = operators.find((o) => o.id === "op-ioana")!;
    // Ioana is assigned to sd-d2-morning (Day 2 08:00-16:00). Evaluate overlapping Clinic Triage AM on Day 2 08:00-16:00.
    const overlappingSlot: ShiftSlot = {
      id: "overlap-test",
      team: "Support Desk",
      shiftLabel: "Overlap Desk",
      shiftType: "morning",
      startIso: new Date(weekStart.getTime() + 2 * 86400000 + 8 * 3600000).toISOString(),
      endIso: new Date(weekStart.getTime() + 2 * 86400000 + 16 * 3600000).toISOString(),
      durationHours: 8,
      requiredCertifications: ["L2 Senior"],
      assignedOperatorId: null,
      previousOperatorId: null,
      status: "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    };

    const evaluation = evaluateOperatorForShift(
      ioana,
      overlappingSlot,
      shifts,
      DEFAULT_LABOR_POLICY
    );
    expect(evaluation.eligible).toBe(false);
    expect(
      evaluation.rejectionReasons.some((r) => r.code === "shift_overlap")
    ).toBe(true);
  });
});
