import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env['MOCK_OAUTH_JWT_SECRET'] ?? 'mock-oauth-signing-secret-local-dev-only';

export function requireBearerToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code: 'security', diagnostics: 'Missing or invalid Authorization header' }],
    });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    // Attach decoded token to request for downstream use
    (req as Request & { tokenPayload: jwt.JwtPayload }).tokenPayload = payload;
    next();
  } catch {
    res.status(401).json({
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code: 'security', diagnostics: 'Token expired or invalid' }],
    });
  }
}
