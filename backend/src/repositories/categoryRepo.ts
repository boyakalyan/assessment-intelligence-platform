import { DbAdapter } from '../config/database';

export interface CategoryRow {
  id: string;
  parent_id: string | null;
  name: string;
  type: 'domain' | 'topic' | 'skill' | 'sub_skill';
  description: string | null;
  is_active: number | boolean;
  created_at: string;
}

export class CategoryRepo {
  constructor(private db: DbAdapter) {}

  async list(includeInactive = false): Promise<CategoryRow[]> {
    const sql = includeInactive
      ? 'SELECT * FROM question_categories ORDER BY type, name'
      : 'SELECT * FROM question_categories WHERE is_active = $1 ORDER BY type, name';
    const res = await this.db.query<CategoryRow>(sql, includeInactive ? [] : [true]);
    return res.rows;
  }

  async findById(id: string): Promise<CategoryRow | null> {
    return this.db.queryOne<CategoryRow>('SELECT * FROM question_categories WHERE id = $1', [id]);
  }

  async findByName(name: string): Promise<CategoryRow | null> {
    return this.db.queryOne<CategoryRow>('SELECT * FROM question_categories WHERE name = $1', [name]);
  }

  async create(input: {
    id: string;
    parent_id: string | null;
    name: string;
    type: string;
    description: string | null;
  }): Promise<CategoryRow> {
    await this.db.execute(
      `INSERT INTO question_categories (id, parent_id, name, type, description, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.id, input.parent_id, input.name, input.type, input.description, true]
    );
    return (await this.findById(input.id))!;
  }

  async update(
    id: string,
    patch: Partial<{ parent_id: string | null; name: string; type: string; description: string | null; is_active: boolean }>
  ): Promise<CategoryRow | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db.execute(
      `UPDATE question_categories
       SET parent_id = $1, name = $2, type = $3, description = $4, is_active = $5
       WHERE id = $6`,
      [
        patch.parent_id !== undefined ? patch.parent_id : existing.parent_id,
        patch.name ?? existing.name,
        patch.type ?? existing.type,
        patch.description !== undefined ? patch.description : existing.description,
        patch.is_active !== undefined ? patch.is_active : Boolean(existing.is_active),
        id,
      ]
    );
    return this.findById(id);
  }
}
