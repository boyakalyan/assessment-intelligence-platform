import { DbAdapter } from '../config/database';

export interface QuestionRow {
  id: string;
  category_id: string;
  category_name?: string;
  stem: string;
  question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt';
  difficulty: 'easy' | 'medium' | 'hard' | 'expert';
  default_marks: number;
  negative_marks: number;
  is_archived: number | boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionOptionRow {
  id: string;
  question_id: string;
  option_text: string;
  display_order: number;
  is_correct: number | boolean;
  likert_value: number | null;
  is_archived: number | boolean;
}

export interface QuestionDimensionMappingRow {
  id: string;
  question_id: string;
  dimension_id: string;
  dimension_name?: string;
  dimension_type?: string;
  weight: number;
  reverse_scored: number | boolean;
}

export interface QuestionWithDetails extends QuestionRow {
  options: QuestionOptionRow[];
  dimension_mappings: QuestionDimensionMappingRow[];
}

export class QuestionRepo {
  constructor(private db: DbAdapter) {}

  async list(filters: {
    category_id?: string;
    difficulty?: string;
    question_type?: string;
    include_archived?: boolean;
    search?: string;
  } = {}): Promise<QuestionWithDetails[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (!filters.include_archived) {
      params.push(false);
      clauses.push(`q.is_archived = $${params.length}`);
    }
    if (filters.category_id) {
      params.push(filters.category_id);
      clauses.push(`q.category_id = $${params.length}`);
    }
    if (filters.difficulty) {
      params.push(filters.difficulty);
      clauses.push(`q.difficulty = $${params.length}`);
    }
    if (filters.question_type) {
      params.push(filters.question_type);
      clauses.push(`q.question_type = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      clauses.push(`LOWER(q.stem) LIKE LOWER($${params.length})`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.db.query<QuestionRow>(
      `SELECT q.*, c.name AS category_name
       FROM questions q
       JOIN question_categories c ON c.id = q.category_id
       ${where}
       ORDER BY q.created_at DESC`,
      params
    );

    const results: QuestionWithDetails[] = [];
    for (const q of res.rows) {
      const options = await this.getOptions(q.id);
      const mappings = await this.getDimensionMappings(q.id);
      results.push({ ...q, options, dimension_mappings: mappings });
    }
    return results;
  }

  async findById(id: string): Promise<QuestionWithDetails | null> {
    const q = await this.db.queryOne<QuestionRow>(
      `SELECT q.*, c.name AS category_name
       FROM questions q
       JOIN question_categories c ON c.id = q.category_id
       WHERE q.id = $1`,
      [id]
    );
    if (!q) return null;
    const options = await this.getOptions(q.id);
    const dimension_mappings = await this.getDimensionMappings(q.id);
    return { ...q, options, dimension_mappings };
  }

  async getOptions(questionId: string): Promise<QuestionOptionRow[]> {
    const res = await this.db.query<QuestionOptionRow>(
      `SELECT * FROM question_options
       WHERE question_id = $1 AND is_archived = $2
       ORDER BY display_order ASC`,
      [questionId, false]
    );
    return res.rows;
  }

  async getDimensionMappings(questionId: string): Promise<QuestionDimensionMappingRow[]> {
    const res = await this.db.query<QuestionDimensionMappingRow>(
      `SELECT qdm.*, sd.name AS dimension_name, sd.dimension_type
       FROM question_dimension_mappings qdm
       JOIN scoring_dimensions sd ON sd.id = qdm.dimension_id
       WHERE qdm.question_id = $1`,
      [questionId]
    );
    return res.rows;
  }

  async countEligible(categoryId: string, difficulty: string | null): Promise<number> {
    if (difficulty) {
      const row = await this.db.queryOne<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM questions
         WHERE category_id = $1 AND difficulty = $2 AND is_archived = $3`,
        [categoryId, difficulty, false]
      );
      return Number(row?.cnt ?? 0);
    }
    const row = await this.db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM questions
       WHERE category_id = $1 AND is_archived = $2`,
      [categoryId, false]
    );
    return Number(row?.cnt ?? 0);
  }

  async findEligible(categoryId: string, difficulty: string | null): Promise<QuestionRow[]> {
    if (difficulty) {
      const res = await this.db.query<QuestionRow>(
        `SELECT * FROM questions
         WHERE category_id = $1 AND difficulty = $2 AND is_archived = $3`,
        [categoryId, difficulty, false]
      );
      return res.rows;
    }
    const res = await this.db.query<QuestionRow>(
      `SELECT * FROM questions
       WHERE category_id = $1 AND is_archived = $2`,
      [categoryId, false]
    );
    return res.rows;
  }

  async createWithDetails(input: {
    id: string;
    category_id: string;
    stem: string;
    question_type: string;
    difficulty: string;
    default_marks: number;
    negative_marks: number;
    options: Array<{
      id: string;
      option_text: string;
      display_order: number;
      is_correct: boolean;
      likert_value: number | null;
    }>;
    dimension_mappings: Array<{
      id: string;
      dimension_id: string;
      weight: number;
      reverse_scored: boolean;
    }>;
  }): Promise<QuestionWithDetails> {
    await this.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO questions (id, category_id, stem, question_type, difficulty, default_marks, negative_marks, is_archived, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1)`,
        [
          input.id,
          input.category_id,
          input.stem,
          input.question_type,
          input.difficulty,
          input.default_marks,
          input.negative_marks,
          false,
        ]
      );

