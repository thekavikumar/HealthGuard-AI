import { createRequire } from 'node:module';
import { SUBJECT_TOKEN_TYPES } from '@auth0/ai';

// Use CJS require to work around @auth0/ai-langchain ESM resolution bug
const require = createRequire(import.meta.url);
const { Auth0AI, getAccessTokenFromTokenVault } = require('@auth0/ai-langchain') as {
  Auth0AI: any;
  getAccessTokenFromTokenVault: () => string;
};

// Get the access token for a connection via Auth0 Token Vault
export const getAccessToken = async () => getAccessTokenFromTokenVault();

// Custom API Client for Token Vault token exchange (following auth0-assistant0 reference pattern)
const auth0AI = new Auth0AI({
  auth0: {
    domain: process.env['AUTH0_DOMAIN'] ?? '',
    clientId: process.env['AUTH0_CUSTOM_API_CLIENT_ID'] ?? process.env['AUTH0_CLIENT_ID'] ?? '',
    clientSecret: process.env['AUTH0_CUSTOM_API_CLIENT_SECRET'] ?? process.env['AUTH0_CLIENT_SECRET'] ?? '',
  },
});

/**
 * Create a withTokenVault wrapper for a third-party connection.
 * Follows the auth0-assistant0 reference implementation pattern.
 */
export const withConnection = (connection: string, scopes: string[]) =>
  auth0AI.withTokenVault({
    connection,
    scopes,
    accessToken: async (_: unknown, config: any) => {
      return config?.configurable?.langgraph_auth_user?.getRawAccessToken();
    },
    subjectTokenType: SUBJECT_TOKEN_TYPES.SUBJECT_TYPE_ACCESS_TOKEN,
  });

// Google Calendar connection
export const withCalendar = withConnection('google-oauth2', [
  'openid',
  'https://www.googleapis.com/auth/calendar.events',
]);

// Gmail read-only connection
export const withGmailRead = withConnection('google-oauth2', [
  'openid',
  'https://www.googleapis.com/auth/gmail.readonly',
]);

export { getAccessTokenFromTokenVault };
