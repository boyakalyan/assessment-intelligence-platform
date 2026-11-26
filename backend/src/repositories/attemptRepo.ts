import { DbAdapter } from '../config/database';

export interface AttemptRow {
  id: string;
  assessment_id: string;
  assessment_title?: string;
  assessment_type?: string;
  candidate_id: string;
  candidate_name?: string;
  candidate_email?: string;
  status: 'created' | 'in_progress' | 'submitted' | 'expired' | 'abandoned';
  started_at: string | null;
  submitted_at: string | null;
  expires_at: string | null;
  meta: string | null;
}

export interface AttemptQuestionRow {
  id: string;
  attempt_id: string;
  section_id: string;
  question_id: string;
  display_order: number;
  question_snapshot: string;
  options_snapshot: string;
  allocated_marks: number;
  allocated_negative_marks: number;
}

export interface CandidateResponseRow {
  id: string;
  attempt_id: string;
  attempt_question_id: string;
  selected_option_ids: string | null;
  likert_value: number | null;
  is_flagged: number | boolean;
  responded_at: string;
  updated_at: string;
}

export class AttemptRepo {
  constructor(private db: DbAdapter) {}

  async findById(id: string): Promise<AttemptRow | null> {
    return this.db.queryOne<AttemptRow>(
      `SELECT a.*, asmt.title AS assessment_title, asmt.assessment_type,
              u.name AS candidate_name, u.email AS candidate_email
       FROM assessment_attempts a
       JOIN assessments asmt ON asmt.id = a.assessment_id
       JOIN users u ON u.id = a.candidate_id
       WHERE a.id = $1`,
      [id]
    );
  }

  async findByAssessmentAndCandidate(assessmentId: string, candidateId: string): Promise<AttemptRow | null> {
    return this.db.queryOne<AttemptRow>(
      `SELECT * FROM assessment_attempts WHERE assessment_id = $1 AND candidate_id = $2`,
      [assessmentId, candidateId]
    );
  }

  async listByCandidate(candidateId: string): Promise<AttemptRow[]> {
    const res = await this.db.query<AttemptRow>(
      `SELECT a.*, asmt.title AS assessment_title, asmt.assessment_type
       FROM assessment_attempts a
       JOIN assessments asmt ON asmt.id = a.assessment_id
       WHERE a.candidate_id = $1
       ORDER BY COALESCE(a.started_at, '') DESC`,
      [candidateId]
    );
    return res.rows;
  }

  async listAll(filters: { assessment_id?: string; status?: string } = {}): Promise<AttemptRow[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.assessment_id) {
      params.push(filters.assessment_id);
      clauses.push(`a.assessment_id = $${params.length}`);
    }
    if (filters.status) {
      params.push(filters.status);
      clauses.push(`a.status = $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.db.query<AttemptRow>(
      `SELECT a.*, asmt.title AS assessment_title, asmt.assessment_type,
              u.name AS candidate_name, u.email AS candidate_email
       FROM assessment_attempts a
       JOIN assessments asmt ON asmt.id = a.assessment_id
       JOIN users u ON u.id = a.candidate_id
       ${where}
       ORDER BY COALESCE(a.submitted_at, a.started_at, '') DESC`,
      params
    );
    return res.rows;
  }

  async createIdempotent(input: {
    id: string;
    assessment_id: string;
    candidate_id: string;
    status: string;
    started_at: string | null;
    expires_at: string | null;
    meta: string | null;
  }): Promise<{ attempt: AttemptRow; created: boolean }> {
    const res = await this.db.execute(
      `INSERT INTO assessment_attempts (id, assessment_id, candidate_id, status, started_at, expires_at, meta)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (assessment_id, candidate_id) DO NOTHING`,
      [
        input.id,
        input.assessment_id,
        input.candidate_id,
        input.status,
        input.started_at,
        input.expires_at,
        input.meta,
      ]
    );
    const attempt = (await this.findByAssessmentAndCandidate(input.assessment_id, input.candidate_id))!;
    return { attempt, created: res.changes > 0 };
  }

  async insertAttemptQuestion(input: {
    id: string;
    attempt_id: string;
    section_id: string;
    question_id: string;
    display_order: number;
    question_snapshot: string;
    options_snapshot: string;
    allocated_marks: number;
    allocated_negative_marks: number;
  }): Promise<void> {
    await this.db.execute(
      `INSERT INTO attempt_questions
       (id, attempt_id, section_id, question_id, display_order, question_snapshot, options_snapshot, allocated_marks, allocated_negative_marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        input.id,
        input.attempt_id,
        input.section_id,
        input.question_id,
        input.display_order,
        input.question_snapshot,
        input.options_snapshot,
        input.allocated_marks,
        input.allocated_negative_marks,
      ]
    );
  }

  async getAttemptQuestions(attemptId: string): Promise<AttemptQuestionRow[]> {
    const res = await this.db.query<AttemptQuestionRow>(
      `SELECT aq.*
       FROM attempt_questions aq
       JOIN assessment_sections s ON s.id = aq.section_id
       WHERE aq.attempt_id = $1
       ORDER BY s.display_order ASC, aq.display_order ASC`,
      [attemptId]
    );
    return res.rows;
  }

  async getResponses(attemptId: string): Promise<CandidateResponseRow[]> {
    const res = await this.db.query<CandidateResponseRow>(
      'SELECT * FROM candidate_responses WHERE attempt_id = $1',
      [attemptId]
    );
    return res.rows;
  }

  async upsertResponse(input: {
    id: string;
    attempt_id: string;
    attempt_question_id: string;
    selected_option_ids: string[] | null;
    likert_value: number | null;
    is_flagged: boolean;
  }): Promise<CandidateResponseRow> {
    const now = new Date().toISOString();
    const selJson = input.selected_option_ids ? JSON.stringify(input.selected_option_ids) : null;

    await this.db.execute(
      `INSERT INTO candidate_responses
       (id, attempt_id, attempt_question_id, selected_option_ids, likert_value, is_flagged, responded_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (attempt_question_id) DO UPDATE SET
         selected_option_ids = excluded.selected_option_ids,
         likert_value = excluded.likert_value,
         is_flagged = excluded.is_flagged,
         updated_at = excluded.updated_at`,
      [input.id, input.attempt_id, input.attempt_question_id, selJson, input.likert_value, input.is_flagged, now, now]
    );

    return (await this.db.queryOne<CandidateResponseRow>(
      'SELECT * FROM candidate_responses WHERE attempt_question_id = $1',
      [input.attempt_question_id]
    ))!;
  }

  async markSubmitted(attemptId: string): Promise<void> {
    await this.db.execute(
      `UPDATE assessment_attempts SET status = 'submitted', submitted_at = $1 WHERE id = $2 AND status IN ('created', 'in_progress')`,
      [new Date().toISOString(), attemptId]
    );
  }
}
