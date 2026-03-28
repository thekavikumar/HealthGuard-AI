import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

const DATABASE_URL = process.env['DATABASE_URL'];
if (!DATABASE_URL) throw new Error('DATABASE_URL environment variable is required');

// postgres-js connection — Cloud SQL Auth Proxy uses a Unix socket in prod
// Dev uses direct TCP connection via docker-compose
const client = postgres(DATABASE_URL, {
  max: 10,                          // connection pool size
  idle_timeout: 30,                 // close idle connections after 30s
  connect_timeout: 10,              // fail fast if DB is unreachable
  ssl: process.env['NODE_ENV'] === 'production' ? { rejectUnauthorized: false } : false,
});

export const db = drizzle(client, { schema, logger: process.env['NODE_ENV'] !== 'production' });

// Export schema for use in query builders
export * from './schema.js';
