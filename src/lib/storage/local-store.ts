import { createSeedState } from "../data/seed";
import { evaluateOperatorForShift } from "../domain/compliance";
import {
  AuditEvent,
  CallOutIntent,
  LaborPolicy,
  Operator,
  OutboxMessage,
  ShiftAppState,
  ShiftAppStateSchema,
  ShiftSlot,
} from "./types";

const LOCAL_STORAGE_PREFIX = "shiftpilot_workspace_v1:";

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadLocalWorkspaceState(workspaceId: string): ShiftAppState {
  if (typeof window === "undefined") {
    return createSeedState();
  }
  try {
    const raw = window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${workspaceId}`);
    if (!raw) {
      const seed = createSeedState();
      saveLocalWorkspaceState(workspaceId, seed);
      return seed;
    }
    const parsed = ShiftAppStateSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fallback to clean seed if storage is corrupted
  }
  const seed = createSeedState();
  saveLocalWorkspaceState(workspaceId, seed);
  return seed;
}

export function saveLocalWorkspaceState(workspaceId: string, state: ShiftAppState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${workspaceId}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function applyReportCallout(
  state: ShiftAppState,
  input: {
    shiftId: string;
    reason: string;
    intent: CallOutIntent;
    actor: string;
  }
): ShiftAppState {
  const target = state.shifts.find((s) => s.id === input.shiftId);
  if (!target) {
    throw new Error("Target shift was not found in the active roster.");
  }

  const nowIso = new Date().toISOString();
  const previousOpId = target.assignedOperatorId ?? target.previousOperatorId;
  const previousOp = state.operators.find((op) => op.id === previousOpId);

  const updatedShifts = state.shifts.map((shift) => {
    if (shift.id !== target.id) return shift;
    return {
      ...shift,
      assignedOperatorId: null,
      previousOperatorId: previousOpId,
      status: input.intent === "swap" ? ("swap_requested" as const) : ("uncovered" as const),
      calloutReason: input.reason.trim().slice(0, 360),
      calloutIntent: input.intent,
      overtimeCostDeltaEur: 0,
    };
  });

  const auditEvent: AuditEvent = {
    id: makeId("aud"),
    createdAt: nowIso,
    actor: input.actor,
    action: input.intent === "swap" ? "swap_requested" : "callout_reported",
    summary: `${target.shiftLabel} (${target.team}) marked ${
      input.intent === "swap" ? "swap requested" : "uncovered"
    }${previousOp ? ` after ${previousOp.fullName} call-out` : ""}: ${input.reason}`,
  };

  const outboxMsg: OutboxMessage = {
    id: makeId("out"),
    createdAt: nowIso,
    channel: "slack",
    recipient: "#ops-shift-dispatch",
    subject: `Action Required: ${target.shiftLabel} (${target.team})`,
    body: `${
      previousOp ? previousOp.fullName : "Assigned operator"
    } reported ${input.intent === "swap" ? "a swap request" : "an absence"} (${input.reason}).`,
    status: "queued",
  };

  return {
    ...state,
    shifts: updatedShifts,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 60),
    outbox: [outboxMsg, ...state.outbox].slice(0, 40),
    metrics: {
      ...state.metrics,
      complianceChecksRun: state.metrics.complianceChecksRun + 1,
    },
  };
}

export function applyAssignReplacement(
  state: ShiftAppState,
  input: {
    shiftId: string;
    replacementOperatorId: string;
    managerName: string;
  }
): ShiftAppState {
  const target = state.shifts.find((s) => s.id === input.shiftId);
  if (!target) {
    throw new Error("Target shift was not found.");
  }

  const candidate = state.operators.find((op) => op.id === input.replacementOperatorId);
  if (!candidate) {
    throw new Error("Selected replacement operator was not found.");
  }

  const evaluation = evaluateOperatorForShift(
    candidate,
    target,
    state.shifts,
    state.policy
  );

  if (!evaluation.eligible) {
    const reasons = evaluation.rejectionReasons.map((r) => r.message).join(" ");
    throw new Error(`Compliance gate blocked assignment: ${reasons}`);
  }

  const nowIso = new Date().toISOString();
  const updatedShifts = state.shifts.map((shift) => {
    if (shift.id !== target.id) return shift;
    return {
      ...shift,
      assignedOperatorId: candidate.id,
      status: "covered" as const,
      calloutReason: null,
      calloutIntent: null,
      overtimeCostDeltaEur: evaluation.overtimeCostDeltaEur,
    };
  });

  const auditEvent: AuditEvent = {
    id: makeId("aud"),
    createdAt: nowIso,
    actor: input.managerName,
    action: "replacement_confirmed",
    summary: `Assigned ${candidate.fullName} to ${target.shiftLabel} (${target.team}). Weekly hours: ${evaluation.weeklyHoursAfter.toFixed(
      1
    )}h, overtime delta: +${evaluation.overtimeCostDeltaEur.toFixed(2)} EUR.`,
  };

  const outboxMsg: OutboxMessage = {
    id: makeId("out"),
    createdAt: nowIso,
    channel: "email",
    recipient: candidate.email,
    subject: `Confirmed Shift Assignment: ${target.shiftLabel}`,
    body: `You have been assigned to ${target.shiftLabel} (${target.team}) starting ${target.startIso}. Calendar invite (.ICS) is ready in ShiftPilot.`,
    status: "sent",
  };

  return {
    ...state,
    shifts: updatedShifts,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 60),
    outbox: [outboxMsg, ...state.outbox].slice(0, 40),
    metrics: {
      complianceChecksRun: state.metrics.complianceChecksRun + 1,
      replacementsConfirmed: state.metrics.replacementsConfirmed + 1,
      hoursSavedMinutes: state.metrics.hoursSavedMinutes + 25,
    },
  };
}

export function applySplitShift(
  state: ShiftAppState,
  input: {
    shiftId: string;
    managerName: string;
  }
): ShiftAppState {
  if (!state.policy.allowSplitShifts) {
    throw new Error("Split shifts are disabled in Labor Policy.");
  }
  const target = state.shifts.find((s) => s.id === input.shiftId);
  if (!target) {
    throw new Error("Target shift was not found.");
  }
  const startMs = Date.parse(target.startIso);
  const endMs = Date.parse(target.endIso);
  const totalHours = (endMs - startMs) / 3600000;
  if (totalHours < 4 || target.shiftType === "split") {
    throw new Error("Only unsplit shifts of at least 4 hours can be split.");
  }

  const midIso = new Date(startMs + (endMs - startMs) / 2).toISOString();
  const halfHours = Math.round((totalHours / 2) * 100) / 100;

  const partA: ShiftSlot = {
    ...target,
    id: `${target.id}-a`,
    shiftLabel: `${target.shiftLabel} (Part A)`,
    shiftType: "split",
    endIso: midIso,
    durationHours: halfHours,
    assignedOperatorId: null,
    status: "uncovered",
    overtimeCostDeltaEur: 0,
  };

  const partB: ShiftSlot = {
    ...target,
    id: `${target.id}-b`,
    shiftLabel: `${target.shiftLabel} (Part B)`,
    shiftType: "split",
    startIso: midIso,
    durationHours: halfHours,
    assignedOperatorId: null,
    status: "uncovered",
    overtimeCostDeltaEur: 0,
  };

  const updatedShifts = state.shifts
    .flatMap((s) => (s.id === target.id ? [partA, partB] : [s]))
    .sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));

  const nowIso = new Date().toISOString();
  const auditEvent: AuditEvent = {
    id: makeId("aud"),
    createdAt: nowIso,
    actor: input.managerName,
    action: "shift_split",
    summary: `Split ${target.shiftLabel} (${totalHours}h) into two ${halfHours}h sub-shifts (Part A & Part B) for separate compliant coverage.`,
  };

  return {
    ...state,
    shifts: updatedShifts,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 60),
  };
}

export function applyEscalateShift(
  state: ShiftAppState,
  input: {
    shiftId: string;
    managerName: string;
    note?: string;
  }
): ShiftAppState {
  const target = state.shifts.find((s) => s.id === input.shiftId);
  if (!target) {
    throw new Error("Target shift was not found.");
  }

  const nowIso = new Date().toISOString();
  const updatedShifts = state.shifts.map((shift) =>
    shift.id === target.id
      ? {
          ...shift,
          assignedOperatorId: null,
          status: "escalated" as const,
          calloutReason: input.note?.trim() || shift.calloutReason || "Escalated to standby lead",
        }
      : shift
  );

  const auditEvent: AuditEvent = {
    id: makeId("aud"),
    createdAt: nowIso,
    actor: input.managerName,
    action: "shift_escalated",
    summary: `Escalated ${target.shiftLabel} (${target.team}) to On-Call Standby Lead.${
      input.note ? ` Note: ${input.note}` : ""
    }`,
  };

  const outboxMsg: OutboxMessage = {
    id: makeId("out"),
    createdAt: nowIso,
    channel: "sms",
    recipient: "On-Call Duty Lead",
    subject: `Escalation Alert: ${target.shiftLabel}`,
    body: `Shift ${target.shiftLabel} (${target.team}) starting ${target.startIso} was escalated by ${input.managerName}.`,
    status: "sent",
  };

  return {
    ...state,
    shifts: updatedShifts,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 60),
    outbox: [outboxMsg, ...state.outbox].slice(0, 40),
  };
}

export function applyCreateOperator(
  state: ShiftAppState,
  operator: Operator
): ShiftAppState {
  if (state.operators.some((op) => op.id === operator.id || op.email === operator.email)) {
    throw new Error("An operator with this ID or email already exists.");
  }
  const nowIso = new Date().toISOString();
  return {
    ...state,
    operators: [...state.operators, operator],
    auditLog: [
      {
        id: makeId("aud"),
        createdAt: nowIso,
        actor: "Operations Manager",
        action: "operator_added",
        summary: `Added ${operator.fullName} (${operator.team}) at ${operator.hourlyRateEur} EUR/h with certifications: ${operator.certifications.join(", ")}.`,
      },
      ...state.auditLog,
    ].slice(0, 60),
  };
}

export function applyUpdateOperator(
  state: ShiftAppState,
  operator: Operator
): ShiftAppState {
  const exists = state.operators.some((op) => op.id === operator.id);
  if (!exists) {
    throw new Error("Operator was not found.");
  }
  const nowIso = new Date().toISOString();
  return {
    ...state,
    operators: state.operators.map((op) => (op.id === operator.id ? operator : op)),
    auditLog: [
      {
        id: makeId("aud"),
        createdAt: nowIso,
        actor: "Operations Manager",
        action: "operator_updated",
        summary: `Updated ${operator.fullName} (${operator.status}, ${operator.hourlyRateEur} EUR/h, ${operator.certifications.join(", ")}).`,
      },
      ...state.auditLog,
    ].slice(0, 60),
  };
}

export function applyUpdatePolicy(
  state: ShiftAppState,
  policy: LaborPolicy
): ShiftAppState {
  if (policy.hardMaxWeeklyHours < policy.standardWeeklyHours) {
    throw new Error("Hard weekly hour cap cannot be lower than standard weekly hours.");
  }
  const nowIso = new Date().toISOString();
  return {
    ...state,
    policy,
    auditLog: [
      {
        id: makeId("aud"),
        createdAt: nowIso,
        actor: "Operations Manager",
        action: "policy_updated",
        summary: `Updated labor rules: ${policy.minRestHours}h min rest, ${policy.standardWeeklyHours}h standard / ${policy.hardMaxWeeklyHours}h cap, ${policy.overtimeMultiplier}x overtime.`,
      },
      ...state.auditLog,
    ].slice(0, 60),
  };
}

export function applyRecordOutboxMessage(
  state: ShiftAppState,
  message: OutboxMessage
): ShiftAppState {
  return {
    ...state,
    outbox: [message, ...state.outbox].slice(0, 40),
  };
}

export function applyRestoreShiftCoverage(
  state: ShiftAppState,
  input: {
    shiftId: string;
    managerName: string;
  }
): ShiftAppState {
  const target = state.shifts.find((s) => s.id === input.shiftId);
  if (!target) {
    throw new Error("Target shift was not found.");
  }
  if (!target.previousOperatorId) {
    throw new Error("No previous operator is recorded for this shift.");
  }
  const previousOp = state.operators.find((op) => op.id === target.previousOperatorId);
  if (!previousOp) {
    throw new Error("Previous operator no longer exists in the roster.");
  }

  // Temporarily clear previousOperatorId when evaluating compliance for restoration
  const candidateEvaluation = evaluateOperatorForShift(
    previousOp,
    { ...target, previousOperatorId: null, assignedOperatorId: null },
    state.shifts,
    state.policy
  );
  if (!candidateEvaluation.eligible) {
    const reasons = candidateEvaluation.rejectionReasons.map((r) => r.message).join(" ");
    throw new Error(`Cannot restore previous operator: ${reasons}`);
  }

  const nowIso = new Date().toISOString();
  const updatedShifts = state.shifts.map((shift) =>
    shift.id === target.id
      ? {
          ...shift,
          assignedOperatorId: previousOp.id,
          previousOperatorId: null,
          status: "covered" as const,
          calloutReason: null,
          calloutIntent: null,
          overtimeCostDeltaEur: candidateEvaluation.overtimeCostDeltaEur,
        }
      : shift
  );

  const auditEvent: AuditEvent = {
    id: makeId("aud"),
    createdAt: nowIso,
    actor: input.managerName,
    action: "shift_restored",
    summary: `Restored ${previousOp.fullName} to ${target.shiftLabel} (${target.team}).`,
  };

  return {
    ...state,
    shifts: updatedShifts,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 60),
  };
}
