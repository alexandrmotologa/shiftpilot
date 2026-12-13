import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, extractClientIp } from "@/lib/ai/rate-limit";
import {
  applySupabaseMutation,
  isSupabaseConfigured,
  loadSupabaseWorkspace,
  sanitizeWorkspaceId,
  WorkspaceMutationPayload,
} from "@/lib/storage/supabase-server";
import {
  CALLOUT_INTENTS,
  LaborPolicySchema,
  OperatorSchema,
  OutboxMessageSchema,
} from "@/lib/storage/types";

const MutationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("report_callout"),
    shiftId: z.string().min(1).max(80),
    reason: z.string().min(1).max(360),
    intent: z.enum(CALLOUT_INTENTS),
    actor: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal("assign_replacement"),
    shiftId: z.string().min(1).max(80),
    replacementOperatorId: z.string().min(1).max(64),
    managerName: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal("split_shift"),
    shiftId: z.string().min(1).max(80),
    managerName: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal("escalate_shift"),
    shiftId: z.string().min(1).max(80),
    managerName: z.string().min(1).max(120),
    note: z.string().max(300).optional(),
  }),
  z.object({
    type: z.literal("create_operator"),
    operator: OperatorSchema,
  }),
  z.object({
    type: z.literal("update_operator"),
    operator: OperatorSchema,
  }),
  z.object({
    type: z.literal("update_policy"),
    policy: LaborPolicySchema,
  }),
  z.object({
    type: z.literal("record_outbox"),
    message: OutboxMessageSchema,
  }),
  z.object({
    type: z.literal("restore_shift_coverage"),
    shiftId: z.string().min(1).max(80),
    managerName: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal("reset_workspace"),
  }),
]);

const WorkspacePostSchema = z.object({
  workspaceId: z.string().min(1).max(64),
  mutation: MutationSchema,
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ mode: "local" });
  }

  const { searchParams } = new URL(request.url);
  const workspaceId = sanitizeWorkspaceId(searchParams.get("workspaceId"));

  try {
    const state = await loadSupabaseWorkspace(workspaceId);
    return NextResponse.json({ mode: "supabase", workspaceId, state });
  } catch (error) {
    return NextResponse.json(
      {
        mode: "local",
        warning:
          error instanceof Error
            ? error.message
            : "Supabase unavailable; falling back to local mode.",
      },
      { status: 200 }
    );
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase persistence is not configured on this deployment." },
      { status: 400 }
    );
  }

  const ip = extractClientIp(request);
  const limit = checkRateLimit(`workspace:${ip}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${limit.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = WorkspacePostSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid workspace mutation payload." },
      { status: 400 }
    );
  }

  try {
    const state = await applySupabaseMutation(
      parsed.data.workspaceId,
      parsed.data.mutation as WorkspaceMutationPayload
    );
    return NextResponse.json({ ok: true, state });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to apply workspace mutation.",
      },
      { status: 400 }
    );
  }
}
