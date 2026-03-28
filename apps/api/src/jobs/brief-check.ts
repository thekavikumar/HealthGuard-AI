/**
 * Pre-Visit Brief Check Job
 *
 * Runs hourly via Cloud Scheduler → Cloud Run Job.
 * Finds appointments in the next 48 hours that don't yet have a brief, generates them.
 */

import { db, preVisitBriefs, users } from '../db/index.js';
import { isNull, gte, lte } from 'drizzle-orm';
import { runOrchestrator } from '../agents/orchestrator.js';

export async function runBriefCheck(): Promise<void> {
  console.log('Starting pre-visit brief check...');

  const now = new Date();
  const cutoff = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  // Find briefs without PDFs for upcoming appointments
  const pendingBriefs = await db
    .select({ userId: preVisitBriefs.userId })
    .from(preVisitBriefs)
    .where(
      isNull(preVisitBriefs.gcsPdfPath),
    );

  const userIds = [...new Set(pendingBriefs.map(b => b.userId))];
  console.log(`Found ${userIds.length} users with pending briefs`);

  for (const userId of userIds) {
    try {
      await runOrchestrator({
        userId,
        triggeredBy: 'scheduler',
        syncPortals: false,
        checkAlerts: false,
        generateBriefs: true,
      });
    } catch (err) {
      console.error(`Brief generation failed for user ${userId}:`, err);
    }
  }

  console.log('Brief check complete');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runBriefCheck()
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
