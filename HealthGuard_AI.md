# HealthGuard AI

## Your Autonomous Health Co-Pilot — Hackathon Project Proposal

> **Hackathon:** Authorized to Act: Auth0 for AI Agents
> **Core requirement:** Auth0 Token Vault
> **Category:** Healthcare × Agentic AI × Identity Security

---

## The Problem Worth Solving

The average American has health data scattered across 4–7 different portals — their GP's system, a specialist's EHR, a pharmacy app, an insurance portal, and a wearable. None of these talk to each other. The result:

- Doctors make decisions with incomplete information
- Patients walk into appointments unprepared, forgetting to mention critical symptoms or ask the right questions
- Drug interactions slip through because no single system has the full medication list
- Critical health gaps (overdue screenings, vaccine boosters, out-of-range labs) are never surfaced proactively

HealthGuard AI solves all of this. It's not a chatbot you ask questions to. It's an **always-on autonomous agent** that watches your health data continuously, connects every dot, and acts on your behalf — with your explicit consent, and within tightly scoped permission boundaries enforced by Auth0 Token Vault.

---

## What HealthGuard AI Actually Does

### 1. Unified Health Intelligence Layer

The orchestrator agent maintains a living, reconciled health graph for each user. It continuously pulls from:

- **Patient portals** (mock Epic, mock athenahealth) via OAuth-scoped tokens stored in Auth0 Token Vault
- **Pharmacy networks** (mock CVS Pharmacy portal) for the full medication history
- **Wearables** (Google Fit — mocked with synthetic data for the demo account)

When the same data appears in two sources with different values (medication dosages, allergy lists, diagnoses), the conflict detection engine flags it, presents both versions to the user, and asks for confirmation before finalizing the health graph. This reconciliation step alone is more valuable than anything a single-portal app can offer.

### 2. Proactive Alert Agent

This is the "always watching" brain. Running on a daily schedule, it evaluates the health graph against a rules engine:

- **Drug interaction detection:** When a new prescription is logged, it cross-references against all current medications and known allergies using the live OpenFDA Drug Interaction API.
- **Overdue screenings:** Flags gaps like "Your last colonoscopy was 12 years ago. You're now in the recommended screening window."
- **Vaccine gap monitoring:** Compares immunization history against CDC adult schedule recommendations.
- **Lab trend analysis:** Surfaces correlations in the health graph (e.g., rising HbA1c alongside declining sleep hours over 3 months).

Before any alert that involves a sensitive action, Auth0's **step-up authentication** is triggered — the user re-authenticates before the agent proceeds.

### 3. Pre-Visit Brief Generator

48 hours before any scheduled appointment (seeded into the demo account; calendar sync is a post-hackathon extension), the Pre-Visit Brief Agent kicks off:

1. Pulls the most recent records from the relevant specialist's mock portal
2. Summarizes health changes since the last visit with that provider
3. Cross-references the reason for the visit against the full health graph
4. Generates 5 evidence-backed, personalized questions via Gemini — specific ones like: _"Your LDL hasn't been tested in 14 months and you're on 40mg Rosuvastatin. Ask about retesting and whether your dose needs adjusting given the recent weight change."_
5. Compiles a PDF summary the patient can hand to the doctor, formatted for fast clinical review

### 4. Doctor Dashboard (Consent-Gated)

A shareable, time-limited view for healthcare providers. The patient generates a share token (valid for 24–72 hours) that gives their doctor read-only access to a curated summary.

- Zero raw credential exposure — the doctor never gets OAuth tokens
- Granular scope: patient controls exactly which categories are included (medications yes, mental health history no)
- Full audit log of what was accessed and when
- Revokable at any time with a single tap

---

## Why Auth0 Token Vault Is the Perfect Fit

This is not token vault bolted on as an afterthought. Token Vault is **architecturally central** to HealthGuard AI because healthcare data is the most sensitive category of personal information.

