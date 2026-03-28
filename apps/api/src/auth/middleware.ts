import { auth } from 'express-oauth2-jwt-bearer';
import type { Request, Response, NextFunction } from 'express';

const AUTH0_ISSUER = process.env['AUTH0_ISSUER_BASE_URL'] ?? 'https://placeholder.auth0.com';
const AUTH0_AUDIENCE = process.env['AUTH0_AUDIENCE'] ?? 'https://api.healthguard.ai';

// Standard JWT bearer validation — verifies signature, expiry, audience
export const requireAuth = auth({
  issuerBaseURL: AUTH0_ISSUER,
  audience: AUTH0_AUDIENCE,
});

// Extract Auth0 sub (user ID) from validated JWT payload
export function getUserSub(req: Request): string {
  const sub = req.auth?.payload?.sub;
  if (!sub || typeof sub !== 'string') {
    throw new Error('No sub claim in JWT — requireAuth middleware must run first');
  }
  return sub;
}

// Verify that MFA was used in this session (checked via the `amr` claim).
// Set SKIP_STEP_UP=true to bypass during local dev before Auth0 MFA is configured.
export function requireStepUp(req: Request, res: Response, next: NextFunction): void {
  if (process.env['SKIP_STEP_UP'] === 'true') {
    next();
    return;
  }

  const amr = req.auth?.payload?.['amr'] as string[] | undefined;

  if (!amr?.includes('mfa')) {
    res.status(403).json({
      error: 'step_up_required',
      message: 'This action requires step-up authentication. Re-authenticate with MFA.',
    });
    return;
  }

  next();
}

// Require a specific permission scope in the JWT
export function requireScope(scope: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const scopes = (req.auth?.payload?.scope as string | undefined)?.split(' ') ?? [];
    if (!scopes.includes(scope)) {
      res.status(403).json({
        error: 'insufficient_scope',
        message: `Required scope: ${scope}`,
      });
      return;
    }
    next();
  };
}
