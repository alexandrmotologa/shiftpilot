import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, extractClientIp } from "@/lib/ai/rate-limit";
import { assertSafeWebhookUrl } from "@/lib/utils/security";

const DispatchWebhookSchema = z.object({
  webhookUrl: z.string().trim().url().max(500).optional(),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(1500),
  shiftId: z.string().trim().min(1).max(80).optional(),
});

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`webhook:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Webhook dispatch rate limit exceeded. Retry in ${limit.resetAfterSeconds}s.`,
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

  const parsed = DispatchWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook dispatch payload." },
      { status: 400 }
    );
  }

  const targetUrlRaw =
    parsed.data.webhookUrl || process.env.SHIFTPILOT_OUTBOX_WEBHOOK_URL?.trim();

  if (!targetUrlRaw) {
    return NextResponse.json({
      ok: true,
      delivered: false,
      mode: "outbox-only",
      message: "Notification logged in ShiftPilot Outbox (no external webhook URL configured).",
    });
  }

  let safeUrl: URL;
  try {
    safeUrl = await assertSafeWebhookUrl(targetUrlRaw);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Webhook URL rejected by SSRF guardrails.",
      },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(safeUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "ShiftPilot-Outbox/1.0",
      },
      body: JSON.stringify({
        source: "shiftpilot",
        subject: parsed.data.subject,
        body: parsed.data.body,
        shiftId: parsed.data.shiftId ?? null,
        dispatchedAt: new Date().toISOString(),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: `Webhook endpoint returned HTTP ${res.status}.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      delivered: true,
      status: res.status,
      mode: "webhook-dispatched",
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to deliver webhook request within timeout." },
      { status: 502 }
    );
  }
}
