import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import {
  getHealthGraph, getUnresolvedConflicts, resolveConflict,
  upsertHealthGraphEntry, logAuditEvent,
} from '../db/queries.js';

const router = Router();

// GET /api/health-graph
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { resourceType } = req.query as { resourceType?: string };
    const entries = await getHealthGraph(req.dbUser!.id, resourceType);
    res.json({ entries, total: entries.length });
  } catch (err) {
    next(err);
  }
});

// GET /api/conflicts
router.get('/conflicts', requireAuth, syncUser, async (req, res, next) => {
  try {
    const openConflicts = await getUnresolvedConflicts(req.dbUser!.id);
    res.json({ conflicts: openConflicts, total: openConflicts.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/conflicts/:id/resolve
router.post('/conflicts/:id/resolve', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { chosenPortal, chosenValue } = req.body as { chosenPortal: string; chosenValue: unknown };

    if (!chosenPortal) {
      res.status(400).json({ error: 'chosenPortal is required' });
      return;
    }

    const updated = await resolveConflict(id, req.dbUser!.id, chosenPortal, chosenValue);
    if (!updated) {
      res.status(404).json({ error: 'Conflict not found' });
      return;
    }

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'RESOLVE_CONFLICT',
      resource: 'Conflict',
      portal: chosenPortal,
      metadata: { conflictId: id, chosenPortal },
    });

    res.json({ success: true, conflict: updated });
  } catch (err) {
    next(err);
  }
});

export { router as healthGraphRouter };
