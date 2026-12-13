import {
  Operator,
  ParsedCallOut,
  ParsedCallOutSchema,
  ShiftSlot,
} from "../storage/types";
import { parseCallOutDeterministic } from "./fallback";
import { ResolvedAiConfig } from "./request-config";

function buildPrompt(params: {
  text: string;
  operators: Operator[];
  shifts: ShiftSlot[];
  weekStartIso: string;
}): string {
  const operatorList = params.operators
    .map((op) => `- ${op.id}: ${op.fullName} (${op.team}, certs: ${op.certifications.join("/")})`)
    .join("\n");

  const shiftList = params.shifts
    .slice(0, 30)
    .map(
      (s) =>
        `- ${s.id}: ${s.team} | ${s.shiftLabel} | ${s.shiftType} | ${s.startIso} to ${s.endIso} | assigned=${s.assignedOperatorId ?? "none"} | status=${s.status}`
    )
    .join("\n");

  return [
    "You parse 24/7 shift call-outs and swap requests written in Romanian or English.",
    "Return ONLY valid JSON matching this schema:",
    `{
  "operatorId": string | null,
  "operatorNameGuess": string | null,
  "shiftId": string | null,
  "dayOffsetFromWeekStart": integer 0..6 | null,
  "shiftTypeGuess": "morning" | "evening" | "night" | "split" | null,
  "intent": "callout" | "swap",
  "reason": string (concise English summary),
  "confidence": number 0..1,
  "detectedLanguage": "ro" | "en" | "mixed"
}`,
    `Week start UTC: ${params.weekStartIso}`,
    "Operators:",
    operatorList,
    "Shifts:",
    shiftList,
    `Message: ${JSON.stringify(params.text.slice(0, 1000))}`,
  ].join("\n");
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("No JSON object found in model output.");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

async function callGemini(apiKey: string, prompt: string): Promise<unknown> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(9000),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const payload = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return extractJsonObject(text);
}

async function callOpenAi(apiKey: string, prompt: string): Promise<unknown> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Return strictly JSON matching the requested schema." },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = payload.choices?.[0]?.message?.content ?? "";
  return extractJsonObject(text);
}

async function callAnthropic(apiKey: string, prompt: string): Promise<unknown> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 512,
      temperature: 0.1,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const payload = (await res.json()) as {
    content?: Array<{ text?: string }>;
  };
  const text = payload.content?.[0]?.text ?? "";
  return extractJsonObject(text);
}

export async function parseCallOutWithAi(params: {
  text: string;
  operators: Operator[];
  shifts: ShiftSlot[];
  weekStartIso: string;
  referenceDate?: Date;
  aiConfig: ResolvedAiConfig;
}): Promise<ParsedCallOut> {
  const deterministicFallback = (fallbackReason: string | null = null): ParsedCallOut => ({
    ...parseCallOutDeterministic({
      text: params.text,
      operators: params.operators,
      shifts: params.shifts,
      weekStartIso: params.weekStartIso,
      referenceDate: params.referenceDate,
    }),
    fallbackReason,
  });

  if (params.aiConfig.provider === "deterministic" || !params.aiConfig.apiKey) {
    return deterministicFallback(null);
  }

  const prompt = buildPrompt({
    text: params.text,
    operators: params.operators,
    shifts: params.shifts,
    weekStartIso: params.weekStartIso,
  });

  try {
    let rawJson: unknown;
    if (params.aiConfig.provider === "gemini") {
      rawJson = await callGemini(params.aiConfig.apiKey, prompt);
    } else if (params.aiConfig.provider === "openai") {
      rawJson = await callOpenAi(params.aiConfig.apiKey, prompt);
    } else {
      rawJson = await callAnthropic(params.aiConfig.apiKey, prompt);
    }

    const parsed = ParsedCallOutSchema.safeParse({
      ...(typeof rawJson === "object" && rawJson !== null ? rawJson : {}),
      source: params.aiConfig.provider,
      fallbackReason: null,
    });

    if (!parsed.success) {
      return deterministicFallback(
        `Model output from ${params.aiConfig.provider} did not match schema; deterministic RO/EN parser used.`
      );
    }

    // Ensure returned shiftId and operatorId actually exist in the active workspace
    const fallbackShiftId = deterministicFallback().shiftId;
    const fallbackOpId = deterministicFallback().operatorId;
    const validShift = params.shifts.some((s) => s.id === parsed.data.shiftId)
      ? parsed.data.shiftId
      : fallbackShiftId;
    const validOp = params.operators.some((o) => o.id === parsed.data.operatorId)
      ? parsed.data.operatorId
      : fallbackOpId;

    return {
      ...parsed.data,
      shiftId: validShift,
      operatorId: validOp,
      fallbackReason: null,
    };
  } catch (error) {
    const reasonDetail =
      error instanceof Error ? error.message.slice(0, 80) : "request failed";
    return deterministicFallback(
      `External ${params.aiConfig.provider} parser unavailable (${reasonDetail}); deterministic RO/EN parser used.`
    );
  }
}
