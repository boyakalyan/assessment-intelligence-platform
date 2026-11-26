import { DbAdapter } from '../config/database';

export interface AssessmentRow {
  id: string;
  title: string;
  description: string | null;
  assessment_type: 'technical' | 'psychometric' | 'mixed';
  total_time_minutes: number | null;
  allow_back_navigation: number | boolean;
  shuffle_questions: number | boolean;
  is_published: number | boolean;
  is_archived: number | boolean;
  created_at: string;
  updated_at: string;
}

export interface SectionRow {
  id: string;
  assessment_id: string;
  title: string;
  display_order: number;
  time_limit_minutes: number | null;
  marks_per_question: number | null;
  negative_marks: number;
  shuffle_questions: number | boolean;
}

export interface BlueprintRow {
  id: string;
  assessment_id: string;
  section_id: string | null;
  category_id: string;
  category_name?: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | null;
  question_count: number;
  marks_per_question: number | null;
  negative_marks: number | null;
}

export interface AssessmentWithConfig extends AssessmentRow {
  sections: SectionRow[];
  blueprints: BlueprintRow[];
}

export class AssessmentRepo {
  constructor(private db: DbAdapter) {}

  async list(options: { publishedOnly?: boolean; includeArchived?: boolean } = {}): Promise<AssessmentRow[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (!options.includeArchived) {
      params.push(false);
      clauses.push(`is_archived = $${params.length}`);
    }
    if (options.publishedOnly) {
      params.push(true);
      clauses.push(`is_published = $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.db.query<AssessmentRow>(
      `SELECT * FROM assessments ${where} ORDER BY created_at DESC`,
      params
    );
    return res.rows;
  }

  async findById(id: string): Promise<AssessmentWithConfig | null> {
    const asmt = await this.db.queryOne<AssessmentRow>('SELECT * FROM assessments WHERE id = $1', [id]);
    if (!asmt) return null;
    const sections = await this.getSections(id);
    const blueprints = await this.getBlueprints(id);
    return { ...asmt, sections, blueprints };
  }

  async getSections(assessmentId: string): Promise<SectionRow[]> {
    const res = await this.db.query<SectionRow>(
      'SELECT * FROM assessment_sections WHERE assessment_id = $1 ORDER BY display_order ASC',
      [assessmentId]
    );
    return res.rows;
  }

  async getBlueprints(assessmentId: string): Promise<BlueprintRow[]> {
    const res = await this.db.query<BlueprintRow>(
      `SELECT b.*, c.name AS category_name
       FROM assessment_blueprints b
       JOIN question_categories c ON c.id = b.category_id
       WHERE b.assessment_id = $1
       ORDER BY b.section_id, c.name, b.difficulty`,
      [assessmentId]
    );
    return res.rows;
  }

  async create(input: {
    id: string;
    title: string;
    description: string | null;
    assessment_type: string;
    total_time_minutes: number | null;
    allow_back_navigation: boolean;
    shuffle_questions: boolean;
  }): Promise<AssessmentWithConfig> {
    await this.db.execute(
      `INSERT INTO assessments
       (id, title, description, assessment_type, total_time_minutes, allow_back_navigation, shuffle_questions, is_published, is_archived)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        input.id,
        input.title,
        input.description,
        input.assessment_type,
        input.total_time_minutes,
        input.allow_back_navigation,
        input.shuffle_questions,
        false,
        false,
      ]
    );
    return (await this.findById(input.id))!;
  }

  async update(
    id: string,
    patch: Partial<{
      title: string;
      description: string | null;
      assessment_type: string;
      total_time_minutes: number | null;
      allow_back_navigation: boolean;
      shuffle_questions: boolean;
      is_published: boolean;
      is_archived: boolean;
    }>
  ): Promise<AssessmentWithConfig | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db.execute(
      `UPDATE assessments
       SET title = $1, description = $2, assessment_type = $3, total_time_minutes = $4,
           allow_back_navigation = $5, shuffle_questions = $6, is_published = $7, is_archived = $8,
           updated_at = $9
       WHERE id = $10`,
      [
        patch.title ?? existing.title,
        patch.description !== undefined ? patch.description : existing.description,
        patch.assessment_type ?? existing.assessment_type,
        patch.total_time_minutes !== undefined ? patch.total_time_minutes : existing.total_time_minutes,
        patch.allow_back_navigation !== undefined ? patch.allow_back_navigation : Boolean(existing.allow_back_navigation),
        patch.shuffle_questions !== undefined ? patch.shuffle_questions : Boolean(existing.shuffle_questions),
        patch.is_published !== undefined ? patch.is_published : Boolean(existing.is_published),
        patch.is_archived !== undefined ? patch.is_archived : Boolean(existing.is_archived),
        new Date().toISOString(),
        id,
      ]
    );
    return this.findById(id);
  }

  async addSection(input: {
    id: string;
    assessment_id: string;
    title: string;
    display_order: number;
    time_limit_minutes: number | null;
    marks_per_question: number | null;
    negative_marks: number;
    shuffle_questions: boolean;
  }): Promise<SectionRow> {
    await this.db.execute(
      `INSERT INTO assessment_sections
       (id, assessment_id, title, display_order, time_limit_minutes, marks_per_question, negative_marks, shuffle_questions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        input.id,
        input.assessment_id,
        input.title,
        input.display_order,
        input.time_limit_minutes,
        input.marks_per_question,
        input.negative_marks,
        input.shuffle_questions,
      ]
    );
    return (await this.db.queryOne<SectionRow>('SELECT * FROM assessment_sections WHERE id = $1', [input.id]))!;
  }

  async deleteSection(sectionId: string): Promise<void> {
    await this.db.execute('DELETE FROM assessment_sections WHERE id = $1', [sectionId]);
  }

  async addBlueprint(input: {
    id: string;
    assessment_id: string;
    section_id: string | null;
    category_id: string;
    difficulty: string | null;
    question_count: number;
    marks_per_question: number | null;
    negative_marks: number | null;
  }): Promise<BlueprintRow> {
    await this.db.execute(
      `INSERT INTO assessment_blueprints
       (id, assessment_id, section_id, category_id, difficulty, question_count, marks_per_question, negative_marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        input.id,
        input.assessment_id,
        input.section_id,
        input.category_id,
        input.difficulty,
        input.question_count,
        input.marks_per_question,
        input.negative_marks,
      ]
    );
    return (await this.db.queryOne<BlueprintRow>('SELECT * FROM assessment_blueprints WHERE id = $1', [input.id]))!;
  }

  async deleteBlueprint(blueprintId: string): Promise<void> {
    await this.db.execute('DELETE FROM assessment_blueprints WHERE id = $1', [blueprintId]);
  }
}
