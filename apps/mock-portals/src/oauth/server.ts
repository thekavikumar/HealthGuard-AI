import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID, randomBytes } from 'crypto';

const app = express();
const PORT = process.env['MOCK_OAUTH_PORT'] ?? 4000;
const JWT_SECRET = process.env['MOCK_OAUTH_JWT_SECRET'] ?? 'mock-oauth-signing-secret-local-dev-only';

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// In-memory store for authorization codes (code -> { portalId, userId, scopes, redirectUri })
const authCodes = new Map<string, {
  portalId: string;
  userId: string;
  scopes: string[];
  redirectUri: string;
  expiresAt: number;
}>();

// Portal display metadata
const PORTALS: Record<string, {
  name: string;
  logoColor: string;
  description: string;
  scopeLabels: Record<string, string>;
}> = {
  athenahealth: {
    name: 'athenahealth Patient Portal',
    logoColor: '#0052CC',
    description: 'Your primary care and specialist records from athenahealth',
    scopeLabels: {
      'patient/Patient.read': 'Your demographic information',
      'patient/Condition.read': 'Your medical conditions and diagnoses',
      'patient/MedicationRequest.read': 'Your prescriptions and medication history',
      'patient/Observation.read': 'Your lab results and vital signs',
      'patient/Immunization.read': 'Your immunization records',
      'patient/Appointment.read': 'Your upcoming appointments',
    },
  },
  'cvs-pharmacy': {
    name: 'CVS Pharmacy',
    logoColor: '#CC0000',
    description: 'Your prescription history and refill records from CVS Pharmacy',
    scopeLabels: {
      'rx-history:read': 'Your prescription history',
      'refill:read': 'Your refill status and history',
    },
  },
  cigna: {
    name: 'Cigna Health Insurance',
    logoColor: '#006699',
    description: 'Your insurance coverage and claims from Cigna',
    scopeLabels: {
      'coverage:read': 'Your insurance coverage details',
      'claims:read': 'Your claims history',
      'benefits:read': 'Your plan benefits and deductibles',
    },
  },
};

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'mock-oauth-server', portals: Object.keys(PORTALS) });
});

