import { Router } from 'express';
import { requireAuth, requireStepUp, getUserSub } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import {
  getActiveConnections,
  upsertPortalConnection,
  revokePortalConnection,
  logAuditEvent,
} from '../db/queries.js';
import type { PortalId } from '@healthguard/health-graph';

const router = Router();

const AUTH0_DOMAIN = process.env['AUTH0_DOMAIN'] ?? '';
const AUTH0_CLIENT_ID = process.env['AUTH0_MANAGEMENT_CLIENT_ID'] ?? process.env['AUTH0_CLIENT_ID'] ?? '';
const AUTH0_CLIENT_SECRET = process.env['AUTH0_MANAGEMENT_CLIENT_SECRET'] ?? process.env['AUTH0_CLIENT_SECRET'] ?? '';

// Cached Management API token
let managementToken: string | null = null;
let managementTokenExpiry = 0;

async function getManagementToken(): Promise<string> {
  if (managementToken && Date.now() < managementTokenExpiry) return managementToken;

  const res = await fetch(`https://${AUTH0_DOMAIN}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      audience: `https://${AUTH0_DOMAIN}/api/v2/`,
    }),
  });

  if (!res.ok) throw new Error(`Failed to get Management API token: ${res.status}`);

  const data = await res.json() as { access_token: string; expires_in: number };
  managementToken = data.access_token;
  managementTokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return managementToken;
}

const PORTAL_SCOPES: Record<string, string[]> = {
  athenahealth: ['patient/Patient.read', 'patient/Condition.read', 'patient/MedicationRequest.read', 'patient/Observation.read', 'patient/Immunization.read', 'patient/Appointment.read'],
  'cvs-pharmacy': ['rx-history:read', 'refill:read'],
  cigna: ['coverage:read', 'claims:read', 'benefits:read'],
};

// GET /api/connections — list all portal connections for the user
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const connections = await getActiveConnections(req.dbUser!.id);

    const enriched = connections.map(conn => ({
      ...conn,
      lastAccessedAt: null,
      vaultStatus: conn.status,
    }));

    res.json({ connections: enriched });
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:portalId/init — start OAuth flow, returns redirect URL
router.post('/:portalId/init', requireAuth, requireStepUp, syncUser, async (req, res, next) => {
  try {
    const { portalId } = req.params;
    const scopes = PORTAL_SCOPES[portalId];
    if (!scopes) {
      res.status(400).json({ error: 'Unknown portal', portalId });
      return;
    }

    // Use Auth0's authorize endpoint for the connection
    const callbackUrl = `${process.env['API_BASE_URL']}/api/connections/callback`;
    const state = crypto.randomUUID();

    const authorizationUrl = new URL(`https://${AUTH0_DOMAIN}/authorize`);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('client_id', AUTH0_CLIENT_ID);
    authorizationUrl.searchParams.set('redirect_uri', callbackUrl);
    authorizationUrl.searchParams.set('scope', `openid offline_access ${scopes.join(' ')}`);
    authorizationUrl.searchParams.set('connection', portalId);
    authorizationUrl.searchParams.set('state', state);
    authorizationUrl.searchParams.set('access_type', 'offline');

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'INITIATE_CONNECTION',
      resource: 'PortalConnection',
      portal: portalId,
      metadata: { scopes },
    });

    res.json({ authorizationUrl: authorizationUrl.toString(), state });
  } catch (err) {
    next(err);
  }
});

// GET /api/connections/callback — OAuth callback
router.get('/callback', async (req, res, next) => {
  try {
    const { code, state, error, connection } = req.query as Record<string, string>;

    if (error) {
      res.redirect(`${process.env['AUTH0_BASE_URL']}/connections?error=${encodeURIComponent(error)}`);
      return;
    }

    const portalId = connection ?? 'unknown';
    res.redirect(`${process.env['AUTH0_BASE_URL']}/connections?connected=${portalId}`);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/connections/:portalId — revoke portal connection
router.delete('/:portalId', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { portalId } = req.params;

    // Mark revoked in DB
    await revokePortalConnection(req.dbUser!.id, portalId);

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'REVOKE_CONNECTION',
      resource: 'PortalConnection',
      portal: portalId,
    });

    res.json({ success: true, portalId });
  } catch (err) {
    next(err);
  }
});

export { router as connectionsRouter };
