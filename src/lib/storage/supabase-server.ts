import { createSeedState } from "../data/seed";
import {
  applyAssignReplacement,
  applyCreateOperator,
  applyEscalateShift,
  applyRecordOutboxMessage,
  applyReportCallout,
  applyRestoreShiftCoverage,
  applySplitShift,
  applyUpdateOperator,
  applyUpdatePolicy,
} from "./local-store";
import {
  AuditEvent,
  CallOutIntent,
  LaborPolicy,
  Operator,
  OutboxMessage,
  ShiftAppState,
  ShiftSlot,
  WorkspaceMetrics,
} from "./types";

export interface SupabaseServerConfig {
  url: string;
  apiKey: string;
  serverSecret: string;
}

export function getSupabaseConfig(): SupabaseServerConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.SHIFTPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) return null;
  return { url: url.replace(/\/$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function sanitizeWorkspaceId(raw?: string | null): string {
  const clean = (raw ?? "default")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
  return clean || "default";
}

async function sbFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase server configuration is not available.");
  }

  const headers = new Headers(init.headers);
  headers.set("apikey", cfg.apiKey);
  headers.set("Authorization", `Bearer ${cfg.apiKey}`);
  headers.set("x-shiftpilot-server-secret", cfg.serverSecret);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface WorkspaceRow {
  id: string;
  version: number;
  week_start_iso: string;
  policy: LaborPolicy;
  metrics: WorkspaceMetrics;
}

interface OperatorRow {
  workspace_id: string;
  id: string;
  full_name: string;
  email: string;
  team: Operator["team"];
  role_title: string;
  hourly_rate_eur: number | string;
  certifications: Operator["certifications"];
  status: Operator["status"];
  sort_order: number;
}

interface ShiftRow {
  workspace_id: string;
  id: string;
  team: ShiftSlot["team"];
  shift_label: string;
  shift_type: ShiftSlot["shiftType"];
  start_iso: string;
  end_iso: string;
  duration_hours: number | string;
  required_certifications: ShiftSlot["requiredCertifications"];
  assigned_operator_id: string | null;
  previous_operator_id: string | null;
  status: ShiftSlot["status"];
  callout_reason: string | null;
  callout_intent: ShiftSlot["calloutIntent"];
  overtime_cost_delta_eur: number | string;
  sort_order: number;
}

interface AuditRow {
  workspace_id: string;
  id: string;
  created_at: string;
  actor: string;
  action: string;
  summary: string;
  metadata?: Record<string, unknown> | null;
}

interface OutboxRow {
  workspace_id: string;
  id: string;
  created_at: string;
  channel: OutboxMessage["channel"];
  recipient: string;
  subject: string;
  body: string;
  status: OutboxMessage["status"];
}

function mapOperatorFromRow(row: OperatorRow): Operator {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    team: row.team,
    roleTitle: row.role_title,
    hourlyRateEur: Number(row.hourly_rate_eur),
    certifications: row.certifications,
    status: row.status,
  };
}

function mapShiftFromRow(row: ShiftRow): ShiftSlot {
  return {
    id: row.id,
    team: row.team,
    shiftLabel: row.shift_label,
    shiftType: row.shift_type,
    startIso: row.start_iso,
    endIso: row.end_iso,
    durationHours: Number(row.duration_hours),
    requiredCertifications: row.required_certifications,
    assignedOperatorId: row.assigned_operator_id,
    previousOperatorId: row.previous_operator_id,
    status: row.status,
    calloutReason: row.callout_reason,
    calloutIntent: row.callout_intent,
    overtimeCostDeltaEur: Number(row.overtime_cost_delta_eur),
  };
}

async function persistFullWorkspaceState(
  workspaceId: string,
  state: ShiftAppState
): Promise<void> {
  await sbFetch("shiftpilot_workspaces?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: workspaceId,
      version: state.version,
      week_start_iso: state.weekStartIso,
      policy: state.policy,
      metrics: state.metrics,
      updated_at: new Date().toISOString(),
    }),
  });

  await sbFetch(
    `shiftpilot_operators?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
    { method: "DELETE" }
  );
  if (state.operators.length > 0) {
    await sbFetch("shiftpilot_operators", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        state.operators.map((op, index) => ({
          workspace_id: workspaceId,
          id: op.id,
          full_name: op.fullName,
          email: op.email,
          team: op.team,
          role_title: op.roleTitle,
          hourly_rate_eur: op.hourlyRateEur,
          certifications: op.certifications,
          status: op.status,
          sort_order: index,
        }))
      ),
    });
  }

  await sbFetch(
    `shiftpilot_shifts?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
    { method: "DELETE" }
  );
  if (state.shifts.length > 0) {
    await sbFetch("shiftpilot_shifts", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        state.shifts.map((shift, index) => ({
          workspace_id: workspaceId,
          id: shift.id,
          team: shift.team,
          shift_label: shift.shiftLabel,
          shift_type: shift.shiftType,
          start_iso: shift.startIso,
          end_iso: shift.endIso,
          duration_hours: shift.durationHours,
          required_certifications: shift.requiredCertifications,
          assigned_operator_id: shift.assignedOperatorId,
          previous_operator_id: shift.previousOperatorId,
          status: shift.status,
          callout_reason: shift.calloutReason,
          callout_intent: shift.calloutIntent,
          overtime_cost_delta_eur: shift.overtimeCostDeltaEur,
          sort_order: index,
        }))
      ),
    });
  }

  await sbFetch(
    `shiftpilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
    { method: "DELETE" }
  );
  if (state.auditLog.length > 0) {
    await sbFetch("shiftpilot_audit_log", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        state.auditLog.map((item) => ({
          workspace_id: workspaceId,
          id: item.id,
          created_at: item.createdAt,
          actor: item.actor,
          action: item.action,
          summary: item.summary,
          metadata: item.metadata ?? null,
        }))
      ),
    });
  }

  await sbFetch(
    `shiftpilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
    { method: "DELETE" }
  );
  if (state.outbox.length > 0) {
    await sbFetch("shiftpilot_outbox", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        state.outbox.map((msg) => ({
          workspace_id: workspaceId,
          id: msg.id,
          created_at: msg.createdAt,
          channel: msg.channel,
          recipient: msg.recipient,
          subject: msg.subject,
          body: msg.body,
          status: msg.status,
        }))
      ),
    });
  }
}

