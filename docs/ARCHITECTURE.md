# ShiftPilot Architecture

## Overview

ShiftPilot is a Next.js App Router application written in TypeScript with deterministic domain rules in `src/lib/domain/`, resilient AI and fallback parsing in `src/lib/ai/`, and dual-mode persistence in `src/lib/storage/`.

## Module Boundaries

1. **Domain Layer (`src/lib/domain/`)**
   - `compliance.ts`: Validates operator availability, required shift certifications, shift overlaps, bidirectional minimum rest gaps (`minRestHours`, default 11h), weekly standard hours (`40h`), hard weekly ceilings (`48h`), and 1.5x overtime cost deltas.
   - `ranker.ts`: Evaluates the entire roster for a target shift and returns two deterministic lists: `compliant` candidates sorted by overtime hours added, total shift cost in EUR, rest margin, and current weekly hours, plus `excluded` candidates with structured policy rejection reasons.
   - `roster-ics.ts`: Generates RFC 5545 `.ics` calendars with escaped text fields and UTC timestamps.
   - `payroll-csv.ts`: Aggregates weekly hours, overtime hours, and gross EUR pay per operator with CSV formula neutralization.

2. **AI Intake and Guardrails (`src/lib/ai/`)**
   - `request-config.ts`: Reads optional BYOK provider headers (`x-ai-provider`, `x-ai-key`) or server environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`).
   - `client.ts`: Calls the selected LLM provider with JSON schema instructions and validates output strictly with Zod.
   - `fallback.ts`: Deterministic RO/EN call-out and swap parser that handles diacritics, relative days (`azi`/`today`, `maine`/`tomorrow`), weekday names, explicit hour ranges, and shift names.
   - `rate-limit.ts`: Per-IP sliding-window limiter protecting AI and webhook endpoints.

3. **Persistence (`src/lib/storage/`)**
   - `types.ts`: Canonical Zod schemas and TypeScript interfaces for `Operator`, `ShiftSlot`, `CallOutEvent`, `LaborPolicy`, `AuditEvent`, `OutboxMessage`, and `ShiftAppState`.
   - `supabase-server.ts`: Server-side REST adapter for isolated `shiftpilot_*` Postgres tables protected by `x-shiftpilot-server-secret`.
   - `local-store.ts` and `store.tsx`: Pure state reducers and React context provider synchronizing mutations to `/api/workspace` when Supabase is configured or persisting per-session state in `localStorage`.

4. **Security (`src/lib/utils/security.ts` and `src/lib/utils/csv.ts`)**
   - Blocks loopback, private RFC 1918, link-local, CGNAT, IPv6 ULA, and cloud metadata endpoints before issuing outbound webhook requests.
   - Sanitizes CSV cells beginning with formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
