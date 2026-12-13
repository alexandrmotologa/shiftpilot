import { LaborPolicy, Operator, ShiftAppState, ShiftSlot } from "../storage/types";

export const DEFAULT_LABOR_POLICY: LaborPolicy = {
  minRestHours: 11,
  standardWeeklyHours: 40,
  hardMaxWeeklyHours: 48,
  overtimeMultiplier: 1.5,
  allowSplitShifts: true,
};

export function getMondayWeekStartUtc(referenceDate: Date = new Date()): Date {
  const utc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );
  const day = utc.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + diffToMonday);
  return utc;
}

function addHoursIso(baseDate: Date, dayOffset: number, startHourUtc: number): string {
  const ms =
    baseDate.getTime() +
    dayOffset * 24 * 3600 * 1000 +
    startHourUtc * 3600 * 1000;
  return new Date(ms).toISOString();
}

export function createSeedOperators(): Operator[] {
  return [
    {
      id: "op-andrei",
      fullName: "Andrei Ionescu",
      email: "andrei.ionescu@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Senior L2 Incident Lead",
      hourlyRateEur: 28,
      certifications: ["L1 Support", "L2 Senior", "On-Call Lead"],
      status: "active",
    },
    {
      id: "op-elena",
      fullName: "Elena Radu",
      email: "elena.radu@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Senior L2 Operations Specialist",
      hourlyRateEur: 27,
      certifications: ["L1 Support", "L2 Senior"],
      status: "active",
    },
    {
      id: "op-vlad",
      fullName: "Vlad Marinescu",
      email: "vlad.marinescu@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Senior Night Engineer",
      hourlyRateEur: 29,
      certifications: ["L1 Support", "L2 Senior", "On-Call Lead"],
      status: "active",
    },
    {
      id: "op-ioana",
      fullName: "Ioana Dumitru",
      email: "ioana.dumitru@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "L2 Desk Specialist",
      hourlyRateEur: 24,
      certifications: ["L1 Support", "L2 Senior"],
      status: "active",
    },
    {
      id: "op-cristian",
      fullName: "Cristian Barbu",
      email: "cristian.barbu@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "L1 Operations Associate",
      hourlyRateEur: 19,
      certifications: ["L1 Support"],
      status: "active",
    },
    {
      id: "op-maria",
      fullName: "Maria Popa",
      email: "maria.popa@shiftpilot.ops",
      team: "Clinic Triage",
      roleTitle: "Lead Triage Nurse",
      hourlyRateEur: 32,
      certifications: ["Triage Nurse", "L2 Senior", "On-Call Lead"],
      status: "active",
    },
    {
      id: "op-ana",
      fullName: "Ana Stan",
      email: "ana.stan@shiftpilot.ops",
      team: "Clinic Triage",
      roleTitle: "Clinic Triage Nurse",
      hourlyRateEur: 30,
      certifications: ["Triage Nurse"],
      status: "active",
    },
    {
      id: "op-mihai",
      fullName: "Mihai Stoica",
      email: "mihai.stoica@shiftpilot.ops",
      team: "Cold-Chain Logistics",
      roleTitle: "Cold-Chain Dispatch Lead",
      hourlyRateEur: 26,
      certifications: ["Cold-Chain Lead", "L2 Senior"],
      status: "active",
    },
    {
      id: "op-laura",
      fullName: "Laura Gheorghe",
      email: "laura.gheorghe@shiftpilot.ops",
      team: "Cold-Chain Logistics",
      roleTitle: "Logistics Coordinator",
      hourlyRateEur: 23,
      certifications: ["Cold-Chain Lead", "L1 Support"],
      status: "active",
    },
    {
      id: "op-dan",
      fullName: "Dan Petrescu",
      email: "dan.petrescu@shiftpilot.ops",
      team: "Support Desk",
      roleTitle: "Part-Time L2 Relief Specialist",
      hourlyRateEur: 22,
      certifications: ["L1 Support", "L2 Senior"],
      status: "active",
    },
  ];
}

