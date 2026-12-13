# `shiftpilot`: Architecture, Engineering & Vercel Deployment Master Plan

> **24/7 Workforce Shift Coverage, Rest-Law Compliance & Emergency Replacement Autopilot**  
> **Target Positioning:** Operations AI Architect, Workforce & Scheduling Systems Engineer, Full-Stack AI Engineer  
> **Ecosystem Synergy:** Solves hourly/shift roster coverage, mandatory 11h rest rules & overtime compliance (`0%` overlap with `hr-autopilot`, `chronos-engine`, `incidentpilot`, `call2ops`, or `expensepilot`)

---

## 1. Executive Summary & Strategic Positioning

### 1.1 Real-World Business Problem
Operations coordinators in 24/7 support desks, clinics, logistics hubs, and retail teams lose hours every week to unplanned shift disruptions:
1. **Last-Minute Sick Calls & Swaps**: An operator messages at 18:00 (*"Nu pot ajunge mâine pe tura de dimineață"*), leaving a critical senior-required shift uncovered.
2. **Labor Law Rest & Overtime Violations**: In a rush to fill a gap, supervisors accidentally assign someone whose previous shift ended only 6 hours earlier (violating the mandatory 11-hour daily rest rule) or push them over weekly 40h/48h legal overtime caps.
3. **Unclear Skill Coverage & Cost**: Picking the wrong replacement risks having zero certified seniors on night/weekend shifts or triggering unnecessary double-overtime rates when an eligible part-time operator had open capacity.

### 1.2 Differentiation from Existing Ecosystem (`0% Overlap`)
An audit of the existing projects in `B:\workgit` confirms zero functional overlap:
- **`hr-autopilot`**: Handles salaried office administration (CV intake, multi-day annual leave balances excluding public holidays, and final offboarding liquidation). It does not model hourly intervals, overnight shifts, 11h rest gaps, shift certifications, or 1.5x overtime replacement ranking.
- **`chronos-engine`**: Distributed background job and delayed-task DAG scheduler in Java 21 Virtual Threads using a hashed timing wheel and PostgreSQL partition leases. It schedules compute jobs, not human workforce shifts.
- **`incidentpilot` / `call2ops`**: Technical incident response and operational triage tooling, unrelated to labor-law roster compliance or payroll hours calculation.
- **`expensepilot` / `brief2scope` / `hirescore`**: Expense receipt auditing, project scoping, and candidate scoring, each operating in a separate business domain.
- **`shiftpilot`** *(This Project)*: **Hourly & Shift Operations Cockpit** parsing natural-language call-outs and swap requests (RO/EN), enforcing bidirectional labor-law minimum rest gaps (11h) and weekly hour ceilings (40h standard / 48h hard cap), ranking compliant replacements by overtime cost delta (1.5x) and rest margin, supporting shift splitting and escalation, displaying a visual 7-day shift grid, and exporting `.ics` shift updates and payroll hours `.csv`.

### 1.3 Portfolio, GitHub & LinkedIn Positioning
- **GitHub Metadata Coupling (12 Topics across 4 dimensions)**:
  - *Primary Domain*: `workforce-management`, `shift-scheduling`, `operations-automation`
  - *Protocols / Formats*: `ics-calendar`, `csv-export`, `json-schema`
  - *Engineering Patterns*: `constraint-solver`, `human-in-the-loop`, `labor-compliance`
  - *Stack / Category*: `nextjs`, `typescript`, `supabase`
- **90-Second Demo Hook**: Type *"Andrei nu poate veni mâine pe tura 08:00-16:00"*, watch `shiftpilot` detect that the open slot requires `Senior L2`, automatically disqualify colleagues who lack the 11h rest gap or hit the 48h cap, rank the top compliant replacement with exact overtime EUR delta, and update the roster + `.ICS` upon manager approval.

---

## 2. System Architecture

```text
+-----------------------------------------------------------------------+
|                Shift Disruption & Swap Intake Layer                   |
|   Natural-Language Call-Out (RO/EN) + Direct Shift Slot Picker        |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|             Labor Compliance & Replacement Ranking Engine             |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Call-Out / Swap Parser      |---->| Hard Labor-Law Gate         |  |
|  | - Server Key / BYOK LLM     |     | - >= 11h Rest Gap (Bidirect)|  |
|  | - Deterministic RO/EN NLP   |     | - <= Weekly Max Hours (40/48)|  |
|  +-----------------------------+     | - Required Role/Cert Match  |  |
|                                      +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |           Ranked Replacement & Overtime Cost Optimizer          |  |
|  |  - Ranks compliant staff by: 0 OT -> Cost EUR -> Rest Margin    |  |
|  |  - Explains exact disqualification reason for blocked staff     |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Manager Gate & Exports     |
|  - 7-Day Shift Roster & Staff |         |  - Assign / Split / Escalate|
|  - Rest & Overtime Rules      |         |  - Printable A4 Shift Sheet |
|  - Slack / SMS Webhook Outbox |         |  - .ICS + Payroll Hours CSV |
+-------------------------------+         +-----------------------------+
```

