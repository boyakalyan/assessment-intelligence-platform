import { DbAdapter } from '../config/database';
import { AssessmentRepo } from '../repositories/assessmentRepo';
import { AttemptRepo } from '../repositories/attemptRepo';
import { QuestionRepo } from '../repositories/questionRepo';
import { ResultRepo } from '../repositories/resultRepo';
import { generateUuid } from '../utils/crypto';
import { ForbiddenError, NotFoundError } from '../utils/errors';

export const PSYCHOMETRIC_DISCLAIMER = 'Illustrative summary. Not a clinical or diagnostic result.';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function computeGrade(pct: number): string {
  if (pct >= 85) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 55) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

function computeBand(pct: number): string {
  if (pct >= 70) return 'High';
  if (pct >= 40) return 'Moderate';
  return 'Developing';
}

export class ScoringService {
  private attemptRepo: AttemptRepo;
  private assessmentRepo: AssessmentRepo;
  private questionRepo: QuestionRepo;
  private resultRepo: ResultRepo;

  constructor(private db: DbAdapter) {
    this.attemptRepo = new AttemptRepo(db);
    this.assessmentRepo = new AssessmentRepo(db);
    this.questionRepo = new QuestionRepo(db);
    this.resultRepo = new ResultRepo(db);
  }

  /**
   * Idempotent attempt submission and server-side scoring.
   * Repeated submit calls return the existing computed result without duplicating rows.
   */
  async submitAndScore(attemptId: string, candidateId: string) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) {
      throw new NotFoundError('Attempt not found');
    }
    if (attempt.candidate_id !== candidateId) {
      throw new ForbiddenError('Access denied');
    }

    // Idempotent check: if already scored, return existing result
    const existingResult = await this.resultRepo.findByAttemptId(attemptId);
    if (existingResult) {
      return this.formatResultForCandidate(existingResult, attempt.assessment_type ?? 'technical');
    }

    const assessment = (await this.assessmentRepo.findById(attempt.assessment_id))!;
    const aqRows = await this.attemptRepo.getAttemptQuestions(attemptId);
    const respRows = await this.attemptRepo.getResponses(attemptId);
    const respMap = new Map(respRows.map((r) => [r.attempt_question_id, r]));

    const sectionScores: Record<string, { title: string; raw: number; possible: number; pct: number }> = {};
    for (const sec of assessment.sections) {
      sectionScores[sec.id] = { title: sec.title, raw: 0, possible: 0, pct: 0 };
    }

    const dimensionAcc: Record<
      string,
      { name: string; dimension_type: string; raw: number; weighted: number; max_weighted: number }
    > = {};

    let totalRaw = 0;
    let totalPossible = 0;

    for (const aq of aqRows) {
      const qSnap = JSON.parse(aq.question_snapshot) as {
        id: string;
        question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt';
      };
      const oSnap = JSON.parse(aq.options_snapshot) as Array<{
        id: string;
        is_correct: boolean;
        likert_value: number | null;
      }>;

      const resp = respMap.get(aq.id);
      const selectedIds: string[] = resp?.selected_option_ids ? JSON.parse(resp.selected_option_ids) : [];
      const marks = Number(aq.allocated_marks);
      const negMarks = Number(aq.allocated_negative_marks);

      totalPossible += marks;
      if (!sectionScores[aq.section_id]) {
        sectionScores[aq.section_id] = { title: 'Section', raw: 0, possible: 0, pct: 0 };
      }
      sectionScores[aq.section_id].possible += marks;

      let questionScore = 0;
      let rawUnitScore = 0; // For dimension mapping

      if (qSnap.question_type === 'mcq_single' || qSnap.question_type === 'sjt') {
        const correctOpt = oSnap.find((o) => o.is_correct);
        if (selectedIds.length === 0) {
          questionScore = 0; // Unanswered: no negative mark
        } else if (correctOpt && selectedIds.length === 1 && selectedIds[0] === correctOpt.id) {
          questionScore = marks;
          rawUnitScore = marks;
        } else {
          // D-05: SJT has negative_marks = 0; MCQ single deducts negMarks
          questionScore = -negMarks;
          rawUnitScore = 0;
        }
      } else if (qSnap.question_type === 'mcq_multi') {
        // D-06: All-or-nothing scoring
        const correctSet = new Set(oSnap.filter((o) => o.is_correct).map((o) => o.id));
        const selectedSet = new Set(selectedIds);
        if (selectedSet.size === 0) {
          questionScore = 0;
        } else if (
          selectedSet.size === correctSet.size &&
          Array.from(correctSet).every((id) => selectedSet.has(id))
        ) {
          questionScore = marks;
          rawUnitScore = marks;
        } else {
          questionScore = -negMarks;
          rawUnitScore = 0;
        }
      } else if (qSnap.question_type === 'likert') {
        // Psychometric Likert items are NEVER marked right or wrong
        let lv = resp?.likert_value ?? null;
        if (lv === null && selectedIds.length > 0) {
          const opt = oSnap.find((o) => o.id === selectedIds[0]);
          lv = opt?.likert_value ?? null;
        }
        if (lv !== null) {
          questionScore = marks; // Participation/completion credit
          rawUnitScore = lv;
        }
      }

      totalRaw = round2(totalRaw + questionScore);
      sectionScores[aq.section_id].raw = round2(sectionScores[aq.section_id].raw + questionScore);

      // Accumulate scoring dimensions
      const mappings = await this.questionRepo.getDimensionMappings(qSnap.id);
      for (const map of mappings) {
        if (!dimensionAcc[map.dimension_id]) {
          dimensionAcc[map.dimension_id] = {
            name: map.dimension_name ?? map.dimension_id,
            dimension_type: map.dimension_type ?? 'technical',
            raw: 0,
            weighted: 0,
            max_weighted: 0,
          };
        }
        const weight = Number(map.weight);
        const isReversed = Boolean(map.reverse_scored);

        let effectiveRaw = rawUnitScore;
        let maxPossibleUnit = marks;

        if (qSnap.question_type === 'likert') {
          maxPossibleUnit = 5;
          if (resp?.likert_value !== null && resp?.likert_value !== undefined || selectedIds.length > 0) {
            effectiveRaw = isReversed ? 5 - rawUnitScore : rawUnitScore;
          } else {
            effectiveRaw = 0;
          }
        } else {
          // For technical questions, reverse_scored flips 0 <-> marks if ever configured
          effectiveRaw = isReversed ? Math.max(0, marks - Math.max(0, questionScore)) : Math.max(0, questionScore);
        }

        dimensionAcc[map.dimension_id].raw = round2(dimensionAcc[map.dimension_id].raw + effectiveRaw);
        dimensionAcc[map.dimension_id].weighted = round2(dimensionAcc[map.dimension_id].weighted + effectiveRaw * weight);
        dimensionAcc[map.dimension_id].max_weighted = round2(
          dimensionAcc[map.dimension_id].max_weighted + maxPossibleUnit * weight
        );
      }
    }

    for (const secId of Object.keys(sectionScores)) {
      const s = sectionScores[secId];
      s.pct = s.possible > 0 ? round2(Math.max(0, (s.raw / s.possible) * 100)) : 0;
    }

    const dimensionScores: Record<string, { name: string; dimension_type: string; raw: number; weighted: number; band: string }> = {};
    for (const [dimId, acc] of Object.entries(dimensionAcc)) {
      const pct = acc.max_weighted > 0 ? (acc.weighted / acc.max_weighted) * 100 : 0;
      dimensionScores[dimId] = {
        name: acc.name,
        dimension_type: acc.dimension_type,
        raw: acc.raw,
        weighted: acc.weighted,
        band: computeBand(pct),
      };
    }

    const clampedPct = totalPossible > 0 ? round2(Math.min(100, Math.max(0, (totalRaw / totalPossible) * 100))) : 0;
    const grade = assessment.assessment_type === 'psychometric' ? 'Completed' : computeGrade(clampedPct);

    const resultRow = await this.db.transaction(async (tx) => {
      const txAttemptRepo = new AttemptRepo(tx);
      const txResultRepo = new ResultRepo(tx);
      await txAttemptRepo.markSubmitted(attemptId);
      return txResultRepo.insertIdempotent({
        id: generateUuid(),
        attempt_id: attemptId,
        section_scores: sectionScores,
        dimension_scores: dimensionScores,
        total_raw_score: totalRaw,
        total_possible_score: Math.max(1, totalPossible),
        percentage: clampedPct,
        grade,
      });
    });

    return this.formatResultForCandidate(resultRow, assessment.assessment_type);
  }

  async getResultForCandidate(attemptId: string, candidateId: string) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found');
    if (attempt.candidate_id !== candidateId) throw new ForbiddenError('Access denied');

    const result = await this.resultRepo.findByAttemptId(attemptId);
    if (!result) throw new NotFoundError('Result not computed yet');

    return this.formatResultForCandidate(result, attempt.assessment_type ?? 'technical');
  }

  private formatResultForCandidate(
    row: {
      id: string;
      attempt_id: string;
      section_scores: string;
      dimension_scores: string;
      total_raw_score: number;
      total_possible_score: number;
      percentage: number;
      grade: string | null;
      computed_at: string;
    },
    assessmentType: string
  ) {
    const sectionScores = JSON.parse(row.section_scores);
    const dimensionScores = JSON.parse(row.dimension_scores);
    const hasPsychometric =
      assessmentType === 'psychometric' ||
      assessmentType === 'mixed' ||
      Object.values(dimensionScores).some((d: unknown) => (d as { dimension_type?: string }).dimension_type === 'psychometric');

    return {
      id: row.id,
      attempt_id: row.attempt_id,
      assessment_type: assessmentType,
      section_scores: sectionScores,
      dimension_scores: dimensionScores,
      total_raw_score: Number(row.total_raw_score),
      total_possible_score: Number(row.total_possible_score),
      percentage: Number(row.percentage),
      grade: row.grade,
      computed_at: row.computed_at,
      psychometric_disclaimer: hasPsychometric ? PSYCHOMETRIC_DISCLAIMER : null,
      performance_summary: hasPsychometric
        ? `Profile traits computed across ${Object.keys(dimensionScores).length} dimension(s). ${PSYCHOMETRIC_DISCLAIMER}`
        : `Scored ${Number(row.total_raw_score)} out of ${Number(row.total_possible_score)} (${Number(row.percentage)}%, Grade ${row.grade ?? 'N/A'}).`,
    };
  }
}
