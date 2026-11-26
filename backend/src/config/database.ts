import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { env } from './env';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbAdapter {
  readonly dialect: 'sqlite' | 'postgres';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Converts PostgreSQL-style $1, $2 positional placeholders to SQLite ? placeholders,
 * expanding repeated parameter references (e.g. $1 used twice) in order.
 */
function adaptSqlForSqlite(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  const expandedParams: unknown[] = [];
  const adaptedSql = sql.replace(/\$(\d+)/g, (_, numStr: string) => {
    const idx = Number(numStr) - 1;
    expandedParams.push(params[idx]);
    return '?';
  });
  return { sql: adaptedSql, params: expandedParams };
}

function normalizeSqliteParam(val: unknown): string | number | bigint | Uint8Array | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') return JSON.stringify(val);
  return val as string | number | bigint;
}

export class SqliteAdapter implements DbAdapter {
  readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;
  private inTransaction = false;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
  }

  initSchemaAndSeed(autoSeed = true): void {
    const rootDir = path.resolve(__dirname, '../../../');
    const schemaPath = path.join(rootDir, 'db', 'sqlite', 'schema.sql');
    const seedPath = path.join(rootDir, 'db', 'sqlite', 'seed.sql');

    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    this.db.exec(schemaSql);

    if (autoSeed) {
      const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
      if (row.cnt === 0 && fs.existsSync(seedPath)) {
        const seedSql = fs.readFileSync(seedPath, 'utf8');
        this.db.exec(seedSql);
      }
    }
  }

  execRaw(sql: string): void {
    this.db.exec(sql);
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const adapted = adaptSqlForSqlite(sql, params);
    const bound = adapted.params.map(normalizeSqliteParam);
    const stmt = this.db.prepare(adapted.sql);
    const rows = stmt.all(...bound) as T[];
    return { rows, rowCount: rows.length };
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows[0] ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const adapted = adaptSqlForSqlite(sql, params);
    const bound = adapted.params.map(normalizeSqliteParam);
    const stmt = this.db.prepare(adapted.sql);
    const info = stmt.run(...bound);
    return { changes: Number(info.changes) };
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    if (this.inTransaction) {
      return fn(this);
    }
    this.inTransaction = true;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    } finally {
      this.inTransaction = false;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export class PostgresAdapter implements DbAdapter {
  readonly dialect = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows[0] ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(sql, params);
    return { changes: res.rowCount ?? 0 };
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    await client.query('BEGIN');
    const txAdapter: DbAdapter = {
      dialect: 'postgres',
      query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
        const res = await client.query(sql, params);
        return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
      },
      queryOne: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
        const res = await client.query(sql, params);
        return (res.rows[0] as R) ?? null;
      },
      execute: async (sql: string, params: unknown[] = []) => {
        const res = await client.query(sql, params);
        return { changes: res.rowCount ?? 0 };
      },
      transaction: async <R>(inner: (t: DbAdapter) => Promise<R>) => inner(txAdapter),
      close: async () => undefined,
    };
    try {
      const result = await fn(txAdapter);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

let activeDb: DbAdapter | null = null;

export function getDb(): DbAdapter {
  if (!activeDb) {
    if (env.dbClient === 'postgres' && env.databaseUrl) {
      activeDb = new PostgresAdapter(env.databaseUrl);
    } else {
      const sqlite = new SqliteAdapter(env.sqlitePath);
      sqlite.initSchemaAndSeed(true);
      activeDb = sqlite;
    }
  }
  return activeDb;
}

export function setDb(adapter: DbAdapter): void {
  activeDb = adapter;
}
