# Auth0 Tenant Setup Guide

Complete these steps once before running HealthGuard AI locally or deploying to production.

## Prerequisites

- Auth0 account (free tier works for development)
- Auth0 CLI installed: `npm install -g auth0-cli` and `auth0 login`

---

## Step 1: Create the Regular Web App (Frontend)

In the Auth0 dashboard → Applications → Create Application:

- **Name:** HealthGuard AI
- **Type:** Regular Web Application

Under Settings:
- **Allowed Callback URLs:** `http://localhost:3000/api/auth/callback, https://YOUR_DOMAIN.vercel.app/api/auth/callback`
- **Allowed Logout URLs:** `http://localhost:3000, https://YOUR_DOMAIN.vercel.app`
- **Allowed Web Origins:** `http://localhost:3000, https://YOUR_DOMAIN.vercel.app`

Save. Copy **Client ID** and **Client Secret** to `.env`:
```
AUTH0_CLIENT_ID=...
AUTH0_CLIENT_SECRET=...
AUTH0_ISSUER_BASE_URL=https://YOUR_TENANT.auth0.com
```

Enable **Passwordless** connections:
- Authentication → Passwordless → Enable Email (magic link)
- This powers the "Try as Demo Patient →" one-click login

---

## Step 2: Create the API (Resource Server)

Applications → APIs → Create API:

- **Name:** HealthGuard API
- **Identifier:** `https://api.healthguard.ai` (this is the `AUTH0_AUDIENCE` value)
- **Signing Algorithm:** RS256

Under Permissions, add:
| Permission | Description |
|---|---|
| `read:health-data` | Read health graph data |
| `write:health-data` | Modify health data (resolve conflicts) |
| `read:alerts` | Read alerts |
| `write:alerts` | Acknowledge alerts |
| `read:briefs` | Read pre-visit briefs |
| `create:share-tokens` | Generate doctor share links |
| `require:stepup` | Trigger step-up MFA (used by Actions) |

---

## Step 3: Create the Machine-to-Machine App (Token Vault + Backend)

Applications → Create Application:

- **Name:** HealthGuard API Server
- **Type:** Machine to Machine
- Authorize it against the **Auth0 Management API** with scopes:
  - `read:users`, `update:users`
  - `create:connections`, `read:connections`, `delete:connections`

Copy **Client ID** and **Client Secret** to `.env`:
```
AUTH0_MANAGEMENT_CLIENT_ID=...
AUTH0_MANAGEMENT_CLIENT_SECRET=...
```

---

## Step 4: Enable Auth0 Token Vault

> Token Vault is available on Auth0 paid plans. Request access at auth0.com/docs/secure/tokens/token-vault if not yet enabled on your tenant.

In the Auth0 Dashboard → Token Vault → Enable

### Register Mock Portal Connections

For each portal, add a Token Vault connection:

**athenahealth:**
- Connection name: `athenahealth`
- Authorization URL: `http://localhost:4000/athenahealth/authorize`
- Token URL: `http://localhost:4000/athenahealth/token`
- Scopes: `patient/Patient.read patient/Condition.read patient/MedicationRequest.read patient/Observation.read patient/Immunization.read patient/Appointment.read`
- Client ID: `healthguard-ai` (any string — mock server doesn't validate)
- Client Secret: `mock-secret` (any string)

**cvs-pharmacy:**
- Authorization URL: `http://localhost:4000/cvs-pharmacy/authorize`
- Token URL: `http://localhost:4000/cvs-pharmacy/token`
- Scopes: `rx-history:read refill:read`

**cigna:**
- Authorization URL: `http://localhost:4000/cigna/authorize`
- Token URL: `http://localhost:4000/cigna/token`
- Scopes: `coverage:read claims:read benefits:read`

Copy the Token Vault base URL to `.env`:
```
TOKEN_VAULT_BASE_URL=https://YOUR_TENANT.us.auth0.com
```

---

## Step 5: Create Auth0 Actions (Step-Up Authentication)

Actions → Library → Build Custom Action → Login / Post Login

### Action: Enforce Step-Up MFA

```javascript
exports.onExecutePostLogin = async (event, api) => {
  // If the access token request includes require:stepup scope,
  // enforce MFA re-authentication
  const requestedScopes = event.transaction?.requested_scopes ?? [];

  if (requestedScopes.includes('require:stepup')) {
    if (!event.authentication?.methods?.some(m => m.name === 'mfa')) {
      api.authentication.challengeWithAny([{ type: 'otp' }, { type: 'push-notification' }]);
    }
  }
};
```

Deploy the action and add it to the **Login flow**.

---

## Step 6: Auth0 Fine-Grained Authorization (FGA) for Doctor Shares

Auth0 FGA (formerly Okta FGA) → Create Store:

- **Store name:** healthguard-ai
- Copy **Store ID**, **Client ID**, **Client Secret** to `.env`:
```
FGA_STORE_ID=...
FGA_CLIENT_ID=...
FGA_CLIENT_SECRET=...
```

### Authorization Model

Apply this model in FGA Dashboard → Model:

```
model
  schema 1.1

type user

type health_summary
  relations
    define owner: [user]
    define viewer: [user] or owner

type share_token
  relations
    define owner: [user]
    define can_view: [user] or owner
```

This model lets the API check: "Can this bearer of share_token X view health_summary Y?" without exposing the patient's own Auth0 identity.

---

## Step 7: Enable Passwordless Demo Login

Authentication → Passwordless → Email:
- Enable magic link (no OTP code — single click)
- Set magic link lifetime to 15 minutes

The demo account email `alex.demo@healthguard.ai` should be pre-created in your Auth0 tenant:
- User Management → Users → Create User
- Email: `alex.demo@healthguard.ai`
- Connection: `email` (passwordless)
- This user's `sub` should match `auth0|demo-patient-001` in the seed script

---

## Environment Variables Checklist

After completing all steps, your `.env` should have:

```bash
AUTH0_SECRET=<openssl rand -hex 32>
AUTH0_BASE_URL=http://localhost:3000
AUTH0_ISSUER_BASE_URL=https://YOUR_TENANT.auth0.com
AUTH0_CLIENT_ID=<web app client id>
AUTH0_CLIENT_SECRET=<web app client secret>
AUTH0_AUDIENCE=https://api.healthguard.ai
AUTH0_MANAGEMENT_CLIENT_ID=<m2m client id>
AUTH0_MANAGEMENT_CLIENT_SECRET=<m2m client secret>
TOKEN_VAULT_BASE_URL=https://YOUR_TENANT.us.auth0.com
FGA_STORE_ID=<fga store id>
FGA_CLIENT_ID=<fga client id>
FGA_CLIENT_SECRET=<fga client secret>
DATABASE_URL=postgresql://healthguard:healthguard@localhost:5432/healthguard
REDIS_URL=redis://localhost:6379
MOCK_PORTAL_BASE_URL=http://localhost:4000
MOCK_FHIR_BASE_URL=http://localhost:4001
MOCK_OAUTH_JWT_SECRET=mock-oauth-signing-secret-local-dev-only
```
