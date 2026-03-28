/**
 * BullMQ Worker — Local Development
 *
 * In production, Cloud Run Jobs handle scheduling.
 * Locally, this worker picks up jobs from Redis queues for the same behavior.
 *
 * Start with: tsx src/jobs/worker.ts
 */

import { Worker, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { runDailyAlertScan } from './daily-alert-scan.js';
import { runBriefCheck } from './brief-check.js';

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

const connection = new Redis(REDIS_URL, { maxRetriesPerRequest: null });

// Queue definitions — same names used by Cloud Scheduler triggers
export const alertScanQueue = new Queue('daily-alert-scan', { connection });
export const briefCheckQueue = new Queue('brief-check', { connection });

// Workers
const alertWorker = new Worker(
  'daily-alert-scan',
  async () => {
    console.log('[worker] Running daily alert scan...');
    await runDailyAlertScan();
  },
  { connection, concurrency: 1 },
);

const briefWorker = new Worker(
  'brief-check',
  async () => {
    console.log('[worker] Running brief check...');
    await runBriefCheck();
  },
  { connection, concurrency: 1 },
);

alertWorker.on('completed', () => console.log('[worker] Alert scan complete'));
alertWorker.on('failed', (job, err) => console.error('[worker] Alert scan failed:', err));
briefWorker.on('completed', () => console.log('[worker] Brief check complete'));
briefWorker.on('failed', (job, err) => console.error('[worker] Brief check failed:', err));

// Schedule repeating jobs for local dev
async function scheduleJobs() {
  // Daily alert scan at 06:00 — in dev, run every 10 minutes
  await alertScanQueue.add('daily-scan', {}, {
    repeat: { pattern: process.env['NODE_ENV'] === 'production' ? '0 6 * * *' : '*/10 * * * *' },
    removeOnComplete: 10,
    removeOnFail: 5,
  });

  // Brief check hourly — in dev, every 5 minutes
  await briefCheckQueue.add('brief-check', {}, {
    repeat: { pattern: process.env['NODE_ENV'] === 'production' ? '0 * * * *' : '*/5 * * * *' },
    removeOnComplete: 10,
    removeOnFail: 5,
  });

  console.log('[worker] Jobs scheduled. Listening for work...');
}

scheduleJobs().catch(console.error);

// Graceful shutdown
process.on('SIGTERM', async () => {
  await alertWorker.close();
  await briefWorker.close();
  await connection.quit();
});
