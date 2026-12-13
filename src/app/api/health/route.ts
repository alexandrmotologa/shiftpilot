import { NextResponse } from "next/server";
import { resolveAiConfig } from "@/lib/ai/request-config";
import { isSupabaseConfigured } from "@/lib/storage/supabase-server";

export async function GET() {
  const ai = resolveAiConfig();
  return NextResponse.json({
    ok: true,
    service: "shiftpilot",
    storage: isSupabaseConfigured() ? "supabase" : "local",
    aiMode: ai.provider === "deterministic" ? "deterministic-fallback" : ai.provider,
    timestamp: new Date().toISOString(),
  });
}
