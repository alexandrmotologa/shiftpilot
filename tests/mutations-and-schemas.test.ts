import { describe, expect, it, vi } from "vitest";
import { parseCallOutWithAi } from "@/lib/ai/client";
import { parseCallOutDeterministic } from "@/lib/ai/fallback";
import { createSeedState } from "@/lib/data/seed";
import {
  applyEscalateShift,
  applyReportCallout,
  applyRestoreShiftCoverage,
  applySplitShift,
} from "@/lib/storage/local-store";
import { LaborPolicySchema, ShiftSlotSchema } from "@/lib/storage/types";

describe("Shift mutations, schema refinements, and AI fallback", () => {
  it("splits an 8h shift into two 4h sub-shifts and prevents double splitting", () => {
    const state = createSeedState(new Date("2026-12-14T09:00:00.000Z"));
    const splitState = applySplitShift(state, {
      shiftId: "cc-d2-morning",
      managerName: "Operations Manager",
    });

    const partA = splitState.shifts.find((s) => s.id === "cc-d2-morning-a");
    const partB = splitState.shifts.find((s) => s.id === "cc-d2-morning-b");
    expect(partA).toBeDefined();
    expect(partB).toBeDefined();
    expect(partA?.durationHours).toBe(4);
    expect(partB?.durationHours).toBe(4);
    expect(partA?.endIso).toBe(partB?.startIso);

    expect(() =>
      applySplitShift(splitState, {
        shiftId: "cc-d2-morning-a",
        managerName: "Operations Manager",
      })
    ).toThrow();
  });

  it("supports escalation and restoring original shift coverage", () => {
    const state = createSeedState(new Date("2026-12-14T09:00:00.000Z"));
    const calledOut = applyReportCallout(state, {
      shiftId: "sd-d1-morning",
      reason: "Sudden fever",
      intent: "callout",
      actor: "Andrei Ionescu",
    });

    const escalated = applyEscalateShift(calledOut, {
      shiftId: "sd-d1-morning",
      managerName: "Operations Manager",
      note: "Standby duty check",
    });
    expect(escalated.shifts.find((s) => s.id === "sd-d1-morning")?.status).toBe("escalated");

    const restored = applyRestoreShiftCoverage(escalated, {
      shiftId: "sd-d1-morning",
      managerName: "Operations Manager",
    });
    const restoredSlot = restored.shifts.find((s) => s.id === "sd-d1-morning");
    expect(restoredSlot?.status).toBe("covered");
    expect(restoredSlot?.assignedOperatorId).toBe("op-andrei");
  });

  it("enforces schema refinements on ShiftSlot and LaborPolicy", () => {
    const badPolicy = LaborPolicySchema.safeParse({
      minRestHours: 11,
      standardWeeklyHours: 44,
      hardMaxWeeklyHours: 40,
      overtimeMultiplier: 1.5,
      allowSplitShifts: true,
    });
    expect(badPolicy.success).toBe(false);

    const badShift = ShiftSlotSchema.safeParse({
      id: "bad-1",
      team: "Support Desk",
      shiftLabel: "Invalid Shift",
      shiftType: "morning",
      startIso: "2026-12-14T16:00:00.000Z",
      endIso: "2026-12-14T08:00:00.000Z",
      durationHours: 8,
      requiredCertifications: ["L1 Support"],
      assignedOperatorId: null,
      previousOperatorId: null,
      status: "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    });
    expect(badShift.success).toBe(false);
  });

  it("returns explicit fallbackReason when external BYOK provider fails", async () => {
    const state = createSeedState(new Date("2026-12-14T09:00:00.000Z"));
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));

    const result = await parseCallOutWithAi({
      text: "Andrei nu poate veni maine pe tura 08:00-16:00, febra",
      operators: state.operators,
      shifts: state.shifts,
      weekStartIso: state.weekStartIso,
      referenceDate: new Date("2026-12-14T09:00:00.000Z"),
      aiConfig: {
        provider: "openai",
        apiKey: "sk-invalid-test-key-1234",
        source: "byok",
      },
    });

    fetchSpy.mockRestore();

    expect(result.source).toBe("deterministic");
    expect(result.shiftId).toBe("sd-d1-morning");
    expect(result.fallbackReason).toContain("External openai parser unavailable");
  });

  it("matches operator shift even when referenceDate is on weekend", () => {
    const state = createSeedState(new Date("2026-12-14T09:00:00.000Z"));
    const parsed = parseCallOutDeterministic({
      text: "Andrei nu poate veni maine pe tura 08:00-16:00, are febra",
      operators: state.operators,
      shifts: state.shifts,
      weekStartIso: state.weekStartIso,
      referenceDate: new Date("2026-12-19T20:00:00.000Z"), // Saturday -> tomorrow is Sunday (dayOffset 6)
    });

    expect(parsed.operatorId).toBe("op-andrei");
    expect(parsed.shiftTypeGuess).toBe("morning");
    // Andrei works Morning Desk on Day 0 & Day 1, not Sunday -> matches his actual Morning Desk shift
    expect(parsed.shiftId).toMatch(/^sd-d[01]-morning$/);
  });
});
