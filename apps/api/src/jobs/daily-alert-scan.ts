/**
 * Daily Alert Scan Job
 *
 * Runs at 06:00 UTC via Cloud Scheduler → Cloud Run Job.
 * Iterates all users with active portal connections and runs the orchestrator.
 *
 * Also exported as a BullMQ worker for local development.
 */

import { db, users, portalConnections } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { runOrchestrator } from '../agents/orchestrator.js';

async function getAllUsersWithConnections(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ userId: portalConnections.userId })
    .from(portalConnections)
    .where(eq(portalConnections.status, 'active'));
  return rows.map(r => r.userId);
}

export async function runDailyAlertScan(): Promise<void> {
  console.log('Starting daily alert scan...');
  const userIds = await getAllUsersWithConnections();
  console.log(`Scanning ${userIds.length} users`);

  for (const userId of userIds) {
    try {
      const result = await runOrchestrator({
        userId,
        triggeredBy: 'scheduler',
        syncPortals: true,
        checkAlerts: true,
        generateBriefs: true,
      });
      console.log(`User ${userId}: ${result.alertResult?.alertsCreated ?? 0} new alerts, ${result.briefsGenerated.length} briefs generated`);
    } catch (err) {
      console.error(`Failed for user ${userId}:`, err);
    }
  }

  console.log('Daily alert scan complete');
}

// Cloud Run Job entrypoint — runs when invoked directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runDailyAlertScan()
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
