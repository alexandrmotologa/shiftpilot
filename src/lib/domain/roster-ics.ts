import { Operator, ShiftSlot } from "../storage/types";

function toIcsUtcStamp(iso: string): string {
  const date = new Date(iso);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}${mm}${dd}T${hh}${min}${ss}Z`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildShiftIcs(
  shifts: ShiftSlot[],
  operators: Operator[],
  calendarName: string = "ShiftPilot Operations Roster",
  stampIso: string = new Date().toISOString()
): string {
  const operatorsById = new Map(operators.map((op) => [op.id, op]));
  const dtStamp = toIcsUtcStamp(stampIso);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ShiftPilot//Operations//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const shift of shifts) {
    const assignee = shift.assignedOperatorId
      ? operatorsById.get(shift.assignedOperatorId)
      : undefined;
    const statusLabel =
      shift.status === "covered"
        ? "Confirmed"
        : shift.status === "swap_requested"
        ? "Swap Requested"
        : shift.status === "escalated"
        ? "Escalated"
        : "Uncovered";

    const summary = assignee
      ? `[${shift.team}] ${shift.shiftLabel} - ${assignee.fullName}`
      : `[${shift.team}] ${shift.shiftLabel} (${statusLabel})`;

    const descriptionParts = [
      `Team: ${shift.team}`,
      `Status: ${statusLabel}`,
      `Required Certifications: ${shift.requiredCertifications.join(", ")}`,
      assignee
        ? `Assigned Operator: ${assignee.fullName} (${assignee.email})`
        : "Assigned Operator: Unassigned",
    ];
    if (shift.calloutReason) {
      descriptionParts.push(`Call-Out Reason: ${shift.calloutReason}`);
    }
    if (shift.overtimeCostDeltaEur > 0) {
      descriptionParts.push(`Overtime Delta: +${shift.overtimeCostDeltaEur.toFixed(2)} EUR`);
    }

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:shiftpilot-${shift.id}@shiftpilot.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${toIcsUtcStamp(shift.startIso)}`);
    lines.push(`DTEND:${toIcsUtcStamp(shift.endIso)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join("\n"))}`);
    lines.push(`STATUS:${shift.status === "covered" ? "CONFIRMED" : "TENTATIVE"}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
