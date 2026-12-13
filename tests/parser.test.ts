import { describe, expect, it } from "vitest";
import { parseCallOutDeterministic } from "@/lib/ai/fallback";
import { createSeedOperators, createSeedShifts } from "@/lib/data/seed";

describe("Deterministic RO/EN call-out and swap parser", () => {
  const weekStart = new Date("2026-12-14T00:00:00.000Z");
  const operators = createSeedOperators();
  const shifts = createSeedShifts(weekStart);

  it("parses Romanian call-out with relative tomorrow and time window", () => {
    const parsed = parseCallOutDeterministic({
      text: "Andrei nu poate veni mâine pe tura 08:00-16:00, febra",
      operators,
      shifts,
      weekStartIso: weekStart.toISOString(),
      referenceDate: new Date("2026-12-14T18:00:00.000Z"), // Monday -> tomorrow is Tuesday (dayOffset 1)
    });

    expect(parsed.operatorId).toBe("op-andrei");
    expect(parsed.shiftId).toBe("sd-d1-morning");
    expect(parsed.dayOffsetFromWeekStart).toBe(1);
    expect(parsed.shiftTypeGuess).toBe("morning");
    expect(parsed.intent).toBe("callout");
    expect(parsed.detectedLanguage).toBe("ro");
    expect(parsed.reason.toLowerCase()).toContain("fever");
  });

  it("parses English swap request with weekday name and night shift", () => {
    const parsed = parseCallOutDeterministic({
      text: "Maria Popa requests a swap for Friday night shift 00:00-08:00 due to family commitment",
      operators,
      shifts,
      weekStartIso: weekStart.toISOString(),
      referenceDate: new Date("2026-12-14T10:00:00.000Z"),
    });

    expect(parsed.operatorId).toBe("op-maria");
    expect(parsed.shiftId).toBe("ct-d4-night");
    expect(parsed.dayOffsetFromWeekStart).toBe(4);
    expect(parsed.shiftTypeGuess).toBe("night");
    expect(parsed.intent).toBe("swap");
    expect(parsed.detectedLanguage).toBe("en");
  });
});