| Challenge                                           | How Token Vault Solves It                                                                          |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 3+ OAuth tokens across different health portals     | Single vault stores, encrypts, and refreshes all tokens without the app ever seeing credentials    |
| Agent acting on behalf of user while user is asleep | Token Vault enables async agent-initiated API calls without interactive login                      |
| Different portals require different OAuth scopes    | Per-service scope management — the pharmacy agent only has pharmacy scopes, never portal scopes    |
| Step-up auth before high-stakes actions             | Auth0 native step-up flow triggered before high-risk alert confirmations or new source connections |
| Audit requirements for medical data access          | Token Vault + Auth0 logs every token usage event with timestamp and actor identity                 |
| Doctor share tokens                                 | Auth0 Actions + Token Vault to issue scoped, time-limited read tokens for third-party viewers      |
| User revokes access to one source                   | Single API call to Token Vault, credential deleted, agent immediately loses access to that source  |

The security model is the product. Every healthcare data access is:

- Scoped to the minimum permissions needed
- Logged with a full audit trail
- Revocable without breaking other connections
- Accompanied by clear user-facing consent language ("The Pharmacy Agent has read access to your CVS medication history. Last accessed: 2 hours ago.")

---

## Tech Stack

### Backend

**Language & Runtime:** Node.js 20 (TypeScript)
Chosen for its async-first model — perfect for an agent orchestrator managing multiple concurrent API calls across health data sources.

