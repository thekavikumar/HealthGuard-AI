import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import { runOrchestrator } from '../agents/orchestrator.js';
import { logAuditEvent } from '../db/queries.js';

const router = Router();

// POST /api/sync — trigger a full sync for the authenticated user
router.post('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { syncPortals = true, checkAlerts = true, generateBriefs = true } = req.body as {
      syncPortals?: boolean;
      checkAlerts?: boolean;
      generateBriefs?: boolean;
    };

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'MANUAL_SYNC_TRIGGERED',
      resource: 'Orchestrator',
      metadata: { syncPortals, checkAlerts, generateBriefs },
    });

    // Run async — return immediately, client polls for results
    runOrchestrator({
      userId: req.dbUser!.id,
      triggeredBy: 'manual',
      syncPortals,
      checkAlerts,
      generateBriefs,
    }).catch(err => {
      console.error(`Orchestrator error for user ${req.dbUser!.id}:`, err);
    });

    res.json({ status: 'sync_started', message: 'Sync initiated. Check health graph and alerts for updates.' });
  } catch (err) {
    next(err);
  }
});

export { router as syncRouter };
