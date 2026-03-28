import type { Request, Response, NextFunction } from 'express';
import { findOrCreateUser } from '../db/queries.js';
import { getUserSub } from './middleware.js';
import type { User } from '../db/schema.js';

// Extend Express Request type to include dbUser
declare global {
  namespace Express {
    interface Request {
      dbUser?: User;
    }
  }
}

/**
 * Syncs the Auth0 JWT subject to a local DB user row.
 * Must run AFTER requireAuth middleware.
 * Sets req.dbUser for downstream use.
 */
export async function syncUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sub = getUserSub(req);
    // Auth0 JWTs typically include email in the payload or via /userinfo
    // For now, use sub as fallback email prefix
    const email = (req.auth?.payload?.['email'] as string | undefined) ?? `${sub}@placeholder.invalid`;

    req.dbUser = await findOrCreateUser(sub, email);
    next();
  } catch (err) {
    next(err);
  }
}