---

## 3. Mathematical, Algorithmic & Edge-Case Rules

### 3.1 Hard Labor Compliance Constraints
For candidate replacement operator $u$ and uncovered target shift $S^* = [t_{\text{start}}^*, t_{\text{end}}^*)$ requiring certification set $Q^*$:
1. **Availability & Identity Gate**:
   - $u$ is not `on_leave` or `unavailable`, and $u \ne u_{\text{absent}}$ (the operator who called out on $S^*$).
2. **Skill & Certification Gate**:
   - $Q^* \subseteq \text{Skills}(u)$. Missing certifications report exact missing badges.
3. **Zero Overlap & Bidirectional Daily Rest Invariant**:
   - Shifts are stored as exact UTC/ISO timestamps so overnight (`16:00-00:00`) and post-midnight (`00:00-08:00`) boundaries evaluate cleanly without calendar-day drift.
   - For every existing shift $S \in \text{Shifts}(u)$ (excluding $S^*$ itself):
     - Overlap check: $S.\text{start} < S^*.\text{end} \land S^*.\text{start} < S.\text{end}$ blocks immediately with exact overlapping shift label.
     - Predecessor rest gap (if $S.\text{end} \le S^*.\text{start}$): $\text{gap}_{\text{before}} = (S^*.\text{start} - S.\text{end}) / 3600000 \ge R_{\min}$ (default `11h`).
     - Successor rest gap (if $S^*.\text{end} \le S.\text{start}$): $\text{gap}_{\text{after}} = (S.\text{start} - S^*.\text{end}) / 3600000 \ge R_{\min}$ (default `11h`).
   - Example edge cases handled:
     - `Evening 16:00-00:00` followed immediately by `Night 00:00-08:00` yields `0.0h` rest and is blocked.
     - `Night 00:00-08:00` on the same day as `Evening 16:00-00:00` yields `8.0h` rest and is blocked.
     - Assigning `Evening 16:00-00:00` before an operator's existing next-day `Morning 08:00-16:00` yields `8.0h` successor rest and is blocked.
4. **Weekly Hours & Overtime Pricing**:
   - $H_{\text{week}}(u) = \sum_{S \in \text{Shifts}(u)} \text{dur}(S)$ inside the active 7-day roster window.
   - $H_{\text{new}}(u) = H_{\text{week}}(u) + \text{dur}(S^*)$.
   - Blocked if $H_{\text{new}}(u) > H_{\text{hardMax}}$ (default `48h/week`).
   - Incremental overtime hours:
     $$H_{\text{ot}}(u) = \max(0, H_{\text{new}}(u) - H_{\text{standard}}) - \max(0, H_{\text{week}}(u) - H_{\text{standard}})$$
   - Regular incremental hours: $H_{\text{reg}}(u) = \text{dur}(S^*) - H_{\text{ot}}(u)$.
   - Shift replacement cost in EUR:
     $$\text{Cost}(u) = H_{\text{reg}}(u) \cdot r_u + H_{\text{ot}}(u) \cdot r_u \cdot m_{\text{ot}}$$
   - Overtime premium delta in EUR:
     $$\Delta_{\text{ot}}(u) = H_{\text{ot}}(u) \cdot r_u \cdot (m_{\text{ot}} - 1)$$
     (where $r_u$ is `hourlyRateEur` and $m_{\text{ot}}$ is `overtimeMultiplier`, default `1.5`).

### 3.2 Deterministic Replacement Ranking
All compliant candidates are sorted deterministically by:
1. `overtimeHoursAdded` ascending (`0h` overtime preferred first)
2. `totalShiftCostEur` ascending (lowest EUR payroll impact)
3. `restMarginHours` descending (best-rested operator wins ties)
4. `weeklyHoursBefore` ascending (fair workload distribution)
5. `name` ascending (deterministic tie-breaker)

Disqualified staff remain visible in an **"Excluded by Policy"** audit breakdown showing exact reasons (overlap, insufficient rest before/after shift, missing certification, weekly 48h cap exceeded, or operator leave status).

