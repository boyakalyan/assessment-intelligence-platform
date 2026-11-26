import { DbAdapter } from '../config/database';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  role: 'candidate' | 'admin' | 'reviewer';
  password_hash: string;
  is_active: number | boolean;
  created_at: string;
  updated_at: string;
}

export class UserRepo {
  constructor(private db: DbAdapter) {}

  async findByEmail(email: string): Promise<UserRow | null> {
    return this.db.queryOne<UserRow>('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  }

  async findById(id: string): Promise<UserRow | null> {
    return this.db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  }

  async listCandidates(): Promise<Omit<UserRow, 'password_hash'>[]> {
    const res = await this.db.query<Omit<UserRow, 'password_hash'>>(
      `SELECT id, email, name, role, is_active, created_at, updated_at
       FROM users
       WHERE role = 'candidate'
       ORDER BY created_at DESC`
    );
    return res.rows;
  }

  async create(input: {
    id: string;
    email: string;
    name: string;
    role: 'candidate' | 'admin' | 'reviewer';
    password_hash: string;
  }): Promise<UserRow> {
    await this.db.execute(
      `INSERT INTO users (id, email, name, role, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.id, input.email.toLowerCase(), input.name, input.role, input.password_hash, true]
    );
    const created = await this.findById(input.id);
    if (!created) throw new Error('Failed to create user');
    return created;
  }

  async setActive(id: string, isActive: boolean): Promise<void> {
    await this.db.execute(
      `UPDATE users SET is_active = $1, updated_at = $2 WHERE id = $3`,
      [isActive, new Date().toISOString(), id]
    );
  }
}