export async function loadSupabaseWorkspace(
  rawWorkspaceId: string
): Promise<ShiftAppState> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const workspaces = await sbFetch<WorkspaceRow[]>(
    `shiftpilot_workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=*`
  );

  if (!workspaces || workspaces.length === 0) {
    const seed = createSeedState();
    await persistFullWorkspaceState(workspaceId, seed);
    return seed;
  }

  const ws = workspaces[0];
  const [opRows, shiftRows, auditRows, outboxRows] = await Promise.all([
    sbFetch<OperatorRow[]>(
      `shiftpilot_operators?workspace_id=eq.${encodeURIComponent(
        workspaceId
      )}&order=sort_order.asc&select=*`
    ),
    sbFetch<ShiftRow[]>(
      `shiftpilot_shifts?workspace_id=eq.${encodeURIComponent(
        workspaceId
      )}&order=sort_order.asc&select=*`
    ),
    sbFetch<AuditRow[]>(
      `shiftpilot_audit_log?workspace_id=eq.${encodeURIComponent(
        workspaceId
      )}&order=created_at.desc&limit=60&select=*`
    ),
    sbFetch<OutboxRow[]>(
      `shiftpilot_outbox?workspace_id=eq.${encodeURIComponent(
        workspaceId
      )}&order=created_at.desc&limit=40&select=*`
    ),
  ]);

  const auditLog: AuditEvent[] = (auditRows ?? []).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    actor: row.actor,
    action: row.action,
    summary: row.summary,
    metadata: row.metadata ?? undefined,
  }));

  const outbox: OutboxMessage[] = (outboxRows ?? []).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    body: row.body,
    status: row.status,
  }));

  return {
    version: ws.version,
    weekStartIso: ws.week_start_iso,
    operators: (opRows ?? []).map(mapOperatorFromRow),
    shifts: (shiftRows ?? []).map(mapShiftFromRow),
    policy: ws.policy,
    auditLog,
    outbox,
    metrics: ws.metrics,
  };
}

export type WorkspaceMutationPayload =
  | {
      type: "report_callout";
      shiftId: string;
      reason: string;
      intent: CallOutIntent;
      actor: string;
    }
  | {
      type: "assign_replacement";
      shiftId: string;
      replacementOperatorId: string;
      managerName: string;
    }
  | {
      type: "split_shift";
      shiftId: string;
      managerName: string;
    }
  | {
      type: "escalate_shift";
      shiftId: string;
      managerName: string;
      note?: string;
    }
  | {
      type: "create_operator";
      operator: Operator;
    }
  | {
      type: "update_operator";
      operator: Operator;
    }
  | {
      type: "update_policy";
      policy: LaborPolicy;
    }
  | {
      type: "record_outbox";
      message: OutboxMessage;
    }
  | {
      type: "restore_shift_coverage";
      shiftId: string;
      managerName: string;
    }
  | {
      type: "reset_workspace";
    };

export async function applySupabaseMutation(
  rawWorkspaceId: string,
  mutation: WorkspaceMutationPayload
): Promise<ShiftAppState> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const current = await loadSupabaseWorkspace(workspaceId);

  let next: ShiftAppState;
  switch (mutation.type) {
    case "report_callout":
      next = applyReportCallout(current, mutation);
      break;
    case "assign_replacement":
      next = applyAssignReplacement(current, mutation);
      break;
    case "split_shift":
      next = applySplitShift(current, mutation);
      break;
    case "escalate_shift":
      next = applyEscalateShift(current, mutation);
      break;
    case "create_operator":
      next = applyCreateOperator(current, mutation.operator);
      break;
    case "update_operator":
      next = applyUpdateOperator(current, mutation.operator);
      break;
    case "update_policy":
      next = applyUpdatePolicy(current, mutation.policy);
      break;
    case "record_outbox":
      next = applyRecordOutboxMessage(current, mutation.message);
      break;
    case "restore_shift_coverage":
      next = applyRestoreShiftCoverage(current, mutation);
      break;
    case "reset_workspace":
      next = createSeedState();
      break;
  }

  await persistFullWorkspaceState(workspaceId, next);
  return next;
}