export function createSeedShifts(weekStart: Date): ShiftSlot[] {
  // Deterministic 7-day 24/7 schedule with realistic rest gaps and weekly loads:
  // - Vlad works Night shifts (00:00-08:00) on Day 0, Day 1, Day 2 -> Day 1 Morning 08:00-16:00 has 0h rest after Day 1 Night!
  // - Elena works Evening shifts (16:00-00:00) on Day 0, Day 1, Day 2 -> Day 1 Morning 08:00-16:00 ends right at Day 1 Evening start (0h rest)!
  // - Ioana works Mon-Fri Afternoon/Morning totaling 40h by Day 5 -> taking an extra 8h shift pushes her into 1.5x overtime (48h).
  // - Dan works only 24h in the week with L2 Senior certification -> eligible at 0 EUR overtime when Day 1 Morning opens up.
  const supportDeskAssignments: Array<{
    dayOffset: number;
    night: string | null;
    morning: string | null;
    evening: string | null;
  }> = [
    { dayOffset: 0, night: "op-vlad", morning: "op-andrei", evening: "op-elena" },
    { dayOffset: 1, night: "op-vlad", morning: "op-andrei", evening: "op-elena" },
    { dayOffset: 2, night: "op-vlad", morning: "op-ioana", evening: "op-elena" },
    { dayOffset: 3, night: "op-andrei", morning: "op-ioana", evening: "op-cristian" },
    { dayOffset: 4, night: "op-andrei", morning: "op-ioana", evening: "op-cristian" },
    { dayOffset: 5, night: "op-elena", morning: "op-dan", evening: "op-cristian" },
    { dayOffset: 6, night: "op-elena", morning: "op-dan", evening: "op-ioana" },
  ];

  const shifts: ShiftSlot[] = [];

  for (const row of supportDeskAssignments) {
    const dayTag = `d${row.dayOffset}`;
    shifts.push({
      id: `sd-${dayTag}-night`,
      team: "Support Desk",
      shiftLabel: "Night Desk",
      shiftType: "night",
      startIso: addHoursIso(weekStart, row.dayOffset, 0),
      endIso: addHoursIso(weekStart, row.dayOffset, 8),
      durationHours: 8,
      requiredCertifications: ["L2 Senior"],
      assignedOperatorId: row.night,
      previousOperatorId: null,
      status: row.night ? "covered" : "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    });

    shifts.push({
      id: `sd-${dayTag}-morning`,
      team: "Support Desk",
      shiftLabel: "Morning Desk",
      shiftType: "morning",
      startIso: addHoursIso(weekStart, row.dayOffset, 8),
      endIso: addHoursIso(weekStart, row.dayOffset, 16),
      durationHours: 8,
      requiredCertifications: ["L2 Senior"],
      assignedOperatorId: row.morning,
      previousOperatorId: null,
      status: row.morning ? "covered" : "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    });

    shifts.push({
      id: `sd-${dayTag}-evening`,
      team: "Support Desk",
      shiftLabel: "Evening Desk",
      shiftType: "evening",
      startIso: addHoursIso(weekStart, row.dayOffset, 16),
      endIso: addHoursIso(weekStart, row.dayOffset, 24),
      durationHours: 8,
      requiredCertifications:
        row.dayOffset >= 3 && row.dayOffset <= 5 ? ["L1 Support"] : ["L2 Senior"],
      assignedOperatorId: row.evening,
      previousOperatorId: null,
      status: row.evening ? "covered" : "uncovered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    });
  }

  // Add Clinic Triage & Cold-Chain Logistics shifts including 1 active uncovered slot
  shifts.push(
    {
      id: "ct-d1-morning",
      team: "Clinic Triage",
      shiftLabel: "Clinic Triage AM",
      shiftType: "morning",
      startIso: addHoursIso(weekStart, 1, 8),
      endIso: addHoursIso(weekStart, 1, 16),
      durationHours: 8,
      requiredCertifications: ["Triage Nurse"],
      assignedOperatorId: "op-ana",
      previousOperatorId: null,
      status: "covered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    },
    {
      id: "ct-d4-night",
      team: "Clinic Triage",
      shiftLabel: "Clinic Triage Night",
      shiftType: "night",
      startIso: addHoursIso(weekStart, 4, 0),
      endIso: addHoursIso(weekStart, 4, 8),
      durationHours: 8,
      requiredCertifications: ["Triage Nurse"],
      assignedOperatorId: "op-maria",
      previousOperatorId: null,
      status: "swap_requested",
      calloutReason: "Requested Friday night swap due to family commitment",
      calloutIntent: "swap",
      overtimeCostDeltaEur: 0,
    },
    {
      id: "cc-d2-morning",
      team: "Cold-Chain Logistics",
      shiftLabel: "Cold-Chain Hub AM",
      shiftType: "morning",
      startIso: addHoursIso(weekStart, 2, 8),
      endIso: addHoursIso(weekStart, 2, 16),
      durationHours: 8,
      requiredCertifications: ["Cold-Chain Lead"],
      assignedOperatorId: null,
      previousOperatorId: "op-mihai",
      status: "uncovered",
      calloutReason: "Reported sudden fever before morning dispatch",
      calloutIntent: "callout",
      overtimeCostDeltaEur: 0,
    },
    {
      id: "cc-d3-evening",
      team: "Cold-Chain Logistics",
      shiftLabel: "Cold-Chain Hub PM",
      shiftType: "evening",
      startIso: addHoursIso(weekStart, 3, 16),
      endIso: addHoursIso(weekStart, 3, 24),
      durationHours: 8,
      requiredCertifications: ["Cold-Chain Lead"],
      assignedOperatorId: "op-laura",
      previousOperatorId: null,
      status: "covered",
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: 0,
    }
  );

  // Additional Dan shifts on Day 3 & Day 4? No, keep Dan at 16h (Day 5 + Day 6 Morning) so he has zero overtime capacity (16h -> 24h)
  // and Ioana at 32h (Day 2 Morning, Day 3 Morning, Day 4 Morning, Day 6 Evening = 32h) + let's add Day 5 Night or Day 0? Wait:
  // Let's check Andrei: Day 0 Morning (8), Day 1 Morning (8), Day 3 Night (8), Day 4 Night (8) = 32h.
  // Elena: Day 0 Evening (8), Day 1 Evening (8), Day 2 Evening (8), Day 5 Night (8), Day 6 Night (8) = 40h!
  // Cristian: Day 3 Evening (8), Day 4 Evening (8), Day 5 Evening (8) = 24h (only L1 Support).
  // Vlad: Day 0 Night (8), Day 1 Night (8), Day 2 Night (8) = 24h.
  return shifts.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));
}

export function createSeedState(referenceDate: Date = new Date()): ShiftAppState {
  const weekStart = getMondayWeekStartUtc(referenceDate);
  const seededAtIso = new Date(weekStart.getTime() + 8 * 3600 * 1000).toISOString();

  return {
    version: 1,
    weekStartIso: weekStart.toISOString(),
    operators: createSeedOperators(),
    shifts: createSeedShifts(weekStart),
    policy: { ...DEFAULT_LABOR_POLICY },
    auditLog: [
      {
        id: "aud-seed-1",
        createdAt: seededAtIso,
        actor: "Compliance Engine",
        action: "roster_initialized",
        summary:
          "Initialized 7-day 24/7 roster with 11h rest rule and 40h/48h weekly ceilings across 3 teams.",
      },
      {
        id: "aud-seed-2",
        createdAt: seededAtIso,
        actor: "Mihai Stoica",
        action: "callout_logged",
        summary:
          "Cold-Chain Hub AM marked uncovered after sudden fever call-out; awaiting manager replacement confirmation.",
      },
    ],
    outbox: [
      {
        id: "out-seed-1",
        createdAt: seededAtIso,
        channel: "slack",
        recipient: "#ops-shift-dispatch",
        subject: "Uncovered Shift Alert: Cold-Chain Hub AM",
        body: "Mihai Stoica called out for Cold-Chain Hub AM (Cold-Chain Lead required). Open ShiftPilot /swaps to approve a compliant replacement.",
        status: "queued",
      },
    ],
    metrics: {
      complianceChecksRun: 14,
      replacementsConfirmed: 2,
      hoursSavedMinutes: 45,
    },
  };
}
