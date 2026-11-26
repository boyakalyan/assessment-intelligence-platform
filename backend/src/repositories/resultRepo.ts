import { DbAdapter } from '../config/database';

export interface AssessmentResultRow {
  id: string;
  attempt_id: string;
  section_scores: string;
  dimension_scores: string;
  total_raw_score: number;
  total_possible_score: number;
  percentage: number;
  grade: string | null;
  computed_at: string;
}

export class ResultRepo {
  constructor(private db: DbAdapter) {}

  async findByAttemptId(attemptId: string): Promise<AssessmentResultRow | null> {
    return this.db.queryOne<AssessmentResultRow>(
      'SELECT * FROM assessment_results WHERE attempt_id = $1',
      [attemptId]
    );
  }

  async insertIdempotent(input: {
    id: string;
    attempt_id: string;
    section_scores: Record<string, unknown>;
    dimension_scores: Record<string, unknown>;
    total_raw_score: number;
    total_possible_score: number;
    percentage: number;
    grade: string | null;
  }): Promise<AssessmentResultRow> {
    await this.db.execute(
      `INSERT INTO assessment_results
       (id, attempt_id, section_scores, dimension_scores, total_raw_score, total_possible_score, percentage, grade, computed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (attempt_id) DO NOTHING`,
      [
        input.id,
        input.attempt_id,
        JSON.stringify(input.section_scores),
        JSON.stringify(input.dimension_scores),
        input.total_raw_score,
        input.total_possible_score,
        input.percentage,
        input.grade,
        new Date().toISOString(),
      ]
    );
    return (await this.findByAttemptId(input.attempt_id))!;
  }

  async listAllWithDetails(): Promise<
    Array<
      AssessmentResultRow & {
        assessment_id: string;
        assessment_title: string;
        assessment_type: string;
        candidate_id: string;
        candidate_name: string;
        candidate_email: string;
        submitted_at: string | null;
      }
    >
  > {
    const res = await this.db.query<
      AssessmentResultRow & {
        assessment_id: string;
        assessment_title: string;
        assessment_type: string;
        candidate_id: string;
        candidate_name: string;
        candidate_email: string;
        submitted_at: string | null;
      }
    >(
      `SELECT r.*, a.assessment_id, asmt.title AS assessment_title, asmt.assessment_type,
              a.candidate_id, u.name AS candidate_name, u.email AS candidate_email, a.submitted_at
       FROM assessment_results r
       JOIN assessment_attempts a ON a.id = r.attempt_id
       JOIN assessments asmt ON asmt.id = a.assessment_id
       JOIN users u ON u.id = a.candidate_id
       ORDER BY r.computed_at DESC`
    );
    return res.rows;
  }
}
