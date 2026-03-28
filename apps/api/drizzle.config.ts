import type { Config } from 'drizzle-kit';

export default {
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? 'postgresql://healthguard:healthguard@localhost:5432/healthguard',
  },
  verbose: true,
  strict: true,
} satisfies Config;
