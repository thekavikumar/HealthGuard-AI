import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { connectionsRouter } from './routes/connections.js';
import { healthGraphRouter } from './routes/health-graph.js';
import { alertsRouter } from './routes/alerts.js';
import { briefsRouter } from './routes/briefs.js';
import { shareRouter } from './routes/share.js';
import { auditLogRouter } from './routes/audit-log.js';
import { syncRouter } from './routes/sync.js';
import { jobsRouter } from './jobs/trigger.js';
import { chatRouter } from './routes/chat.js';

const app = express();
const PORT = process.env['PORT'] ?? 3001;

app.use(helmet());
app.use(cors({
  origin: process.env['AUTH0_BASE_URL'] ?? 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'healthguard-api', timestamp: new Date().toISOString() });
});

app.use('/api/sync', syncRouter);
app.use('/api/connections', connectionsRouter);
app.use('/api/health-graph', healthGraphRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api/briefs', briefsRouter);
app.use('/api/share', shareRouter);
app.use('/api/audit-log', auditLogRouter);
app.use('/api/chat', chatRouter);
app.use('/jobs', jobsRouter);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

app.listen(PORT, () => {
  console.log(`HealthGuard API running on http://localhost:${PORT}`);
});

export default app;
