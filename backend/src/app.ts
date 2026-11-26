import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDb } from './config/database';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { createApiRouter } from './routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: getDb().dialect });
  });
  app.use('/api', createApiRouter());
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
  app.use(errorHandler);

  return app;
}
