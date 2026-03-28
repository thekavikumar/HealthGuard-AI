import { OpenFgaClient, CredentialsMethod } from '@openfga/sdk';

const FGA_STORE_ID = process.env['FGA_STORE_ID'];
const FGA_CLIENT_ID = process.env['FGA_CLIENT_ID'];
const FGA_CLIENT_SECRET = process.env['FGA_CLIENT_SECRET'];
const AUTH0_ISSUER = process.env['AUTH0_ISSUER_BASE_URL'];

const PLACEHOLDER_VALUES = ['placeholder', '', undefined];

/** Returns true only when all FGA env vars are set to real (non-placeholder) values. */
function isFgaConfigured(): boolean {
  return (
    !PLACEHOLDER_VALUES.includes(FGA_STORE_ID) &&
    !PLACEHOLDER_VALUES.includes(FGA_CLIENT_ID) &&
    !PLACEHOLDER_VALUES.includes(FGA_CLIENT_SECRET) &&
    !PLACEHOLDER_VALUES.includes(AUTH0_ISSUER)
  );
}

let fgaClient: OpenFgaClient | null = null;

function getFgaClient(): OpenFgaClient {
  if (fgaClient) return fgaClient;

  if (!FGA_STORE_ID || !FGA_CLIENT_ID || !FGA_CLIENT_SECRET || !AUTH0_ISSUER) {
    throw new Error('FGA_STORE_ID, FGA_CLIENT_ID, FGA_CLIENT_SECRET, and AUTH0_ISSUER_BASE_URL are required for FGA');
  }

  fgaClient = new OpenFgaClient({
    apiUrl: 'https://api.us1.fga.dev',
    storeId: FGA_STORE_ID,
    credentials: {
      method: CredentialsMethod.ClientCredentials,
      config: {
        apiTokenIssuer: AUTH0_ISSUER.replace('https://', ''),
        apiAudience: 'https://api.us1.fga.dev/',
        clientId: FGA_CLIENT_ID,
        clientSecret: FGA_CLIENT_SECRET,
      },
    },
  });

  return fgaClient;
}

/**
 * Grant a share token read access to a user's health summary.
 * Called when a doctor share link is created.
 */
export async function grantShareAccess(shareToken: string, userId: string): Promise<void> {
  if (!isFgaConfigured()) {
    console.warn('[FGA] Not configured — skipping grantShareAccess. Share will work without fine-grained authorization.');
    return;
  }
  const client = getFgaClient();
  await client.write({
    writes: [
      {
        user: `user:${shareToken}`,
        relation: 'viewer',
        object: `health_summary:${userId}`,
      },
    ],
  });
}

/**
 * Revoke a share token's access to a user's health summary.
 * Called when the patient revokes a share link.
 */
export async function revokeShareAccess(shareToken: string, userId: string): Promise<void> {
  if (!isFgaConfigured()) {
    console.warn('[FGA] Not configured — skipping revokeShareAccess.');
    return;
  }
  const client = getFgaClient();
  await client.write({
    deletes: [
      {
        user: `user:${shareToken}`,
        relation: 'viewer',
        object: `health_summary:${userId}`,
      },
    ],
  });
}

/**
 * Check if a share token has access to a user's health summary.
 * Called when a doctor accesses a share link.
 */
export async function checkShareAccess(shareToken: string, userId: string): Promise<boolean> {
  if (!isFgaConfigured()) {
    console.warn('[FGA] Not configured — permitting share access by default. Configure FGA for fine-grained authorization.');
    return true;
  }
  const client = getFgaClient();
  const result = await client.check({
    user: `user:${shareToken}`,
    relation: 'viewer',
    object: `health_summary:${userId}`,
  });
  return result.allowed ?? false;
}