**Agent Orchestration:** LangGraph (LangChain's stateful agent framework)

- Models each sub-agent as a graph node
- Handles conditional routing ("if drug interaction detected → trigger step-up auth → notify user → await confirmation → proceed")
- Durable execution: if a brief generation job is interrupted, the state persists and resumes

**LLM:** Gemini 2.0 Flash via Vertex AI
Used for: pre-visit brief generation, question synthesis, conflict resolution explanations, alert narration. Not used for raw data retrieval — that's deterministic API calls.
Accessed via Cloud Run service account IAM (`roles/aiplatform.user`) — no separate API key needed.

**Auth:** Auth0 (Universal Login + Token Vault + Actions)

- Universal Login for user authentication
- Token Vault for all third-party OAuth tokens
- Auth0 Actions for custom step-up auth triggers and consent logging
- Fine-Grained Authorization (FGA) for the doctor share token permission model

**Database:** Cloud SQL (PostgreSQL) via Google Cloud

- Fully managed PostgreSQL — automatic backups, failover, and point-in-time recovery
- Health graph stored as structured records with full version history
- Conflict log table for reconciliation decisions
- Alert history and acknowledgement tracking
- All data encrypted at rest; PII columns use column-level encryption
- Backend connects via Cloud SQL Auth Proxy — no public database exposure

**Job Queue:** BullMQ backed by Cloud Memorystore (Redis)

- Fully managed Redis — no self-managed cluster
- Powers scheduled agent runs (daily alert scans, pre-visit brief generation)
- Handles retry logic for flaky mock portal APIs

**File Storage:** Google Cloud Storage

- Pre-visit brief PDFs stored in a private GCS bucket, served via signed URLs (time-limited, patient-scoped)
- Bucket IAM ensures only the backend service account can write

**APIs & Integrations:**

- **OpenFDA Drug Interaction API** — live, free, no auth needed
- **Mock FHIR Portal Servers** (self-hosted on Cloud Run) — simulate athenahealth, Epic, and CVS Pharmacy with realistic synthetic patient data in FHIR R4 format. Real portal OAuth requires approved developer accounts that take weeks; mock servers let judges experience the full flow authentically.
- **Mock OAuth Authorization Server** (self-hosted) — simulates portal login/consent screens. Judges click "Connect athenahealth" → realistic fake consent page → approve → token stored in Auth0 Token Vault. The Token Vault integration is fully real; only the upstream portal is simulated.

### Frontend

**Framework:** Next.js 14 (App Router)
**Styling:** Tailwind CSS + shadcn/ui
**Auth SDK:** Auth0 Next.js SDK (`@auth0/nextjs-auth0`)

Key UI surfaces:

- **Connection Hub** — onboarding flow where users connect each data source. Each card shows: data accessed, scopes requested, last accessed timestamp, one-click revoke.
- **Health Graph Dashboard** — timeline view of the user's health history with conflict flags, alert history, and upcoming appointment briefs
- **Alert Center** — real-time feed of proactive alerts grouped by urgency, each with a "why is this important" Gemini explanation
- **Pre-Visit Brief** — clean, printable view generated 48h before appointments
- **Doctor Share** — shareable link generator with scope selector and expiry picker

### Infrastructure

**Frontend Hosting:** Vercel
Next.js App Router deploys natively on Vercel — zero config, preview deployments included.

**Backend Hosting:** Google Cloud Run
The Express + LangGraph API and mock portal servers each run as separate containerized Cloud Run services:

- Auto-scales to zero when idle (cost-efficient for a hackathon)
- Each service is isolated by its own service account with least-privilege IAM
- Internal service-to-service calls use Cloud Run's built-in identity tokens

**Background Jobs & Scheduling:** Cloud Run Jobs + Cloud Scheduler

- Agent tasks (daily alert scans, pre-visit brief generation) run as **Cloud Run Jobs**
- **Cloud Scheduler** triggers jobs on cron schedules (e.g., daily alert scan at 06:00)

**Secrets Management:** Google Secret Manager

- All OAuth client secrets, Auth0 credentials, and database passwords stored in Secret Manager
- Cloud Run services access secrets via IAM-bound service accounts — no secrets in code

**Monitoring & Observability:**

- **Google Cloud Logging** — structured logs from all Cloud Run services; agent action logs stream here automatically
- **Google Cloud Monitoring** — uptime checks and dashboards for alert latency and API error rates
- **Sentry** — frontend and backend exception tracking

---

## The Agent Architecture In Depth

```
User Identity (Auth0)
        │
        ▼
┌─────────────────────────────────────────────────┐
│              Orchestrator Agent                 │
│         (LangGraph stateful graph)              │
│                                                 │
│  Auth0 Token Vault ◄──────────────────────────  │
│  (holds all OAuth tokens per user)              │
└──────┬──────────┬───────────┬───────────────────┘
       │          │           │
       ▼          ▼           ▼
  Portal      Pharmacy    Wearables
  Agent        Agent       Agent
       │          │           │
       └──────────┴─────┬─────┘
                        │
                        ▼
              Health Graph (Postgres)
                        │
              ┌─────────┼──────────┐
              ▼         ▼          ▼
           Alert    Pre-Visit   Doctor
           Agent    Brief Agent  Share
              │         │          │
              ▼         ▼          ▼
           Notify    Generate    Auth0
           User       PDF        FGA
```

Each sub-agent is sandboxed — it only receives the token(s) it needs for its specific job, scoped by Token Vault. The Pharmacy Agent cannot accidentally call the Portal API. The Orchestrator coordinates but never exposes one agent's token context to another.

---

## Security Model — The Differentiator

Most hackathon projects treat auth as a checkbox. HealthGuard AI treats the security model as a first-class feature.

### Principle of Least Privilege, Operationalized

Each sub-agent is provisioned with exactly the OAuth scopes it needs:

| Agent          | Scopes                                                                             |
| -------------- | ---------------------------------------------------------------------------------- |
| Portal Agent   | `patient/Patient.read`, `patient/Condition.read`, `patient/MedicationRequest.read` |
| Pharmacy Agent | `rx-history:read`, `refill:read`                                                   |
| Doctor Share   | Custom token via Auth0 Actions, time-limited, read-only, single-user bound         |

### Step-Up Authentication Triggers

Auth0's step-up auth is invoked (requiring fresh MFA) before:

- Connecting a new data source for the first time
- Acknowledging a high-risk drug interaction alert
- Generating a doctor share token
- Revoking all access (destructive — confirm it's the real user)

### Consent Transparency UI

Every connected source is displayed in the Connection Hub with:

- Plain-English description of exactly what data is accessed
- Scopes listed in human-readable form (not OAuth jargon)
- Timestamp of last access
- Which agent actions triggered the last access
- One-tap revoke

The user is never surprised by what the agent has done. Every action is visible in a detailed audit log.

---

## What Makes This Stand Out from Other Submissions

### 1. Real Healthcare Pain Point

This isn't a toy. The fragmentation of medical records is a documented, widespread problem. It affects outcomes. Building an agent that meaningfully addresses it is intrinsically impactful — and healthcare-focused judges will recognize this immediately.

### 2. The Auth Story Is Woven In, Not Bolted On

Token Vault isn't "used because the hackathon requires it." It's the only way this product could possibly work safely. Each OAuth connection is a real credential with real regulatory implications. Token Vault's architecture — where the agent acts _through_ the vault without ever holding tokens directly — maps perfectly to HIPAA's minimum necessary standard.

### 3. Multi-Agent Architecture with Real Coordination

Most hackathon submissions use a single LLM call and call it "agentic." HealthGuard AI has four distinct sub-agents with different permissions, different schedules, different failure modes, and a stateful orchestrator managing them via LangGraph.

### 4. Step-Up Auth As a Product Feature

Rather than hiding step-up authentication, HealthGuard AI surfaces it as a trust signal: "We're about to confirm a drug interaction alert. Confirm it's you." This matches the judging criteria exactly — high-stakes actions are identified and protected.

### 5. The Doctor Share Model

Time-limited, scope-limited, revocable read tokens for third parties is a genuinely novel interaction pattern. Auth0 FGA makes it possible. It's a concrete, demonstrable feature that judges can interact with live.

### 6. Conflict Detection and Reconciliation

No other health app attempts to reconcile data across portals. Surfacing conflicts between two portals — and having the user authoritatively resolve them — is a unique and deeply practical feature.

---

## Judge / Live Demo Access

The live deployment is at **[your-domain].vercel.app**. Judges can try everything without creating an account or owning any health portal credentials.

### One-Click Demo Login

The landing page has a single prominent button: **"Try as Demo Patient →"**

This triggers a passwordless Auth0 login that signs the judge into a pre-seeded demo account. No signup form, no email verification, no portal credentials required. The demo account arrives pre-loaded with:

- 3 mock portals already "connected" (athenahealth, CVS Pharmacy, Cigna Insurance) with synthetic patient data stored in Token Vault
- 1 active medication conflict flagged between the athenahealth and pharmacy records (ready to resolve)
- 1 drug interaction alert fired and waiting for acknowledgement (uses live OpenFDA API against synthetic meds)
- 1 pre-visit brief generated for a cardiology appointment in 2 days (Gemini-generated, personalized to the synthetic patient)
- Token Vault audit log showing all agent access events

### What Judges Can Actually Interact With

| Action | Works Live? | Notes |
|---|---|---|
| One-click demo login | Yes | Auth0 passwordless |
| View Connection Hub (connected portals) | Yes | 3 mock portals pre-connected |
| Connect a new mock portal | Yes | Full mock OAuth → Token Vault flow |
| Resolve medication conflict | Yes | Updates health graph in real-time |
| Acknowledge drug interaction alert | Yes | Step-up MFA fires before confirmation |
| View and download pre-visit brief PDF | Yes | Gemini-generated, stored in GCS |
| Generate doctor share link | Yes | Auth0 FGA, time-limited, scoped |
| Open doctor share link in incognito | Yes | Read-only view, no login needed |
| Revoke a portal connection | Yes | Token deleted from vault instantly |
| Connect real Epic/athenahealth | No | Requires approved Epic developer sandbox |

### Mock Portal OAuth Flow (How It Works)

When a judge clicks "Connect athenahealth":
1. Redirects to the self-hosted mock OAuth server
2. Displays a realistic fake athenahealth consent screen listing the exact FHIR scopes being requested
3. Judge clicks "Allow" — no credentials needed
4. Mock server issues an OAuth token and redirects back
5. **Auth0 Token Vault receives and stores the token** — this part is completely real
6. Agent calls the mock FHIR server, which returns synthetic patient records in FHIR R4 format

The judges experience the exact same consent and token flow as the real product. The only fake part is the upstream portal.

---

## Demo Script (For the 3-Minute Video)

**0:00–0:30 — Hook**
Open on the problem: show two different health portals showing different medication lists for the same person. Ask: "Which one does your doctor see?"

**0:30–1:00 — Connection Flow**
Walk through connecting a mock athenahealth and pharmacy portal. Show the Auth0 consent screen, the scopes being requested, the Token Vault confirmation. Emphasize: "Your credentials never touch our servers."

**1:00–1:30 — Conflict Detection**
System detects a medication dosage discrepancy between portals. Shows the conflict card, user resolves it. Health graph updates.

**1:30–2:00 — Drug Interaction Alert**
Alert fires using live OpenFDA data. Step-up auth is triggered. User confirms. Alert logged with full audit trail.

**2:00–2:30 — Pre-Visit Brief**
Show the Gemini-generated pre-visit brief for an upcoming appointment — personalized questions, health summary, conflict flags. User downloads PDF.

**2:30–3:00 — Doctor Share**
Generate a 24-hour share link with scoped access. Show the doctor's view in incognito. Show the revoke button. End on: "This is what healthcare agents should look like."

---

## Judging Criteria Mapping

| Criterion               | How HealthGuard AI Addresses It                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Security Model**      | Least-privilege token scoping per agent, step-up auth on high-risk actions, full audit logs via Token Vault            |
| **User Control**        | Connection Hub with plain-English consent, per-source revoke, audit trail visible to user                              |
| **Technical Execution** | LangGraph orchestration, BullMQ on Cloud Memorystore, Cloud Run Jobs + Cloud Scheduler, Auth0 FGA for share tokens     |
| **Design**              | Three distinct UI surfaces (Connection Hub, Alert Center, Doctor Share) with thoughtful UX for a sensitive domain      |
| **Potential Impact**    | Healthcare data fragmentation affects hundreds of millions of patients globally; this directly improves care quality   |
| **Insight Value**       | Surfaces a concrete pattern: "agentic healthcare apps need per-source token isolation, not a single merged credential" |

---

## Potential Extensions (Post-Hackathon)

- **Real portal integrations:** Connect actual Epic/athenahealth sandboxes once developer approval is obtained
- **Calendar sync:** Google Calendar / Apple Calendar integration to auto-detect upcoming appointments for brief generation
- **Caregiver mode:** A parent or adult child authorized as a secondary agent operator for an elderly relative's health data, via Auth0 Organizations
- **Clinical trial matching:** Cross-reference health graph against ClinicalTrials.gov eligibility criteria
- **Emergency access protocol:** One-time, time-limited emergency token that a first responder can activate via QR code on a medical ID card

---

## Repository Structure

```
healthguard-ai/
├── apps/
│   ├── web/                    # Next.js frontend (deployed to Vercel)
│   │   ├── app/
│   │   │   ├── (auth)/         # Auth0 callback routes
│   │   │   ├── dashboard/      # Health graph dashboard
│   │   │   ├── connections/    # Connection Hub
│   │   │   ├── alerts/         # Alert center
│   │   │   └── share/[token]/  # Doctor share view
│   │   └── components/
│   ├── api/                    # Express + LangGraph backend (Cloud Run)
│   │   ├── agents/
│   │   │   ├── orchestrator.ts
│   │   │   ├── portal-agent.ts
│   │   │   ├── pharmacy-agent.ts
│   │   │   └── wearables-agent.ts
│   │   ├── jobs/               # BullMQ job definitions
│   │   ├── auth/               # Auth0 Token Vault integration
│   │   └── db/                 # Drizzle ORM + migrations (Cloud SQL)
│   └── mock-portals/           # Self-hosted mock OAuth + FHIR servers (Cloud Run)
│       ├── oauth/              # Mock OAuth server (simulates portal consent screens)
│       │   ├── athenahealth/
│       │   ├── cvs-pharmacy/
│       │   └── cigna/
│       ├── fhir/               # Mock FHIR R4 data server
│       │   ├── patients/       # Synthetic patient demographics
│       │   ├── conditions/     # Synthetic diagnoses
│       │   ├── medications/    # Synthetic medication lists (with intentional conflict)
│       │   └── observations/   # Synthetic lab results + vitals
│       └── seed/               # Demo account seeder
├── packages/
│   ├── health-graph/           # Shared health data types (FHIR R4)
│   └── token-vault-client/     # Typed Auth0 Token Vault wrapper
└── docs/
    └── architecture.md
```

---

## One-Line Pitch

> HealthGuard AI is an autonomous health agent that aggregates, reconciles, and acts on your medical data across every portal — with Auth0 Token Vault ensuring your credentials never leave the vault, every agent operates with minimum necessary permissions, and every action is logged, consented, and revocable.

---

_Built for the Authorized to Act: Auth0 for AI Agents Hackathon_