// GET /:portal/authorize — render consent screen
app.get('/:portal/authorize', (req, res) => {
  const { portal } = req.params;
  const { client_id, redirect_uri, response_type, scope, state } = req.query as Record<string, string>;

  const portalMeta = PORTALS[portal];
  if (!portalMeta) {
    res.status(404).send('Unknown portal');
    return;
  }

  if (response_type !== 'code') {
    res.status(400).send('Only response_type=code is supported');
    return;
  }

  const requestedScopes = (scope ?? '').split(' ').filter(Boolean);
  const scopeListItems = requestedScopes
    .map(s => {
      const label = portalMeta.scopeLabels[s] ?? s;
      return `<li style="margin: 6px 0; color: #374151;">✓ ${label}</li>`;
    })
    .join('');

  // Render a realistic-looking consent screen
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${portalMeta.name} — Authorize Access</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f9fafb; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
    .card { background: white; border-radius: 12px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); max-width: 440px; width: 100%; margin: 24px; }
    .header { background: ${portalMeta.logoColor}; color: white; padding: 24px; border-radius: 12px 12px 0 0; }
    .header h1 { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
    .header p { font-size: 13px; opacity: 0.85; }
    .body { padding: 24px; }
    .app-badge { display: flex; align-items: center; gap: 12px; padding: 12px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; margin-bottom: 20px; }
    .app-badge .icon { width: 40px; height: 40px; background: #16a34a; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: white; font-weight: 700; font-size: 18px; flex-shrink: 0; }
    .app-badge .info strong { font-size: 14px; color: #111827; display: block; }
    .app-badge .info span { font-size: 12px; color: #6b7280; }
    .permissions h2 { font-size: 14px; font-weight: 600; color: #111827; margin-bottom: 10px; }
    .permissions ul { list-style: none; padding: 0; font-size: 14px; }
    .notice { margin-top: 16px; padding: 10px 14px; background: #fefce8; border: 1px solid #fde68a; border-radius: 8px; font-size: 12px; color: #92400e; }
    .actions { padding: 20px 24px; border-top: 1px solid #e5e7eb; display: flex; gap: 12px; }
    .btn { flex: 1; padding: 12px; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer; border: none; }
    .btn-deny { background: #f3f4f6; color: #374151; }
    .btn-deny:hover { background: #e5e7eb; }
    .btn-allow { background: ${portalMeta.logoColor}; color: white; }
    .btn-allow:hover { opacity: 0.9; }
    .demo-badge { text-align: center; padding: 8px; font-size: 11px; color: #9ca3af; border-top: 1px solid #f3f4f6; border-radius: 0 0 12px 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>${portalMeta.name}</h1>
      <p>${portalMeta.description}</p>
    </div>
    <div class="body">
      <div class="app-badge">
        <div class="icon">H</div>
        <div class="info">
          <strong>HealthGuard AI</strong>
          <span>wants to access your ${portalMeta.name} data</span>
        </div>
      </div>
      <div class="permissions">
        <h2>HealthGuard AI will be able to read:</h2>
        <ul>${scopeListItems}</ul>
      </div>
      <div class="notice">
        Your credentials are never shared with HealthGuard AI. Access is stored securely in Auth0 Token Vault and can be revoked at any time.
      </div>
    </div>
    <form method="POST" action="/${portal}/authorize/callback">
      <input type="hidden" name="client_id" value="${client_id ?? ''}">
      <input type="hidden" name="redirect_uri" value="${redirect_uri ?? ''}">
      <input type="hidden" name="scope" value="${scope ?? ''}">
      <input type="hidden" name="state" value="${state ?? ''}">
      <input type="hidden" name="portal" value="${portal}">
      <div class="actions">
        <button type="button" class="btn btn-deny" onclick="window.location.href='${redirect_uri ?? '/'}?error=access_denied&state=${state ?? ''}'">Deny</button>
        <button type="submit" class="btn btn-allow">Allow Access</button>
      </div>
    </form>
    <div class="demo-badge">⚙️ Mock portal — for HealthGuard AI demo purposes only</div>
  </div>
</body>
</html>`;

  res.send(html);
});

// POST /:portal/authorize/callback — user clicked "Allow", issue auth code
app.post('/:portal/authorize/callback', (req, res) => {
  const { portal } = req.params;
  const { redirect_uri, scope, state } = req.body as Record<string, string>;

  const code = randomBytes(32).toString('hex');
  const scopes = (scope ?? '').split(' ').filter(Boolean);

  // Store code with 60s TTL
  authCodes.set(code, {
    portalId: portal,
    userId: 'demo-patient-001', // In real flow this comes from the portal's own auth
    scopes,
    redirectUri: redirect_uri ?? '',
    expiresAt: Date.now() + 60_000,
  });

  // Clean up expired codes
  for (const [k, v] of authCodes) {
    if (v.expiresAt < Date.now()) authCodes.delete(k);
  }

  const redirectUrl = new URL(redirect_uri ?? 'http://localhost:3001');
  redirectUrl.searchParams.set('code', code);
  if (state) redirectUrl.searchParams.set('state', state);

  res.redirect(redirectUrl.toString());
});

// POST /:portal/token — exchange code for access token (or refresh)
app.post('/:portal/token', (req, res) => {
  const { portal } = req.params;
  const { grant_type, code, refresh_token } = req.body as Record<string, string>;

  if (grant_type === 'authorization_code') {
    const stored = authCodes.get(code ?? '');
    if (!stored || stored.expiresAt < Date.now() || stored.portalId !== portal) {
      res.status(400).json({ error: 'invalid_grant', error_description: 'Authorization code expired or invalid' });
      return;
    }

    authCodes.delete(code ?? '');

    const accessToken = jwt.sign(
      {
        sub: stored.userId,
        portal,
        scopes: stored.scopes,
        iss: `mock-oauth-server/${portal}`,
      },
      JWT_SECRET,
      { expiresIn: '1h', jwtid: randomUUID() },
    );

    const newRefreshToken = jwt.sign(
      { sub: stored.userId, portal, type: 'refresh' },
      JWT_SECRET,
      { expiresIn: '30d', jwtid: randomUUID() },
    );

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: newRefreshToken,
      scope: stored.scopes.join(' '),
    });
    return;
  }

  if (grant_type === 'refresh_token') {
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(refresh_token ?? '', JWT_SECRET) as jwt.JwtPayload;
    } catch {
      res.status(400).json({ error: 'invalid_grant', error_description: 'Refresh token expired or invalid' });
      return;
    }

    if (payload['type'] !== 'refresh' || payload['portal'] !== portal) {
      res.status(400).json({ error: 'invalid_grant' });
      return;
    }

    const accessToken = jwt.sign(
      { sub: payload['sub'], portal, iss: `mock-oauth-server/${portal}` },
      JWT_SECRET,
      { expiresIn: '1h', jwtid: randomUUID() },
    );

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
    });
    return;
  }

  res.status(400).json({ error: 'unsupported_grant_type' });
});

// OpenID Connect discovery endpoint (some OAuth clients need this)
app.get('/:portal/.well-known/openid-configuration', (req, res) => {
  const { portal } = req.params;
  const base = `http://localhost:${PORT}/${portal}`;
  res.json({
    issuer: base,
    authorization_endpoint: `${base}/authorize`,
    token_endpoint: `${base}/token`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
  });
});

app.listen(PORT, () => {
  console.log(`Mock OAuth server running on http://localhost:${PORT}`);
  console.log(`Portals: ${Object.keys(PORTALS).join(', ')}`);
});

export { JWT_SECRET };
export default app;
