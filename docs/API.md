# ShiftPilot API Reference

All routes are served under `/api/` using Next.js Route Handlers.

## `GET /api/health`

Returns runtime readiness, active persistence mode (`supabase` or `local`), and available AI parser configuration without exposing secret values.

**Response (`200 OK`)**
```json
{
  "ok": true,
  "storage": "local",
  "aiMode": "deterministic-fallback",
  "timestamp": "2026-12-13T21:00:00.000Z"
}
```

## `GET /api/workspace?workspaceId=<id>`

Loads the workspace state (`operators`, `shifts`, `policy`, `auditLog`, `outbox`) from Supabase when configured, seeding a default roster on first access for a given `workspaceId`.

## `POST /api/workspace`

Applies an atomic workspace mutation (`assign_replacement`, `report_callout`, `split_shift`, `escalate_shift`, `restore_shift_coverage`, `create_operator`, `update_operator`, `update_policy`, `reset_workspace`) validated by Zod.

## `POST /api/ai/parse-callout`

Parses a natural-language call-out or swap message (maximum 1,000 characters) in Romanian or English and returns the matched shift slot, extracted reason, intent (`callout` or `swap`), confidence, parser source (`gemini`, `openai`, `anthropic`, or `deterministic`), and an optional `fallbackReason` when an external LLM provider falls back to the deterministic engine.

**Request Body**
```json
{
  "text": "Andrei nu poate veni maine pe tura 08:00-16:00, febra",
  "operators": [],
  "shifts": [],
  "referenceDateIso": "2026-12-14T09:00:00.000Z"
}
```

## `POST /api/webhooks/dispatch`

Validates a target webhook URL against SSRF rules (blocking private networks, loopback, and metadata IPs) and dispatches a JSON shift-coverage notification payload, subject to per-IP rate limiting.
