/**
 * Job Trigger HTTP Endpoint
 * Used by Cloud Scheduler to invoke jobs via HTTP POST.
 * Verifies a shared secret to prevent unauthorized triggering.
 */

import { Router } from 'express';
import { runDailyAlertScan } from './daily-alert-scan.js';
import { runBriefCheck } from './brief-check.js';

const router = Router();
const JOB_SECRET = process.env['JOB_TRIGGER_SECRET'];

function verifySecret(req: { headers: Record<string, string | string[] | undefined> }): boolean {
  if (!JOB_SECRET) return true; // No secret configured — allow in dev
  const provided = req.headers['x-job-secret'];
  return provided === JOB_SECRET;
}

// POST /jobs/daily-alert-scan
router.post('/daily-alert-scan', async (req, res) => {
  if (!verifySecret(req)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  // Run async — respond immediately so Cloud Scheduler doesn't timeout
  res.json({ status: 'started', job: 'daily-alert-scan' });
  runDailyAlertScan().catch(err => console.error('daily-alert-scan failed:', err));
});

// POST /jobs/brief-check
router.post('/brief-check', async (req, res) => {
  if (!verifySecret(req)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  res.json({ status: 'started', job: 'brief-check' });
  runBriefCheck().catch(err => console.error('brief-check failed:', err));
});

export { router as jobsRouter };
