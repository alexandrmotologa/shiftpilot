import { z } from "zod";

export const TEAM_NAMES = [
  "Support Desk",
  "Clinic Triage",
  "Cold-Chain Logistics",
] as const;

export type TeamName = (typeof TEAM_NAMES)[number];

export const CERTIFICATIONS = [
  "L1 Support",
  "L2 Senior",
  "On-Call Lead",
  "Triage Nurse",
  "Cold-Chain Lead",
] as const;

export type Certification = (typeof CERTIFICATIONS)[number];

export const OPERATOR_STATUSES = ["active", "on_leave", "unavailable"] as const;
export type OperatorStatus = (typeof OPERATOR_STATUSES)[number];

export const SHIFT_TYPES = ["morning", "evening", "night", "split"] as const;
export type ShiftType = (typeof SHIFT_TYPES)[number];

export const SHIFT_STATUSES = [
  "covered",
  "uncovered",
  "swap_requested",
  "escalated",
] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

export const CALLOUT_INTENTS = ["callout", "swap"] as const;
export type CallOutIntent = (typeof CALLOUT_INTENTS)[number];

export const OperatorSchema = z.object({
  id: z.string().min(1).max(64),
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(160),
  team: z.enum(TEAM_NAMES),
  roleTitle: z.string().min(2).max(120),
  hourlyRateEur: z.number().min(5).max(500),
  certifications: z.array(z.enum(CERTIFICATIONS)).min(1),
  status: z.enum(OPERATOR_STATUSES),
});

export type Operator = z.infer<typeof OperatorSchema>;

export const ShiftSlotSchema = z
  .object({
    id: z.string().min(1).max(80),
    team: z.enum(TEAM_NAMES),
    shiftLabel: z.string().min(2).max(120),
    shiftType: z.enum(SHIFT_TYPES),
    startIso: z.string().datetime(),
    endIso: z.string().datetime(),
    durationHours: z.number().min(0.5).max(24),
    requiredCertifications: z.array(z.enum(CERTIFICATIONS)).min(1),
    assignedOperatorId: z.string().min(1).max(64).nullable(),
    previousOperatorId: z.string().min(1).max(64).nullable(),
    status: z.enum(SHIFT_STATUSES),
    calloutReason: z.string().max(400).nullable(),
    calloutIntent: z.enum(CALLOUT_INTENTS).nullable(),
    overtimeCostDeltaEur: z.number().min(0).max(50000),
  })
  .refine((slot) => Date.parse(slot.endIso) > Date.parse(slot.startIso), {
    message: "Shift end time must be after shift start time.",
  });

export type ShiftSlot = z.infer<typeof ShiftSlotSchema>;

export const LaborPolicySchema = z
  .object({
    minRestHours: z.number().min(8).max(24),
    standardWeeklyHours: z.number().min(20).max(48),
    hardMaxWeeklyHours: z.number().min(36).max(72),
    overtimeMultiplier: z.number().min(1).max(3),
    allowSplitShifts: z.boolean(),
  })
  .refine((policy) => policy.hardMaxWeeklyHours >= policy.standardWeeklyHours, {
    message: "Hard weekly hour cap cannot be lower than standard weekly hours.",
  });

export type LaborPolicy = z.infer<typeof LaborPolicySchema>;

export const AuditEventSchema = z.object({
  id: z.string().min(1).max(80),
  createdAt: z.string().datetime(),
  actor: z.string().min(1).max(120),
  action: z.string().min(1).max(120),
  summary: z.string().min(1).max(500),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const OutboxChannelSchema = z.enum(["slack", "sms", "email", "webhook"]);
export type OutboxChannel = z.infer<typeof OutboxChannelSchema>;

export const OutboxMessageSchema = z.object({
  id: z.string().min(1).max(80),
  createdAt: z.string().datetime(),
  channel: OutboxChannelSchema,
  recipient: z.string().min(1).max(160),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(1500),
  status: z.enum(["queued", "sent", "failed"]),
});

export type OutboxMessage = z.infer<typeof OutboxMessageSchema>;

export const WorkspaceMetricsSchema = z.object({
  complianceChecksRun: z.number().int().min(0),
  replacementsConfirmed: z.number().int().min(0),
  hoursSavedMinutes: z.number().int().min(0),
});

export type WorkspaceMetrics = z.infer<typeof WorkspaceMetricsSchema>;

export const ShiftAppStateSchema = z.object({
  version: z.number().int().min(1),
  weekStartIso: z.string().datetime(),
  operators: z.array(OperatorSchema),
  shifts: z.array(ShiftSlotSchema),
  policy: LaborPolicySchema,
  auditLog: z.array(AuditEventSchema),
  outbox: z.array(OutboxMessageSchema),
  metrics: WorkspaceMetricsSchema,
});

export type ShiftAppState = z.infer<typeof ShiftAppStateSchema>;

export interface ExclusionReason {
  code:
    | "on_leave"
    | "unavailable"
    | "callout_origin"
    | "missing_certification"
    | "shift_overlap"
    | "insufficient_rest_before"
    | "insufficient_rest_after"
    | "weekly_cap_exceeded";
  message: string;
}

export interface CandidateEvaluation {
  operator: Operator;
  eligible: boolean;
  rejectionReasons: ExclusionReason[];
  weeklyHoursBefore: number;
  weeklyHoursAfter: number;
  overtimeHoursAdded: number;
  regularHoursAdded: number;
  totalShiftCostEur: number;
  overtimeCostDeltaEur: number;
  minRestGapHours: number | null;
  restMarginHours: number;
  adjacentShiftSummary: string;
}

export interface RankedReplacementResult {
  targetShift: ShiftSlot;
  compliant: CandidateEvaluation[];
  excluded: CandidateEvaluation[];
  evaluatedAt: string;
}

export const ParsedCallOutSchema = z.object({
  operatorId: z.string().nullable(),
  operatorNameGuess: z.string().nullable(),
  shiftId: z.string().nullable(),
  dayOffsetFromWeekStart: z.number().int().min(0).max(6).nullable(),
  shiftTypeGuess: z.enum(SHIFT_TYPES).nullable(),
  intent: z.enum(CALLOUT_INTENTS),
  reason: z.string().min(1).max(300),
  confidence: z.number().min(0).max(1),
  detectedLanguage: z.enum(["ro", "en", "mixed"]),
  source: z.enum(["gemini", "openai", "anthropic", "deterministic"]),
  fallbackReason: z.string().max(240).nullable().optional(),
});

export type ParsedCallOut = z.infer<typeof ParsedCallOutSchema>;
