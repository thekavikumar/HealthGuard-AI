import { Router } from 'express';
import { requireAuth, requireStepUp, requireScope } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import { getAlerts, acknowledgeAlert, logAuditEvent } from '../db/queries.js';

const router = Router();

// GET /api/alerts
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const includeAcknowledged = req.query['includeAcknowledged'] === 'true';
    const activeAlerts = await getAlerts(req.dbUser!.id, includeAcknowledged);
    res.json({ alerts: activeAlerts });
  } catch (err) {
    next(err);
  }
});

// POST /api/alerts/:id/acknowledge
// If the alert has stepUpRequired=true, enforce MFA before acknowledging
router.post('/:id/acknowledge', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Look up alert to check if step-up is required
    const allAlerts = await getAlerts(req.dbUser!.id, false);
    const alert = allAlerts.find(a => a.id === id);

    if (!alert) {
      res.status(404).json({ error: 'Alert not found' });
      return;
    }

    if (alert.stepUpRequired) {
      // Check that this request carried a step-up token (MFA was used)
      const amr = req.auth?.payload?.['amr'] as string[] | undefined;
      if (!amr?.includes('mfa')) {
        res.status(403).json({
          error: 'step_up_required',
          alertId: id,
          message: 'This alert requires step-up authentication before acknowledgement.',
        });
        return;
      }
    }

    const updated = await acknowledgeAlert(id, req.dbUser!.id);
    if (!updated) {
      res.status(404).json({ error: 'Alert not found or already acknowledged' });
      return;
    }

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'ACKNOWLEDGE_ALERT',
      resource: 'Alert',
      metadata: { alertId: id, alertType: alert.type, severity: alert.severity, stepUpUsed: alert.stepUpRequired },
    });

    res.json({ success: true, alert: updated });
  } catch (err) {
    next(err);
  }
});

export { router as alertsRouter };
