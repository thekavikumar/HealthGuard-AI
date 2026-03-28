import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import { getAuditLog } from '../db/queries.js';

const router = Router();

// GET /api/audit-log
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const limit = Math.min(parseInt((req.query['limit'] as string) ?? '50', 10), 200);
    const entries = await getAuditLog(req.dbUser!.id, limit);
    res.json({ entries, total: entries.length });
  } catch (err) {
    next(err);
  }
});

export { router as auditLogRouter };
