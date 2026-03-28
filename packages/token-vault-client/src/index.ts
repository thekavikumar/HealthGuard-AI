// Auth0 Token Vault Client for HealthGuard AI
// Wraps the Auth0 Token Vault API with typed methods

export type PortalId = 'athenahealth' | 'cvs-pharmacy' | 'cigna' | 'google-fit';

export interface TokenVaultConfig {
  domain: string;                  // Auth0 tenant domain (e.g. YOUR_TENANT.auth0.com)
  managementClientId: string;      // M2M app client ID for Management API
  managementClientSecret: string;  // M2M app client secret
  tokenVaultBaseUrl: string;       // Token Vault base URL
}

export interface ConnectionMetadata {
  portalId: PortalId;
  userId: string;
  connectionId: string;
  scopes: string[];
  lastAccessedAt?: Date;
  status: 'active' | 'revoked' | 'expired';
}

export interface TokenResponse {
  accessToken: string;
  expiresAt: Date;
  scopes: string[];
}

export interface InitiateConnectionResult {
  authorizationUrl: string;
  state: string;
}

export class TokenVaultClient {
  private config: TokenVaultConfig;
  private managementToken: string | null = null;
  private managementTokenExpiry: Date | null = null;

  constructor(config: TokenVaultConfig) {
    this.config = config;
  }

  private async getManagementToken(): Promise<string> {
    // Return cached token if still valid (with 60s buffer)
    if (
      this.managementToken &&
      this.managementTokenExpiry &&
      this.managementTokenExpiry > new Date(Date.now() + 60_000)
    ) {
      return this.managementToken;
    }

    const response = await fetch(`https://${this.config.domain}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: this.config.managementClientId,
        client_secret: this.config.managementClientSecret,
        audience: `https://${this.config.domain}/api/v2/`,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to get management token: ${response.statusText}`);
    }

    const data = await response.json() as { access_token: string; expires_in: number };
    this.managementToken = data.access_token;
    this.managementTokenExpiry = new Date(Date.now() + data.expires_in * 1000);
    return this.managementToken;
  }

  /**
   * Generate the authorization URL to initiate a Token Vault OAuth connection.
   * The user is redirected to this URL to connect a portal.
   */
  async getConnectionUrl(
    userId: string,
    portalId: PortalId,
    scopes: string[],
    redirectUri: string,
  ): Promise<InitiateConnectionResult> {
    const managementToken = await this.getManagementToken();
    const state = crypto.randomUUID();

    // Token Vault uses Auth0's connection initiation API
    const response = await fetch(
      `${this.config.tokenVaultBaseUrl}/api/v1/connections/${portalId}/initiate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managementToken}`,
        },
        body: JSON.stringify({
          user_id: userId,
          scopes,
          redirect_uri: redirectUri,
          state,
        }),
      },
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to initiate Token Vault connection: ${error}`);
    }

    const data = await response.json() as { authorization_url: string };
    return { authorizationUrl: data.authorization_url, state };
  }

  /**
   * Exchange OAuth authorization code — Token Vault stores the resulting token.
   * Returns the vault connection ID for future token retrieval.
   */
  async exchangeCode(
    code: string,
    state: string,
    redirectUri: string,
  ): Promise<{ connectionId: string; portalId: PortalId }> {
    const managementToken = await this.getManagementToken();

    const response = await fetch(
      `${this.config.tokenVaultBaseUrl}/api/v1/connections/callback`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managementToken}`,
        },
        body: JSON.stringify({ code, state, redirect_uri: redirectUri }),
      },
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to exchange OAuth code: ${error}`);
    }

    const data = await response.json() as { connection_id: string; portal_id: PortalId };
    return { connectionId: data.connection_id, portalId: data.portal_id };
  }

  /**
   * Retrieve a usable access token for a portal.
   * Token Vault handles refresh automatically.
   */
  async getToken(userId: string, portalId: PortalId): Promise<TokenResponse> {
    const managementToken = await this.getManagementToken();

    const response = await fetch(
      `${this.config.tokenVaultBaseUrl}/api/v1/connections/${portalId}/token?user_id=${encodeURIComponent(userId)}`,
      {
        headers: {
          Authorization: `Bearer ${managementToken}`,
        },
      },
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to get token from vault for portal ${portalId}: ${error}`);
    }

    const data = await response.json() as {
      access_token: string;
      expires_at: string;
      scopes: string[];
    };

    return {
      accessToken: data.access_token,
      expiresAt: new Date(data.expires_at),
      scopes: data.scopes,
    };
  }

  /**
   * Revoke a portal connection. Permanently deletes the token from the vault.
   */
  async revokeConnection(userId: string, portalId: PortalId): Promise<void> {
    const managementToken = await this.getManagementToken();

    const response = await fetch(
      `${this.config.tokenVaultBaseUrl}/api/v1/connections/${portalId}?user_id=${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${managementToken}`,
        },
      },
    );

    if (!response.ok && response.status !== 404) {
      const error = await response.text();
      throw new Error(`Failed to revoke Token Vault connection: ${error}`);
    }
  }

  /**
   * List all portal connections for a user with metadata.
   */
  async listConnections(userId: string): Promise<ConnectionMetadata[]> {
    const managementToken = await this.getManagementToken();

    const response = await fetch(
      `${this.config.tokenVaultBaseUrl}/api/v1/connections?user_id=${encodeURIComponent(userId)}`,
      {
        headers: {
          Authorization: `Bearer ${managementToken}`,
        },
      },
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to list Token Vault connections: ${error}`);
    }

    const data = await response.json() as Array<{
      portal_id: PortalId;
      connection_id: string;
      scopes: string[];
      last_accessed_at?: string;
      status: 'active' | 'revoked' | 'expired';
    }>;

    return data.map((conn) => ({
      portalId: conn.portal_id,
      userId,
      connectionId: conn.connection_id,
      scopes: conn.scopes,
      lastAccessedAt: conn.last_accessed_at ? new Date(conn.last_accessed_at) : undefined,
      status: conn.status,
    }));
  }
}

// Factory: creates a singleton client from environment variables
export function createTokenVaultClient(): TokenVaultClient {
  const domain = process.env['AUTH0_ISSUER_BASE_URL']?.replace('https://', '');
  if (!domain) throw new Error('AUTH0_ISSUER_BASE_URL is required');
  if (!process.env['AUTH0_MANAGEMENT_CLIENT_ID']) throw new Error('AUTH0_MANAGEMENT_CLIENT_ID is required');
  if (!process.env['AUTH0_MANAGEMENT_CLIENT_SECRET']) throw new Error('AUTH0_MANAGEMENT_CLIENT_SECRET is required');
  if (!process.env['TOKEN_VAULT_BASE_URL']) throw new Error('TOKEN_VAULT_BASE_URL is required');

  return new TokenVaultClient({
    domain,
    managementClientId: process.env['AUTH0_MANAGEMENT_CLIENT_ID'],
    managementClientSecret: process.env['AUTH0_MANAGEMENT_CLIENT_SECRET'],
    tokenVaultBaseUrl: process.env['TOKEN_VAULT_BASE_URL'],
  });
}

// PortalId is defined and exported above
