import path from 'node:path';

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'anshumat-dev-secret-change-in-production';

if (nodeEnv === 'production' && (!process.env.JWT_SECRET || jwtSecret === 'anshumat-dev-secret-change-in-production')) {
  throw new Error('JWT_SECRET must be explicitly configured in production');
}

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  dbClient: (process.env.DB_CLIENT || 'sqlite') as 'sqlite' | 'postgres',
  sqlitePath: process.env.SQLITE_PATH || path.resolve(__dirname, '../../data/assessment.db'),
  databaseUrl: process.env.DATABASE_URL || '',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};
