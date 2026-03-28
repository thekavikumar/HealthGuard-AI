# Local Development Guide

## Prerequisites

- Node.js 20+
- pnpm 9+ (`npm install -g pnpm@9`)
- Docker Desktop (for Postgres + Redis)

## 1. Clone and Install

```bash
git clone https://github.com/YOUR_ORG/healthguard-ai.git
cd healthguard-ai
pnpm install
```

## 2. Environment Variables

```bash
cp .env.example .env
# Edit .env with your Auth0 credentials (see docs/auth0-setup.md)
# The following defaults work without changes for local dev:
# DATABASE_URL=postgresql://healthguard:healthguard@localhost:5432/healthguard
# REDIS_URL=redis://localhost:6379
# MOCK_OAUTH_JWT_SECRET=mock-oauth-signing-secret-local-dev-only
```

## 3. Start Infrastructure

```bash
docker compose up -d
# Starts Postgres on :5432 and Redis on :6379
```

## 4. Run Database Migrations

```bash
pnpm db:migrate
```

## 5. Seed Demo Account

```bash
pnpm --filter @healthguard/mock-portals seed
```

## 6. Start All Services

Open 4 terminals (or use a process manager like `tmux`):

```bash
# Terminal 1: Mock OAuth server (port 4000)
pnpm --filter @healthguard/mock-portals dev:oauth

# Terminal 2: Mock FHIR server (port 4001)
pnpm --filter @healthguard/mock-portals dev:fhir

# Terminal 3: API server (port 3001)
pnpm --filter @healthguard/api dev

# Terminal 4: Frontend (port 3000)
pnpm --filter @healthguard/web dev
```

Or start everything with Turbo:
```bash
pnpm dev
```

## 7. Open the App

Navigate to http://localhost:3000 and click **"Try as Demo Patient →"**

The demo account is pre-loaded with:
- 3 connected portals (athenahealth, CVS Pharmacy, Cigna)
- 1 unresolved medication conflict (Rosuvastatin 40mg vs 20mg)
- 1 critical drug interaction alert (Clarithromycin + Rosuvastatin) — step-up MFA required
- 1 pre-visit brief for a cardiology appointment on 2026-03-29
- 4 total alerts across severity levels

## Running Jobs Manually (Dev)

```bash
# Trigger the alert scan manually
curl -X POST http://localhost:3001/jobs/daily-alert-scan

# Trigger brief check
curl -X POST http://localhost:3001/jobs/brief-check
```

## Useful Commands

```bash
pnpm typecheck        # Run TypeScript checks across all packages
pnpm build            # Build all packages for production
pnpm db:generate      # Generate new Drizzle migration after schema changes
pnpm db:migrate       # Apply pending migrations
```

## Ports

| Service | Port |
|---------|------|
| Frontend (Next.js) | 3000 |
| Backend API (Express) | 3001 |
| Mock OAuth Server | 4000 |
| Mock FHIR Server | 4001 |
| PostgreSQL | 5432 |
| Redis | 6379 |