### 3.3 Shift Splitting, Swaps & Escalation Edge Cases
- **Split Shift (4h + 4h)**: When an 8-hour uncovered shift cannot be filled cleanly by one person due to rest-gap or 48h constraints, the manager can split the slot into two contiguous sub-shifts (`Part A` and `Part B`), each independently validated by the compliance engine.
- **Swap Requests**: If the call-out text expresses a swap (*"Maria cere schimb pentru tura de vineri noapte"*), the parser tags `intent = "swap"` so the manager can assign a compliant replacement directly.
- **Escalation**: If no compliant internal operator exists or the manager chooses *Escalate*, the shift moves to `escalated` status, logs an audit record, and dispatches an urgent outbox alert.

### 3.4 Security & Cost Guardrails
- `1,000`-char limit on call-out / swap text inputs.
- Per-IP rate limits on AI parsing and webhook dispatch endpoints.
- Anti-SSRF validator on webhook URLs (blocks private IPv4/IPv6 ranges, loopback, link-local, cloud metadata IPs, and non-HTTP/HTTPS schemes).
- CSV formula-injection neutralization (`'`, leading `=`, `+`, `-`, `@`, tab, CR) and RFC 5545 `.ics` escaping.

## 4. Core Workflows, Human Gates & UI Routes

1. **`/` - Shift Operations Command Center**:
   - Clickable KPI cards: Uncovered Shifts, Active Operators, Weekly Overtime Hours, Compliance Checks Passed.
   - Autopilot vs. Human Responsibility Matrix + Audit Trail + Integration Outbox.
2. **`/swaps` - Call-Out Intake & Replacement Optimizer**:
   - Quick scenarios (*"Sick Call: Night Desk Senior"*, *"Swap Request: Friday Night"*) + natural-language RO/EN parser + manual shift selector.
   - Displays Top Ranked Compliant Replacements (hours, rest gap, overtime EUR delta) AND the transparent **"Excluded by Policy"** breakdown.
   - **Human Gate**: Manager picks a replacement and clicks *Confirm Assignment & Dispatch*, *Split Shift (4h + 4h)*, or *Escalate*.
3. **`/roster` - 7-Day Visual Shift Grid & Export**:
   - Interactive weekly grid across shifts (`Morning 08:00-16:00`, `Evening 16:00-00:00`, `Night 00:00-08:00`) highlighting uncovered slots, overtime warnings, `.ICS` individual/weekly shift download, A4 printable weekly schedule, and payroll hours CSV export.
4. **`/team` - Operators, Certifications & Labor Rules**:
   - Manage operators, hourly rates, certifications (`L1 Support`, `L2 Senior`, `On-Call Lead`, `Triage Nurse`, `Cold-Chain Lead`), min rest hours (`11h`), and weekly overtime thresholds (`40h` / `48h`), plus payroll CSV export.

## 5. UX, Accessibility & Persistence Standards

- **English-Only SaaS UI (`EN`) + Multi-Language Call-Out Parsing (RO/EN)**: Clean English operations interface without UI language-switcher boilerplate, while parsing shift call-outs written in Romanian or English.
- **Authentic Product Chrome**: No `"2-Min Demo Guide"` drawer, no side Q&A chatbot drawer, and no `"Reset Demo"` button in the top navigation bar (session-scoped state in Supabase / `localStorage`, with optional sample restore tucked inside Settings).
- **Responsive & Accessible**: Clean mobile shift cards (`md:hidden`) alongside desktop 7-day timeline (`320px`-`1920px`), `white-space: nowrap; flex-shrink: 0` on badges/buttons, Escape + click-outside modal close, WCAG AA contrast.

## 6. Directory Structure & Persistence

```text
B:\workgit\shiftpilot\
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Shift Command Center
│   │   ├── swaps/page.tsx                   # Call-Out Parser & Replacement Ranker
│   │   ├── roster/page.tsx                  # 7-Day Shift Timeline, A4 Print & .ICS
│   │   ├── team/page.tsx                    # Operators, Skills, Rest Policy & CSV
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           └── parse-callout/route.ts
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, PrintableDoc, AuditOutbox
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts, request-config.ts
│       ├── domain/                          # compliance.ts, ranker.ts, roster-ics.ts, payroll-csv.ts
│       ├── data/seed.ts                     # 10 operators across 3 teams + 7-day shift seed
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/
├── .env.example
├── package.json
├── README.md
└── MASTER_PLAN.md
```
