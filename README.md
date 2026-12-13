<p align="center">
  <img src="docs/images/logo.png?raw=true" alt="ShiftPilot Logo" width="130" style="border-radius: 24px;" />
</p>

<h1 align="center">ShiftPilot</h1>

<p align="center">
  24/7 workforce shift coverage and labor-law compliance cockpit for rest-gap validation, overtime cost ranking, 7-day scheduling, and ICS/CSV exports.
</p>

<p align="center">
  <a href="https://shiftpilot-lovat.vercel.app">Live Demo</a> &bull;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/API.md">API Reference</a> &bull;
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <img src="docs/images/shiftpilot_demo.gif?raw=true" alt="ShiftPilot End-to-End Walkthrough" width="820" />
</p>

## Overview

ShiftPilot is built with Next.js App Router, TypeScript, Tailwind CSS, Zod, and optional Supabase Postgres persistence. It parses natural-language call-outs and swap requests in Romanian and English, enforces bidirectional 11-hour daily rest rules and 40h/48h weekly hour caps, ranks compliant replacements by overtime cost impact, and exports RFC 5545 `.ics` shift updates and payroll `.csv` sheets after manager approval.

## Ecosystem Differentiation (0% Overlap)

ShiftPilot solves hourly 24/7 operations scheduling and has zero functional overlap with sibling repositories in the portfolio:

- **hr-autopilot**: Handles salaried office hiring, multi-day annual leave balances, and offboarding liquidation. It does not model hourly shift boundaries, overnight transitions, or 11-hour rest invariants.
- **chronos-engine**: Schedules background compute tasks with Java 21 virtual threads and a hashed timing wheel.
- **shiftpilot**: Manages human shift rosters across Support Desk, Clinic Triage, and Cold-Chain Logistics teams with labor-law compliance gates, 1.5x overtime cost optimization, shift splitting, and calendar/payroll exports.

## Screenshots

### Operations Command Center
![Operations Command Center](docs/images/dashboard-command-center.png?raw=true)

### Call-Out Intake and Replacement Optimizer
![Call-Out Intake and Replacement Optimizer](docs/images/swaps-replacement-ranker.png?raw=true)

### 7-Day Visual Shift Roster
![7-Day Visual Shift Roster](docs/images/roster-7day-grid.png?raw=true)

### Operators, Certifications, and Labor Policy
![Operators, Certifications, and Labor Policy](docs/images/team-compliance-rules.png?raw=true)

### Responsive Mobile Roster
<p align="center">
  <img src="docs/images/mobile-responsive.png?raw=true" alt="ShiftPilot Mobile Roster" width="320" />
</p>

## Core Workflows

1. **Operations Command Center (`/`)**
   Displays live KPI cards for uncovered slots, active operators, weekly overtime hours, and compliance checks passed, along with the Autopilot vs. Human Gate matrix, audit trail, and notification outbox.

2. **Call-Out Intake and Replacement Optimizer (`/swaps`)**
   Accepts natural-language disruption messages (for example, `"Andrei nu poate veni maine pe tura 08:00-16:00, are febra"` or `"Maria Popa requests a swap for Friday night shift 00:00-08:00"`) or direct shift selection. Identifies the affected slot, flags required certifications, evaluates every active operator against overlap, 11-hour bidirectional rest, and 48-hour weekly ceilings, and displays both ranked compliant candidates and an explicit exclusion breakdown for blocked staff. Managers can assign a replacement, restore the original operator, split an 8-hour slot into two 4-hour sub-shifts, or escalate.

3. **7-Day Visual Shift Roster (`/roster`)**
   Provides a weekly shift matrix across `Night 00:00-08:00`, `Morning 08:00-16:00`, and `Evening 16:00-00:00` slots, mobile day-by-day cards, one-click RFC 5545 `.ics` calendar downloads (per shift or full week), an A4 printable weekly schedule, and payroll hours CSV export.

4. **Operators, Certifications, and Labor Policy (`/team`)**
   Manages operator profiles, hourly rates, status (`active`, `on_leave`, `unavailable`), certifications (`L1 Support`, `L2 Senior`, `On-Call Lead`, `Triage Nurse`, `Cold-Chain Lead`), and configurable labor thresholds (`minRestHours`, `standardWeeklyHours`, `hardMaxWeeklyHours`, `overtimeMultiplier`).

## Architecture and Guardrails

- **Dual AI Execution with Deterministic Fallback**: `/api/ai/parse-callout` supports server-configured keys or session BYOK headers for Gemini, OpenAI, and Anthropic with strict Zod validation. When no external LLM key is configured or a provider fails, a deterministic RO/EN call-out parser resolves operator, day, shift window, intent, and reason locally and reports `fallbackReason` when an external call falls back.
- **Labor Compliance Engine**: Evaluates exact ISO timestamp intervals so cross-midnight transitions (`Evening 16:00-00:00` into `Night 00:00-08:00` or `Night 00:00-08:00` before `Morning 08:00-16:00`) are checked in both directions.
- **Persistence Isolation**: Uses isolated `shiftpilot_*` tables in Supabase Postgres protected by a server-side RLS secret header (`x-shiftpilot-server-secret`), with automatic session-scoped `localStorage` fallback when Supabase environment variables are absent.
- **Security Controls**: Enforces a 1,000-character intake limit, per-IP rate limiting, anti-SSRF validation on webhook dispatch URLs, CSV formula-injection neutralization, and RFC 5545 escaping.

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Run verification checks:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## License

[MIT](LICENSE)
