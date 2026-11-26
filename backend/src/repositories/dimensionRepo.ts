import { DbAdapter } from '../config/database';

export interface DimensionRow {
  id: string;
  name: string;
  description: string | null;
  dimension_type: 'psychometric' | 'technical' | 'competency';
  is_active: number | boolean;
  created_at: string;
}

export class DimensionRepo {
  constructor(private db: DbAdapter) {}

  async list(): Promise<DimensionRow[]> {
    const res = await this.db.query<DimensionRow>(
      'SELECT * FROM scoring_dimensions WHERE is_active = $1 ORDER BY dimension_type, name',
      [true]
    );
    return res.rows;
  }

  async findById(id: string): Promise<DimensionRow | null> {
    return this.db.queryOne<DimensionRow>('SELECT * FROM scoring_dimensions WHERE id = $1', [id]);
  }

  async create(input: {
    id: string;
    name: string;
    description: string | null;
    dimension_type: string;
  }): Promise<DimensionRow> {
    await this.db.execute(
      `INSERT INTO scoring_dimensions (id, name, description, dimension_type, is_active)
       VALUES ($1, $2, $3, $4, $5)`,
      [input.id, input.name, input.description, input.dimension_type, true]
    );
    return (await this.findById(input.id))!;
  }
}
