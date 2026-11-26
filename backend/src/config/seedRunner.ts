import { getDb } from './database';

async function runSeed() {
  const db = getDb();
  const res = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  console.log(`Database initialized (${db.dialect}). Users count: ${res?.cnt ?? 0}`);
  await db.close();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
