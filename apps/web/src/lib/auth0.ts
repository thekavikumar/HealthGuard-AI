import { getSession } from '@auth0/nextjs-auth0';

/**
 * Get the current user's access token for API calls.
 * Must be called from a server component or route handler.
 * Throws if no session exists (middleware should prevent this).
 */
export async function getAccessToken(): Promise<string> {
  const session = await getSession();
  if (!session?.accessToken) {
    throw new Error('No access token — user is not authenticated');
  }
  return session.accessToken as string;
}

/**
 * Get the current authenticated user's profile.
 * Returns null if no session exists.
 */
export async function getUser() {
  const session = await getSession();
  return session?.user ?? null;
}
