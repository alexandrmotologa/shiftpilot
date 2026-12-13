import { describe, expect, it } from "vitest";
import { createSeedOperators, createSeedShifts, DEFAULT_LABOR_POLICY } from "@/lib/data/seed";
import { buildPayrollCsv } from "@/lib/domain/payroll-csv";
import { buildShiftIcs } from "@/lib/domain/roster-ics";
import { sanitizeCsvCell } from "@/lib/utils/csv";
import { assertSafeWebhookUrl } from "@/lib/utils/security";

describe("Exports and security guardrails", () => {
  const weekStart = new Date("2026-12-14T00:00:00.000Z");
  const operators = createSeedOperators();
  const shifts = createSeedShifts(weekStart);

  it("generates RFC 5545 compliant ICS calendars with UTC stamps", () => {
    const ics = buildShiftIcs(shifts.slice(0, 2), operators, "ShiftPilot Test Roster", "2026-12-14T00:00:00.000Z");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("DTSTART:20261214T000000Z");
    expect(ics).toContain("DTEND:20261214T080000Z");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("generates payroll CSV and neutralizes formula injection cells", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");

    const csv = buildPayrollCsv(operators, shifts, DEFAULT_LABOR_POLICY);
    expect(csv).toContain("Operator ID,Full Name,Team,Role");
    expect(csv).toContain("Elena Radu");
    expect(csv).toContain("40.00");
  });

  it("blocks private, loopback, and metadata URLs against SSRF", async () => {
    await expect(assertSafeWebhookUrl("http://127.0.0.1:8080/hook")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("http://localhost:3000/api")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("http://10.0.0.5/webhook")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("ftp://example.com/file")).rejects.toThrow();
  });
});
