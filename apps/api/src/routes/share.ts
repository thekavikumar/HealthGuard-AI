import { Router } from 'express';
import { randomBytes } from 'crypto';
import { requireAuth, requireStepUp } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import { grantShareAccess, revokeShareAccess, checkShareAccess } from '../auth/fga.js';
import {
  createDoctorShare, getDoctorShare, revokeDoctorShare,
  touchDoctorShareAccess, getDoctorShares, getHealthGraph,
  getAlerts, getPreVisitBriefs, logAuditEvent,
} from '../db/queries.js';

const router = Router();

// POST /api/share — create a new doctor share token (step-up required)
router.post('/', requireAuth, requireStepUp, syncUser, async (req, res, next) => {
  try {
    const { scopes, expiryHours = 24 } = req.body as {
      scopes: Array<'medications' | 'conditions' | 'labs' | 'immunizations' | 'appointments'>;
      expiryHours?: number;
    };

    if (!Array.isArray(scopes) || scopes.length === 0) {
      res.status(400).json({ error: 'At least one scope is required' });
      return;
    }

    const validScopes = ['medications', 'conditions', 'labs', 'immunizations', 'appointments'] as const;
    const invalidScope = scopes.find(s => !validScopes.includes(s));
    if (invalidScope) {
      res.status(400).json({ error: `Invalid scope: ${invalidScope}` });
      return;
    }

    if (expiryHours < 1 || expiryHours > 72) {
      res.status(400).json({ error: 'expiryHours must be between 1 and 72' });
      return;
    }

    const shareToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    const share = await createDoctorShare({
      userId: req.dbUser!.id,
      shareToken,
      scopes,
      expiresAt,
    });

    // Register in FGA — token can view this user's health summary
    await grantShareAccess(shareToken, req.dbUser!.id);

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'CREATE_SHARE_TOKEN',
      resource: 'DoctorShare',
      metadata: { shareToken, scopes, expiresAt: expiresAt.toISOString(), expiryHours },
    });

    const shareUrl = `${process.env['AUTH0_BASE_URL']}/share/${shareToken}`;
    res.json({ share, shareUrl });
  } catch (err) {
    next(err);
  }
});

// GET /api/share — list shares for the authenticated user
router.get('/', requireAuth, syncUser, async (req, res, next) => {
  try {
    const shares = await getDoctorShares(req.dbUser!.id);
    res.json({ shares });
  } catch (err) {
    next(err);
  }
});

// GET /api/share/:token — public endpoint: doctor views shared health summary
// No Auth0 JWT required — the share token IS the credential
router.get('/:token', async (req, res, next) => {
  try {
    const { token } = req.params;

    const share = await getDoctorShare(token);

    if (!share) {
      res.status(404).json({ error: 'Share link not found' });
      return;
    }

    if (share.revokedAt) {
      res.status(410).json({ error: 'This share link has been revoked by the patient' });
      return;
    }

    if (share.expiresAt < new Date()) {
      res.status(410).json({ error: 'This share link has expired' });
      return;
    }

    // Verify FGA permission
    const hasAccess = await checkShareAccess(token, share.userId);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Build scoped health summary based on what the patient chose to share
    const summary: Record<string, unknown> = {
      shareInfo: {
        expiresAt: share.expiresAt,
        scopes: share.scopes,
        generatedFor: 'Healthcare Provider',
      },
    };

    if (share.scopes.includes('medications')) {
      const meds = await getHealthGraph(share.userId, 'MedicationRequest');
      summary['medications'] = meds.filter(e => e.isCanonical).map(e => e.data);
    }

    if (share.scopes.includes('conditions')) {
      const conditions = await getHealthGraph(share.userId, 'Condition');
      summary['conditions'] = conditions.map(e => e.data);
    }

    if (share.scopes.includes('labs')) {
      const labs = await getHealthGraph(share.userId, 'Observation');
      summary['observations'] = labs.map(e => e.data);
    }

    if (share.scopes.includes('immunizations')) {
      const immunizations = await getHealthGraph(share.userId, 'Immunization');
      summary['immunizations'] = immunizations.map(e => e.data);
    }

    if (share.scopes.includes('appointments')) {
      const appointments = await getHealthGraph(share.userId, 'Appointment');
      summary['appointments'] = appointments.map(e => e.data);
    }

    // Record access
    await touchDoctorShareAccess(token);

    res.json(summary);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/share/:token — revoke a share token
router.delete('/:token', requireAuth, syncUser, async (req, res, next) => {
  try {
    const { token } = req.params;

    const updated = await revokeDoctorShare(token, req.dbUser!.id);
    if (!updated) {
      res.status(404).json({ error: 'Share token not found or not owned by you' });
      return;
    }

    // Remove from FGA immediately
    await revokeShareAccess(token, req.dbUser!.id);

    await logAuditEvent({
      userId: req.dbUser!.id,
      actor: 'user',
      action: 'REVOKE_SHARE_TOKEN',
      resource: 'DoctorShare',
      metadata: { shareToken: token },
    });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export { router as shareRouter };
