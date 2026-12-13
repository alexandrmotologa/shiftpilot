import { NextResponse } from "next/server";
import { z } from "zod";
import { parseCallOutWithAi } from "@/lib/ai/client";
import { checkRateLimit, extractClientIp } from "@/lib/ai/rate-limit";
import { resolveAiConfig } from "@/lib/ai/request-config";
import { OperatorSchema, ShiftSlotSchema } from "@/lib/storage/types";

const ParseCallOutRequestSchema = z.object({
  text: z.string().trim().min(3).max(1000),
  operators: z.array(OperatorSchema).min(1).max(100),
  shifts: z.array(ShiftSlotSchema).min(1).max(200),
  weekStartIso: z.string().datetime(),
  referenceDateIso: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`ai-parse:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit reached for call-out parsing. Retry in ${limit.resetAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = ParseCallOutRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid call-out intake payload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const aiConfig = resolveAiConfig(request.headers);
  const referenceDate = parsed.data.referenceDateIso
    ? new Date(parsed.data.referenceDateIso)
    : new Date();

  const result = await parseCallOutWithAi({
    text: parsed.data.text,
    operators: parsed.data.operators,
    shifts: parsed.data.shifts,
    weekStartIso: parsed.data.weekStartIso,
    referenceDate,
    aiConfig,
  });

  return NextResponse.json({
    ok: true,
    parsed: result,
    providerMode: aiConfig.source,
  });
}