      for (const opt of input.options) {
        await tx.execute(
          `INSERT INTO question_options (id, question_id, option_text, display_order, is_correct, likert_value, is_archived)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [opt.id, input.id, opt.option_text, opt.display_order, opt.is_correct, opt.likert_value, false]
        );
      }

      for (const map of input.dimension_mappings) {
        await tx.execute(
          `INSERT INTO question_dimension_mappings (id, question_id, dimension_id, weight, reverse_scored)
           VALUES ($1, $2, $3, $4, $5)`,
          [map.id, input.id, map.dimension_id, map.weight, map.reverse_scored]
        );
      }
    });

    return (await this.findById(input.id))!;
  }

  async updateWithDetails(
    id: string,
    patch: {
      category_id?: string;
      stem?: string;
      question_type?: string;
      difficulty?: string;
      default_marks?: number;
      negative_marks?: number;
      options?: Array<{
        id: string;
        option_text: string;
        display_order: number;
        is_correct: boolean;
        likert_value: number | null;
      }>;
      dimension_mappings?: Array<{
        id: string;
        dimension_id: string;
        weight: number;
        reverse_scored: boolean;
      }>;
    }
  ): Promise<QuestionWithDetails | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    await this.db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE questions
         SET category_id = $1, stem = $2, question_type = $3, difficulty = $4,
             default_marks = $5, negative_marks = $6, version = version + 1, updated_at = $7
         WHERE id = $8`,
        [
          patch.category_id ?? existing.category_id,
          patch.stem ?? existing.stem,
          patch.question_type ?? existing.question_type,
          patch.difficulty ?? existing.difficulty,
          patch.default_marks ?? existing.default_marks,
          patch.negative_marks ?? existing.negative_marks,
          new Date().toISOString(),
          id,
        ]
      );

      if (patch.options) {
        // Soft-archive old options to preserve FK references if any, or delete unreferenced
        // Since attempt_questions stores JSON snapshots and does not FK question_options directly,
        // replacing options for future attempts is safe; we delete existing options for this question first.
        await tx.execute('DELETE FROM question_options WHERE question_id = $1', [id]);
        for (const opt of patch.options) {
          await tx.execute(
            `INSERT INTO question_options (id, question_id, option_text, display_order, is_correct, likert_value, is_archived)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [opt.id, id, opt.option_text, opt.display_order, opt.is_correct, opt.likert_value, false]
          );
        }
      }

      if (patch.dimension_mappings) {
        await tx.execute('DELETE FROM question_dimension_mappings WHERE question_id = $1', [id]);
        for (const map of patch.dimension_mappings) {
          await tx.execute(
            `INSERT INTO question_dimension_mappings (id, question_id, dimension_id, weight, reverse_scored)
             VALUES ($1, $2, $3, $4, $5)`,
            [map.id, id, map.dimension_id, map.weight, map.reverse_scored]
          );
        }
      }
    });

    return this.findById(id);
  }

  async setArchived(id: string, isArchived: boolean): Promise<QuestionWithDetails | null> {
    await this.db.execute(
      `UPDATE questions SET is_archived = $1, updated_at = $2 WHERE id = $3`,
      [isArchived, new Date().toISOString(), id]
    );
    return this.findById(id);
  }
}
